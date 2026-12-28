"""Read-only, owner-scoped application tools. No provider selects a tool or an identifier."""

import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from time import perf_counter
from typing import Literal, TypeVar
from uuid import UUID

from fastapi import Request
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.contracts import Evidence, Intent, MessageInput
from app.api.v1.endpoints import training
from app.api.v1.endpoints.workspace import dataset_for, profile_for
from app.core.exceptions import DomainError
from app.dataset_processing import recommend_target
from app.models.training import Experiment, Job
from app.models.workspace import Dataset, User
from app.training.contracts import (
    CLASSIFICATION,
    LOWER_IS_BETTER,
    ExperimentConfig,
    ExplanationConfig,
)
from app.training.queue import NONTERMINAL

ToolName = Literal[
    "resolve_dataset",
    "get_dataset_profile",
    "get_experiment_configuration",
    "estimate_experiment_resources",
    "resolve_experiment",
    "get_experiment_results",
    "list_explanations",
    "get_explanation_results",
]
T = TypeVar("T")


class Proposal(BaseModel):
    action: Literal["train", "cancel", "explain"]
    payload: dict
    admission: dict


class Observation(BaseModel):
    answer: str = Field(max_length=6000)
    evidence: list[Evidence] = Field(default_factory=list, max_length=20)
    proposal: Proposal | None = None
    context: dict = Field(default_factory=dict)


