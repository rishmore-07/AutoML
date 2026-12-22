"""Run serial cross-validation inside the supervised ML subprocess."""

import hashlib
import json
import platform
import resource
from importlib.metadata import version
from pathlib import Path
from time import monotonic, process_time, sleep

import numpy as np
import optuna
from sklearn.model_selection import KFold, StratifiedKFold

from app.training.contracts import LOWER_IS_BETTER
from app.training.evaluation import SplitError, split_indices, split_provenance
from app.training.search_space import SEARCH_VERSION, suggest
from app.training.worker import fit_and_evaluate


class Events:
    def __init__(self, directory: Path, deadline: float):
        self.directory = directory
        self.deadline = deadline
        self.sequence = 0

    def send(self, event: dict):
        self.sequence += 1
        document = {"sequence": self.sequence, "event": event}
        temporary = self.directory / "progress.tmp"
        temporary.write_text(json.dumps(document, allow_nan=False), encoding="utf-8")
        temporary.replace(self.directory / "progress.json")
        ack = self.directory / "progress.ack"
        while not ack.exists() or ack.read_text(encoding="utf-8") != str(self.sequence):
            if monotonic() >= self.deadline:
                raise TimeoutError("Trial acknowledgement deadline expired.")
            sleep(0.025)


def development_folds(y, splits, config):
    development = np.asarray(splits["train"] + splits["validation"])
    if config.task == "classification":
        if np.min(np.unique(y[development], return_counts=True)[1]) < config.cv_folds:
            raise SplitError("Insufficient development class counts for the requested folds.")
        splitter = StratifiedKFold(config.cv_folds, shuffle=True, random_state=config.seed)
    else:
        splitter = KFold(config.cv_folds, shuffle=True, random_state=config.seed)
    return [
        (development[train].tolist(), development[validation].tolist())
        for train, validation in splitter.split(development, y[development])
    ]


def aggregate(folds):
    metrics = {}
    deviations = {}
    for name in folds[0]:
        values = [fold[name] for fold in folds]
        metrics[name] = None if None in values else float(np.mean(values))
        deviations[name] = None if None in values else float(np.std(values))
    return {
        "metrics": metrics,
        "standard_deviation": deviations,
        "fold_metrics": folds,
        "protocol": "cross_validation",
    }


def optimise(frame, y, config, payload, directory):
    optuna.logging.set_verbosity(optuna.logging.ERROR)
    deadline = payload["search_deadline"]
    started = monotonic()
    splits = split_indices(y, config)
    (directory / "split.json").write_text(json.dumps(splits, sort_keys=True), encoding="utf-8")
    folds = development_folds(y, splits, config)
    provenance = split_provenance(splits, y, config)
    provenance["cv"] = {
        "folds": config.cv_folds,
        "sha256": hashlib.sha256(json.dumps(folds).encode()).hexdigest(),
        "strategy": "stratified_kfold" if config.task == "classification" else "kfold",
    }
    events = Events(directory, deadline + 1)
    direction = "minimize" if config.metric in LOWER_IS_BETTER else "maximize"
    history = list(payload.get("trial_history", []))
    offset = len(history)
    candidates = {}
    versions = {
        "search_space": SEARCH_VERSION,
        "optuna": optuna.__version__,
        "scikit_learn": version("scikit-learn"),
        "architecture": platform.machine(),
    }

    def measure(algorithm, overrides=None, trial=None, number=None, trial_deadline=None):
        scores = []
        limit = min(deadline - 0.5, trial_deadline or deadline)
        for index, (train, validation) in enumerate(folds):
            if monotonic() >= limit:
                raise TimeoutError("Trial or search deadline reached.")
            _, _, result = fit_and_evaluate(
                frame,
                y,
                train,
                validation,
                config,
                payload["schema"],
                algorithm,
                overrides=overrides,
            )
            scores.append(result["evaluation"]["metrics"])
            if trial is not None:
                value = aggregate(scores)["metrics"][config.metric]
                events.send({"number": number, "status": "running", "folds": scores})
                if monotonic() >= limit:
                    raise TimeoutError("Trial or search deadline reached.")
                if value is None:
                    raise ValueError("Primary metric undefined on a fold.")
                trial.report(value, index)
                if index < len(folds) - 1 and trial.should_prune():
                    raise optuna.TrialPruned()
        return aggregate(scores)

    baseline = measure("baseline")
    if baseline["metrics"][config.metric] is None:
        raise SplitError("Baseline primary metric is undefined across the requested folds.")
    candidates["baseline"] = {
        "algorithm": "baseline",
        "status": "completed",
        "evaluation": baseline,
    }
    studies = {}
    for index, algorithm in enumerate(config.algorithms):
        seed = (config.seed + index + offset) % 2**32
        sampler = (
            optuna.samplers.RandomSampler(seed=seed)
            if config.sampler == "random"
            else optuna.samplers.TPESampler(seed=seed, n_startup_trials=2)
        )
        studies[algorithm] = optuna.create_study(
            direction=direction,
            sampler=sampler,
            pruner=optuna.pruners.MedianPruner(n_startup_trials=1, n_warmup_steps=0),
        )
    previous_duration = 0.0
    for slot in range(offset, config.trial_budget):
        if deadline - monotonic() < max(1.0, previous_duration * 1.2):
            break
        algorithm = config.algorithms[slot % len(config.algorithms)]
        study = studies[algorithm]
        trial = study.ask()
        parameters = suggest(trial, algorithm)
        number = slot + 1
        trial_seconds = min(
            deadline - monotonic(),
            max(2.0, (deadline - monotonic()) / (config.trial_budget - slot) * 1.5),
        )
        event = {
            "number": number,
            "algorithm": algorithm,
            "parameters": parameters,
            "status": "started",
            "folds": [],
            "fold_sha256": provenance["cv"]["sha256"],
            "versions": versions,
            "direction": direction,
            "allocated_seconds": trial_seconds,
        }
        reservation = dict(event)
        events.send(event)
        trial_started = monotonic()
        cpu_started = process_time()
        try:
            evaluation = measure(
                algorithm, parameters, trial, number, trial_started + trial_seconds
            )
            score = evaluation["metrics"][config.metric]
            study.tell(trial, score)
            event = {**event, "status": "completed", "evaluation": evaluation, "objective": score}
        except optuna.TrialPruned:
            study.tell(trial, state=optuna.trial.TrialState.PRUNED)
            event = {
                "number": number,
                "status": "pruned",
                "reason": "Median pruner after comparable development folds.",
            }
        except TimeoutError:
            study.tell(trial, state=optuna.trial.TrialState.FAIL)
            event = {
                "number": number,
                "status": "timed_out",
                "reason": "Trial time allocation or remaining search deadline exhausted.",
            }
        except (ValueError, ArithmeticError):
            study.tell(trial, state=optuna.trial.TrialState.FAIL)
            event = {"number": number, "status": "failed", "reason": "Trial fit or metric failed."}
        previous_duration = monotonic() - trial_started
        # Preserve the fold observations already committed by the worker.
        event.pop("folds", None)
        event["duration_seconds"] = previous_duration
        event["cpu_seconds"] = process_time() - cpu_started
        event["observed_process_peak_rss_kib"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        events.send(event)
        history.append({**reservation, **event})
        if event["status"] == "timed_out" and deadline - monotonic() < 2:
            break
    # Completed trials from earlier attempts remain eligible for an identical fold plan.
    for item in history:
        if (
            item["status"] != "completed"
            or item.get("fold_sha256") != provenance["cv"]["sha256"]
            or item.get("versions") != versions
        ):
            continue
        algorithm = item["algorithm"]
        present = candidates.get(algorithm)
        score = item["objective"]
        if present is None or (
            score < present["objective"]
            if direction == "minimize"
            else score > present["objective"]
        ):
            candidates[algorithm] = {
                "algorithm": algorithm,
                "status": "completed",
                "evaluation": item["evaluation"],
                "objective": score,
                "trial_number": item["number"],
                "hyperparameters": item["parameters"],
                "duration_seconds": item["duration_seconds"],
                "peak_rss_kib": item["observed_process_peak_rss_kib"],
                "outperforms_baseline": score < baseline["metrics"][config.metric]
                if direction == "minimize"
                else score > baseline["metrics"][config.metric],
            }
    for algorithm in config.algorithms:
        attempted = [item["status"] for item in history if item["algorithm"] == algorithm]
        status = "skipped"
        if attempted:
            status = "pruned" if all(state == "pruned" for state in attempted) else "failed"
        candidates.setdefault(
            algorithm,
            {
                "algorithm": algorithm,
                "status": status,
                "reason": "No completed eligible trial within the global trial and time budget.",
            },
        )
    return {
        "split": provenance,
        "warnings": [],
        "candidates": list(candidates.values()),
        "optimisation": {
            "sampler": config.sampler,
            "trial_budget": config.trial_budget,
            "attempted_trials": len(history),
            "unused_trial_slots": max(0, config.trial_budget - len(history)),
            "search_space_version": SEARCH_VERSION,
            "algorithm_registry_version": "phase3-bounded-v1",
            "optuna_version": optuna.__version__,
            "architecture": platform.machine(),
            "direction": direction,
            "search_seconds": monotonic() - started,
            "recovery": "Fresh seeded studies on retry; completed matching-fold trials remain eligible.",
        },
    }