@dataclass
class Tools:
    session: AsyncSession
    request: Request
    user: User
    project: UUID
    message: MessageInput
    previous: dict
    events: list

    async def call(self, name: ToolName, operation: Callable[..., Awaitable[T]], *args) -> T:
        if len(self.events) >= self.request.app.state.settings.ai_max_tool_calls:
            raise DomainError(
                429, "TOOL_BUDGET", "The tool budget was reached. Narrow the request."
            )
        started = perf_counter()
        result = await operation(*args)
        self.events.append(
            {"tool": name, "duration_ms": round((perf_counter() - started) * 1000, 2)}
        )
        return result

    async def dataset(self, preferred: UUID | None = None) -> Dataset | None:
        reference = preferred or self.message.dataset_id or self.previous.get("dataset_id")
        if reference:
            return await dataset_for(self.session, self.user, self.project, UUID(str(reference)))
        items = (
            await self.session.scalars(
                select(Dataset)
                .where(Dataset.project_id == self.project, Dataset.status != "deleting")
                .order_by(Dataset.created_at.desc())
                .limit(20)
            )
        ).all()
        if len(items) == 1:
            return items[0]
        named = [d for d in items if d.filename.casefold() in self.message.text.casefold()]
        return named[0] if len(named) == 1 else None

    async def experiment(self) -> Experiment | None:
        reference = self.message.experiment_id or self.previous.get("experiment_id")
        if reference:
            return await training.experiment_for(
                self.session, self.user, self.project, UUID(str(reference))
            )
        items = (
            await self.session.scalars(
                select(Experiment)
                .where(Experiment.project_id == self.project)
                .order_by(Experiment.created_at.desc())
                .limit(20)
            )
        ).all()
        if len(items) == 1:
            return items[0]
        named = [e for e in items if e.config["name"].casefold() in self.message.text.casefold()]
        return named[0] if len(named) == 1 else None

    def source(self, kind, reference, label, section, facts=None):
        return Evidence(
            kind=kind,
            id=reference,
            label=label,
            href=f"/projects/{self.project}/{section}",
            facts=facts or {},
        )

    async def analyse(self, intent: Intent) -> Observation:
        prior = None
        if intent == "optimise" and (
            self.message.experiment_id or self.previous.get("experiment_id")
        ):
            prior = await self.call("get_experiment_configuration", self.experiment)
        if prior and self.message.dataset_id and prior.dataset_id != self.message.dataset_id:
            return Observation(
                answer="Select the original dataset for a follow-up or ask for a new training plan."
            )
        dataset = await self.call(
            "resolve_dataset", self.dataset, prior.dataset_id if prior else None
        )
        if dataset is None:
            return Observation(
                answer="Select a dataset or upload and profile one in Datasets. Which dataset should I use?"
            )
        profile = await self.call("get_dataset_profile", profile_for, self.session, dataset.id)
        if not profile or dataset.status != "ready":
            return Observation(answer="Complete dataset profiling before requesting analysis.")
        stats = profile.statistics
        columns = stats["columns"]
        rows, width = stats["rows"], stats["column_count"]
        missing = stats["missing_cells"]
        pct = 100 * missing / (rows * width)
        facts = {
            "rows": rows,
            "columns": width,
            "missing_cells": missing,
            "missing_percentage": round(pct, 4),
            "duplicates": stats["duplicate_rows"],
            "raw_bytes": stats["raw_bytes"],
            "version": dataset.version,
            "types": stats["type_counts"],
        }
        source = self.source(
            "dataset",
            dataset.id,
            f"Dataset profile · {dataset.filename} v{dataset.version}",
            f"datasets/{dataset.id}",
            facts,
        )
        context = {"dataset_id": str(dataset.id)}
        if intent in ("overview", "quality"):
            issues = [
                f"{c['name']} ({c['missing_percentage']:.2f}% missing)"
                for c in columns
                if c["missing"]
            ]
            identified = [c["name"] for c in columns if c["identifier"]]
            high = [
                c["name"] for c in columns if c["type"] == "categorical" and c["distinct"] > 100
            ]
            counts = stats["type_counts"]
            answer = (
                f"{rows:,} rows and {width} columns, including {counts['numerical']} numerical and "
                f"{counts['categorical']} categorical. {missing:,} cells are missing ({pct:.2f}% of all cells). "
                f"Duplicate rows: {stats['duplicate_rows']:,}. File size: {dataset.size_bytes:,} bytes."
            )
            for description, items in (
                ("Missing values", issues),
                ("Possible identifiers", identified),
                ("High cardinality", high),
            ):
                if items:
                    answer += f"\n{description} — {', '.join(items[:8])}."
            if any("correlation" in item["message"].lower() for item in stats["warnings"]):
                answer += "\nReview strongly correlated columns for potential leakage. Correlation alone cannot establish leakage."
            if counts["datetime"]:
                answer += "\nDatetime inputs need review. The current trainer supports random splits only."
            named = [
                c
                for c in columns
                if re.search(r"(?<!\w)" + re.escape(c["name"]) + r"(?!\w)", self.message.text, re.I)
            ]
            if len(named) == 1:
                col = named[0]
                source.facts.update(
                    column=col["name"],
                    column_type=col["type"],
                    distinct=col["distinct"],
                    missing_rows=col["missing"],
                )
                answer += f"\n{col['name']} is {col['type']} with {col['distinct']} distinct values and {col['missing']} missing rows."
            return Observation(answer=answer, evidence=[source], context=context)
        target = next((c for c in columns if c["name"] == dataset.target_column), None)
        if target is None:
            options = [
                c for c in columns if not c["missing"] and recommend_target(c, rows)["supported"]
            ]
            options.sort(
                key=lambda c: (c["name"].casefold() not in self.message.text.casefold(), c["name"])
            )
            suggestions = [
                f"{c['name']} ({recommend_target(c, rows)['recommended_task'] or 'ambiguous task'})"
                for c in options[:4]
            ]
            answer = (
                "Possible targets based on profile metadata include " + ", ".join(suggestions) + "."
                if suggestions
                else "No complete, eligible target was found."
            )
            return Observation(
                answer=answer
                + " Confirm the outcome and task on the dataset page before training.",
                evidence=[source],
                context=context,
            )
        task = dataset.task
        target_info = recommend_target(target, rows)
        counts = (
            [item["value"] for item in target_info["distribution"]]
            if task == "classification"
            else []
        )
        imbalance = (
            len(counts) == target["distinct"] and min(counts, default=0) / max(1, rows) < 0.1
        )
        facts.update(
            target=target["name"],
            task=task,
            target_distinct=target["distinct"],
            target_missing=target["missing"],
            class_counts=counts,
        )
        source.facts.update(facts)
        if intent in {"target", "task"}:
            detail = (
                f"{target['distinct']} observed classes"
                if task == "classification"
                else "a numerical outcome"
            )
            answer = f"The confirmed target is {target['name']} for {task}, with {detail} and {target['missing']} missing target rows."
            if counts:
                answer += f" Observed class counts (largest first): {counts}."
                if len(counts) < target["distinct"]:
                    answer += " Only the most frequent classes are shown."
            if imbalance:
                answer += (
                    " The smallest class is below 10% of rows. Review class weighting and recall."
                )
            return Observation(answer=answer, evidence=[source], context=context)
        text = self.message.text.lower()
        metric = "rmse" if task == "regression" else "f1"
        if task == "classification":
            if "false negative" in text or "missed" in text:
                metric = "recall"
            elif "false positive" in text:
                metric = "precision"
            elif imbalance:
                metric = "balanced_accuracy"
        elif "absolute" in text:
            metric = "mae"
        if intent == "metric":
            if "accuracy" in text and imbalance:
                return Observation(
                    answer="Accuracy can hide minority-class errors. Consider balanced_accuracy or recall, depending on the cost of missed cases.",
                    evidence=[source],
                    context={**context, "metric": "balanced_accuracy"},
                )
            if "roc auc" in text and task == "classification" and target["distinct"] == 2:
                metric = "roc_auc"
            reason = {
                "roc_auc": "it evaluates ranking across decision thresholds",
                "rmse": "larger errors receive greater weight",
                "mae": "errors remain in target units",
                "recall": "it measures coverage of the positive class",
                "precision": "it measures the fraction of positive predictions that are correct",
                "balanced_accuracy": "it weights class recall equally under imbalance",
                "f1": "it balances precision and recall",
            }[metric]
            return Observation(
                answer=f"For {task} on {target['name']}, consider {metric} because {reason}. Which errors matter most to your objective?",
                evidence=[source],
                context={**context, "metric": metric},
            )
        if intent == "algorithms":
            suggestion = (
                "Logistic regression gives an interpretable linear baseline. A decision tree can capture nonlinear rules."
                if task == "classification"
                else "Ridge offers regularised linear regression. A decision tree can capture nonlinear effects."
            )
            return Observation(
                answer=f"{suggestion} The profile contains {rows:,} rows and {width} columns. Use bounded sparse encoding for categorical inputs. Compare their development scores before selecting a model.",
                evidence=[source],
                context=context,
            )
        if self.previous.get("dataset_id") == str(dataset.id):
            metric = self.previous.get("metric", metric)
        config = plan(self.message.text, dataset, columns, metric, intent, prior)
        if isinstance(config, str):
            return Observation(answer=config, evidence=[source], context=context)
        admission = await self.call(
            "estimate_experiment_resources",
            training.admission,
            self.project,
            config,
            self.request,
            self.session,
            self.user,
        )
        if not admission.decision.startswith("accepted"):
            return Observation(
                answer="Revise the proposed configuration. " + " ".join(admission.reasons),
                evidence=[source],
                context=context,
            )
        excluded = [
            c["name"]
            for c in columns
            if c["name"] != config.target and c["name"] not in config.features
        ]
        notes = f" Excluded inputs: {', '.join(excluded[:10])}." if excluded else ""
        if any(word in text for word in ("shap", "explain", "importance")):
            notes += (
                " Request an explanation after training completes. It requires a separate approval."
            )
        if prior:
            notes += " Repeated inspection of the same held-out set can bias model selection. Use development scores to choose changes."
        proposal = Proposal(
            action="train",
            payload={
                "configuration": config.model_dump(mode="json"),
                "dataset": dataset.filename,
                "dataset_checksum": dataset.checksum,
                "source_experiment_id": str(prior.id) if prior else None,
            },
            admission=admission.model_dump(),
        )
        return Observation(
            answer="Review this configuration. Approval creates one experiment and submits one durable training job."
            + notes,
            evidence=[source],
            context=context,
            proposal=proposal,
        )

    async def results(self, intent: Intent) -> Observation:
        if intent == "compare":
            items = (
                await self.session.scalars(
                    select(Experiment)
                    .join(Job)
                    .where(
                        Experiment.project_id == self.project,
                        Job.job_type == "training",
                        Job.status == "completed",
                    )
                    .order_by(Experiment.created_at.desc())
                    .limit(min(6, self.request.app.state.settings.ai_max_tool_calls))
                )
            ).all()
            evidence = []
            lines = []
            for item in items:
                detail = await self.call(
                    "get_experiment_results", training.details, self.session, item
                )
                if not detail["model"]:
                    continue
                source, text = result_summary(self, item, detail)
                evidence.append(source)
                lines.append(text)
            if len(evidence) > 1:
                signatures = {
                    tuple(
                        e.facts[key]
                        for key in (
                            "dataset_id",
                            "dataset_version",
                            "metric",
                            "protocol",
                            "split_sha256",
                            "fold_sha256",
                        )
                    )
                    for e in evidence
                }
                if len(signatures) == 1 and all(e.facts["score"] is not None for e in evidence):
                    best = min if evidence[0].facts["metric"] in LOWER_IS_BETTER else max
                    leader = best(evidence, key=lambda e: e.facts["score"])
                    lines.append(
                        f"Best development score among these runs — {leader.label} ({leader.facts['algorithm']}, {leader.facts['score']})."
                    )
                else:
                    lines.append(
                        "These runs use different evaluation conditions or lack a comparable score. Review them individually."
                    )
            if not lines:
                return Observation(
                    answer="There are no completed models to compare. Open Experiments to review training status."
                )
            return Observation(
                answer=(
                    "\n".join(lines)
                    + "\nCompare scores only within the same dataset, metric, split and evaluation protocol."
                )[:6000],
                evidence=evidence[:6],
            )
        experiment = await self.call("resolve_experiment", self.experiment)
        if experiment is None:
            return Observation(
                answer="Select an experiment or name it in your question. Open Experiments to see available runs."
            )
        detail = await self.call(
            "get_experiment_results", training.details, self.session, experiment
        )
        job, model = detail["job"], detail["model"]
        context = {"experiment_id": str(experiment.id), "dataset_id": str(experiment.dataset_id)}
        source = self.source(
            "experiment",
            experiment.id,
            f"Experiment · {experiment.config['name']}",
            f"experiments/{experiment.id}",
        )
        if not job:
            return Observation(
                answer="The experiment is a draft. Training has not started.",
                evidence=[source],
                context=context,
            )
        source.facts = {
            "job_id": str(job["id"]),
            "status": job["status"],
            "elapsed_seconds": job["elapsed_seconds"],
        }
        if intent == "cancel":
            if job["status"] not in NONTERMINAL or job["status"] == "cancel_requested":
                return Observation(
                    answer=f"The job is {job['status']}. No cancellation is available.",
                    evidence=[source],
                    context=context,
                )
            return Observation(
                answer="Approval requests cancellation of this training job. Running computation must stop before cancellation completes.",
                evidence=[source],
                context=context,
                proposal=Proposal(
                    action="cancel",
                    admission={"decision": "active_job"},
                    payload={
                        "job_id": str(job["id"]),
                        "experiment_id": str(experiment.id),
                        "configuration": experiment.config,
                        "job_status": job["status"],
                    },
                ),
            )
        if intent == "status" or not model:
            source.facts.update(stage=job["stage"], failure_code=job["failure_code"])
            return Observation(
                answer=f"Job {job['id']} is {job['status']}. {job['stage']} Elapsed execution {job['elapsed_seconds']} seconds.",
                evidence=[source],
                context=context,
            )
        if intent == "explain":
            return await self.explain(experiment, model, context)
        source, answer = result_summary(self, experiment, detail)
        metric = experiment.config["metric"]
        candidates = job["result"]["candidates"]
        entries = [
            f"{c['algorithm']} {c.get('evaluation', {}).get('metrics', {}).get(metric, 'unavailable')}"
            for c in candidates
        ]
        answer += "\nDevelopment results — " + ", ".join(entries)
        source.facts.update(
            candidates=[
                {
                    "algorithm": c["algorithm"],
                    "status": c["status"],
                    "score": c.get("evaluation", {}).get("metrics", {}).get(metric),
                }
                for c in candidates
            ],
            artifact_bytes=model["artifact_bytes"],
            elapsed_seconds=job["elapsed_seconds"],
            peak_rss_kib=model.get("peak_rss_kib"),
        )
        if model.get("peak_rss_kib") is not None:
            answer += f" Final stage peak RSS {model['peak_rss_kib']:,} KiB."
        if model.get("optimisation"):
            selected = model["optimisation"].get("selected_trial")
            if selected is not None:
                answer += f" Selected trial {selected}."
        elif intent == "summary":
            answer += " Consider an optimised run to evaluate stability across development folds."
        trials = job["trial_history"]
        answer += f"\n{len(trials)} optimisation trials, {sum(t['status'] == 'pruned' for t in trials)} pruned, {sum(t['status'] == 'failed' for t in trials)} failed."
        answer += (
            f" Artifact {model['artifact_bytes']:,} bytes. Execution {job['elapsed_seconds']} s."
        )
        if trials:
            source.facts["trials"] = [
                {"number": t["number"], "status": t["status"], "objective": t.get("objective")}
                for t in trials
            ]
        if model.get("warm_prediction_seconds") is not None:
            answer += f" Warm prediction on the held-out batch took {model['warm_prediction_seconds'] * 1000:.2f} ms."
        answer += (
            "\nSelected parameters — "
            + ", ".join(f"{k}={v}" for k, v in model["hyperparameters"].items() if v is not None)[
                :900
            ]
        )
        return Observation(answer=answer, evidence=[source], context=context)

    async def explain(self, experiment, model, context):
        jobs = await self.call(
            "list_explanations",
            training.list_explanations,
            self.project,
            experiment.id,
            self.session,
            self.user,
        )
        requested = (
            "shap"
            if re.search(r"\b(shap|prediction|contributions?|why)\b", self.message.text, re.I)
            else "permutation"
        )
        matching = [
            j
            for j in jobs["items"]
            if j["config"]["method"] == requested and j["config"]["model_id"] == str(model["id"])
        ]
        completed = next((j for j in matching if j["status"] == "completed"), None)
        source = self.source(
            "model",
            model["id"],
            f"Model · {model['algorithm']} v{model['version']}",
            f"experiments/{experiment.id}",
        )
        if completed:
            artifact = await self.call(
                "get_explanation_results",
                training.read_explanation,
                self.project,
                experiment.id,
                completed["id"],
                self.request,
                self.session,
                self.user,
            )
            ranked = sorted(artifact["global"], key=lambda item: item["importance"], reverse=True)[
                :5
            ]
            answer = (
                f"{artifact['method']} on {artifact['sample_rows']} held-out rows. Leading features — "
                + ", ".join(f"{item['feature']} {item['importance']:.4f}" for item in ranked)
            )
            facts = {
                "method": artifact["method"],
                "sample_rows": artifact["sample_rows"],
                "global": ranked,
            }
            facts.update(
                model_id=artifact["model_id"],
                model_version=model["version"],
                metric=artifact["metric"],
            )
            if requested == "permutation":
                answer += f" Each value measures the change in {artifact['metric']} performance after shuffling a feature."
            if artifact.get("local"):
                local = artifact["local"]
                signed = sorted(
                    local["contributions"], key=lambda item: abs(item["contribution"]), reverse=True
                )[:5]
                answer += f"\nThe selected example has base {local['base_value']:.4f} and output {local['output']:.4f} in {artifact['output_scale']} units."
                answer += " Signed contributions — " + ", ".join(
                    f"{c['feature']} {c['contribution']:+.4f}" for c in signed
                )
                facts.update(
                    scale=artifact["output_scale"],
                    background_rows=artifact["background_rows"],
                    explained_class=artifact["explained_class"],
                    contributions=[
                        {"feature": c["feature"], "contribution": c["contribution"]} for c in signed
                    ],
                    base=local["base_value"],
                    output=local["output"],
                )
            answer += "\nThese sampled values describe model behaviour. Correlated features can share importance."
            source = self.source(
                "explanation",
                completed["id"],
                f"Verified {requested} artifact",
                f"experiments/{experiment.id}",
                facts,
            )
            return Observation(answer=answer, evidence=[source], context=context)
        if any(j["status"] in NONTERMINAL for j in matching):
            return Observation(
                answer="An explanation job is already active. Check the experiment for progress.",
                evidence=[source],
                context=context,
            )
        labels = model["evaluation"].get("charts", {}).get("labels", [])
        if requested == "shap" and (len(labels) > 2 or model["algorithm"].startswith("sgd")):
            return Observation(
                answer="SHAP supports binary tree and logistic models and supported regression models. Ask for permutation importance for this model.",
                evidence=[source],
                context=context,
            )
        config = ExplanationConfig(model_id=model["id"], method=requested)
        return Observation(
            answer="A verified explanation is unavailable. Approval queues a private explanation job with its own time budget.",
            evidence=[source],
            context=context,
            proposal=Proposal(
                action="explain",
                payload={
                    "experiment_id": str(experiment.id),
                    "model_sha256": model["sha256"],
                    "configuration": config.model_dump(mode="json"),
                },
                admission={
                    "decision": "bounded",
                    "worker_memory_limit_bytes": self.request.app.state.settings.worker_rss_mb
                    * 1024**2,
                },
            ),
        )


def result_summary(tools, experiment, detail):
    model = detail["model"]
    config = experiment.config
    metric = config["metric"]
    validation = model["validation"]
    score = validation["metrics"].get(metric)
    test = model["evaluation"]["metrics"].get(metric)
    protocol = "cross-validation" if config.get("strategy") == "optimised" else "validation"
    deviation = validation.get("standard_deviation", {}).get(metric)
    direction = "lower is better" if metric in LOWER_IS_BETTER else "higher is better"
    text = f"{config['name']} · {model['algorithm']} · {metric} ({direction}). {protocol} {score}"
    if deviation is not None:
        text += f" ± {deviation:.4f}"
    text += f". Held-out test {test}."
    return tools.source(
        "model",
        model["id"],
        f"Model · {config['name']} v{model['version']}",
        f"experiments/{experiment.id}",
        {
            "metric": metric,
            "protocol": protocol,
            "score": score,
            "standard_deviation": deviation,
            "held_out": test,
            "algorithm": model["algorithm"],
            "dataset_id": str(experiment.dataset_id),
            "split_sha256": model["split"]["sha256"],
            "fold_sha256": model["split"].get("cv", {}).get("sha256"),
            "dataset_version": config["dataset_version"],
            "model_version": model["version"],
        },
    ), text


def plan(text, dataset, columns, default_metric, intent, prior=None):
    question = text.lower()
    if re.search(
        r"\b(standard|large|gpu|unlimited|xgboost|lightgbm|catboost|neural network|svm|knn|k.nearest|naive bayes|boosting)\b",
        question,
    ):
        return "Choose Lightweight and an eligible CPU estimator. The requested profile or algorithm is unavailable."
    task = dataset.task
    if ("regression" in question and task != "regression") or (
        "classification" in question and task != "classification"
    ):
        return "The requested task conflicts with the confirmed dataset task. Review the target before training."
    if prior and (
        prior.dataset_id != dataset.id
        or prior.config["dataset_version"] != dataset.version
        or prior.config["target"] != dataset.target_column
        or prior.config["task"] != task
    ):
        return "Choose the original experiment dataset for a follow-up."
    config = dict(prior.config) if prior else {}
    metric = config.get("metric", default_metric)
    metrics = CLASSIFICATION | {"mae", "mse", "rmse", "mape", "r2"}
    choices = [
        m for m in sorted(metrics) if re.search(r"\b" + m.replace("_", r"[ _-]") + r"\b", question)
    ]
    if len(choices) > 1:
        return "Choose one primary metric for model selection."
    if choices:
        metric = choices[0]
    if metric == "mape":
        return "MAPE requires a target away from zero. Choose MAE or RMSE, or review the target manually."
    target_match = re.search(r"\b(?:target|predict)\s+(?:column\s+)?(?:is\s+)?([\w-]+)", question)
    if target_match:
        requested = target_match.group(1)
        if (
            requested in {c["name"].casefold() for c in columns}
            and requested != dataset.target_column.casefold()
        ):
            return "The requested target conflicts with the confirmed target. Confirm the target on the dataset page."
    algorithms = (
        ["logistic", "classification_tree", "classification_forest", "sgd_classifier"]
        if task == "classification"
        else ["ridge", "regression_tree", "regression_forest", "sgd_regressor"]
    )
    requested = [
        alg
        for alg, pattern in zip(
            algorithms,
            [
                r"\b(logistic|ridge)\b",
                r"\b(decision tree|tree)\b",
                r"\b(random forest|forest)\b",
                r"\bsgd\b",
            ],
            strict=True,
        )
        if re.search(pattern, question)
    ]
    if ("logistic" in question and task == "regression") or (
        "ridge" in question and task == "classification"
    ):
        return (
            "The requested algorithm is incompatible with this task. Choose an eligible estimator."
        )
    number = re.search(r"\b(\d+|one|two|three|four)\s+(?:algorithms?|models?)", question)
    n = (
        {"one": 1, "two": 2, "three": 3, "four": 4}.get(number.group(1), number.group(1))
        if number
        else None
    )
    if n and (not 1 <= int(n) <= 3 or requested and int(n) != len(requested)):
        return "Select one to three eligible algorithms and confirm the requested count."
    config.update(
        name=("Optimised" if intent == "optimise" else "Quick") + " assistant experiment",
        dataset_id=dataset.id,
        dataset_version=dataset.version,
        task=task,
        target=dataset.target_column,
        metric=metric,
        features=config.get("features")
        or [
            c["name"]
            for c in columns
            if not c["identifier"]
            and c["type"] in {"numerical", "categorical", "boolean"}
            and c["name"] != dataset.target_column
        ],
        algorithms=requested
        or (algorithms[: int(n)] if n else config.get("algorithms", algorithms[:2])),
        strategy="optimised"
        if intent == "optimise" or "trials" in question or "folds" in question
        else "quick",
    )
    for field, pattern in (
        ("trial_budget", r"(\d+)\s+trials?"),
        ("cv_folds", r"(\d+)\s*[- ]?folds?"),
        ("seed", r"seed\s*(?:of|=)?\s*(\d+)"),
    ):
        match = re.search(pattern, question)
        if match:
            config[field] = int(match.group(1))
    time = re.search(r"(\d+|one|two|three)\s*(seconds?|secs?|minutes?|mins?)\b", question)
    if time:
        amount = {"one": 1, "two": 2, "three": 3}.get(time.group(1), time.group(1))
        config["budget_seconds"] = int(amount) * (60 if time.group(2).startswith("min") else 1)
    if "balanced class" in question or "class weight" in question:
        config["class_weight"] = "balanced"
    if "quick" in question and config["strategy"] == "optimised":
        return "Choose Quick Training or an optimised trial and fold budget."
    if re.search(r"\b(?:hours?|days?|unbounded|unlimited|temporal split|group split)\b", question):
        return "Use a random split and a budget of 20 to 120 seconds."
    if "tpe" in question:
        config["sampler"] = "tpe"
    try:
        validated = ExperimentConfig.model_validate(config)
        if (
            validated.metric in {"roc_auc", "average_precision"}
            and next(c for c in columns if c["name"] == validated.target)["distinct"] > 2
        ):
            return "Use a multiclass-compatible metric such as F1."
        return validated
    except ValidationError:
        return "This configuration is infeasible. Check task-compatible metrics and inputs, one to three algorithms, one to five trials, two or three folds, and 20–120 seconds."
