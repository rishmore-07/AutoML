import hashlib
import json

import numpy as np
from sklearn import metrics
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import label_binarize

from app.training.contracts import ExperimentConfig


class SplitError(ValueError):
    """A safe, application-defined split diagnostic."""


def split_indices(y: np.ndarray, config: ExperimentConfig) -> dict[str, list[int]]:
    if len(np.unique(y)) < 2:
        raise SplitError("Target is constant.")
    labels = y if config.task == "classification" else None
    try:
        development, test = train_test_split(
            np.arange(len(y)),
            test_size=config.test_percent / 100,
            random_state=config.seed,
            stratify=labels,
        )
        train, validation = train_test_split(
            development,
            test_size=config.validation_percent / (100 - config.test_percent),
            random_state=config.seed,
            stratify=y[development] if labels is not None else None,
        )
    except ValueError:
        raise SplitError(
            "The dataset has insufficient rows or class counts for the requested split."
        ) from None
    if labels is not None and any(
        len(np.unique(y[i])) != len(np.unique(y)) for i in (train, validation, test)
    ):
        raise SplitError(
            "Each classification partition must contain all classes. Increase rare-class counts or adjust split sizes."
        )
    if min(len(train), len(validation), len(test)) < 2:
        raise SplitError("Each partition must have at least two observations.")
    return {"train": train.tolist(), "validation": validation.tolist(), "test": test.tolist()}


def split_provenance(splits: dict, y: np.ndarray, config: ExperimentConfig) -> dict:
    result = {
        "seed": config.seed,
        "strategy": "stratified_random" if config.task == "classification" else "random",
        "sizes": {name: len(indices) for name, indices in splits.items()},
        "sha256": hashlib.sha256(json.dumps(splits, sort_keys=True).encode()).hexdigest(),
    }
    if config.task == "classification":
        result["development_class_counts"] = {
            name: dict(
                zip(
                    *[arr.tolist() for arr in np.unique(y[splits[name]], return_counts=True)],
                    strict=True,
                )
            )
            for name in ("train", "validation")
        }
    return result


def finite(value):
    return float(value) if np.isfinite(value) else None


def bounded_curve(x, y):
    indices = np.linspace(0, len(x) - 1, min(100, len(x)), dtype=int)
    return [[float(x[i]), float(y[i])] for i in indices]


def evaluate(task: str, y, predicted, probabilities=None, classes=None, *, charts=False) -> dict:
    unavailable = {}
    plots = {}
    if task == "classification":
        classes = np.asarray(classes)
        binary = len(classes) == 2
        options = {"average": "binary", "pos_label": classes[1]} if binary else {"average": "macro"}
        values = {
            "accuracy": metrics.accuracy_score(y, predicted),
            "balanced_accuracy": metrics.balanced_accuracy_score(y, predicted),
            "precision": metrics.precision_score(y, predicted, **options, zero_division=np.nan),
            "recall": metrics.recall_score(y, predicted, **options, zero_division=np.nan),
            "f1": metrics.f1_score(y, predicted, **options, zero_division=np.nan),
            "roc_auc": None,
            "average_precision": None,
        }
        if probabilities is not None:
            encoded = label_binarize(y, classes=classes)
            if binary:
                truth, scores = encoded[:, 0], probabilities[:, 1]
                values["roc_auc"] = metrics.roc_auc_score(truth, scores)
                values["average_precision"] = metrics.average_precision_score(truth, scores)
                if charts:
                    fpr, tpr, _ = metrics.roc_curve(truth, scores)
                    precision, recall, _ = metrics.precision_recall_curve(truth, scores)
                    plots.update(
                        roc=bounded_curve(fpr, tpr),
                        precision_recall=bounded_curve(recall, precision),
                    )
            else:
                values["roc_auc"] = metrics.roc_auc_score(
                    y, probabilities, multi_class="ovr", average="macro", labels=classes
                )
                values["average_precision"] = metrics.average_precision_score(
                    encoded, probabilities, average="macro"
                )
                if charts:
                    plots["class_curves"] = []
                    for index, label in enumerate(classes):
                        fpr, tpr, _ = metrics.roc_curve(encoded[:, index], probabilities[:, index])
                        precision, recall, _ = metrics.precision_recall_curve(
                            encoded[:, index], probabilities[:, index]
                        )
                        plots["class_curves"].append(
                            {
                                "label": str(label),
                                "roc": bounded_curve(fpr, tpr),
                                "precision_recall": bounded_curve(recall, precision),
                            }
                        )
        else:
            unavailable.update(
                roc_auc="Probability scores unavailable.",
                average_precision="Probability scores unavailable.",
            )
        plots["confusion_matrix"] = metrics.confusion_matrix(y, predicted, labels=classes).tolist()
        plots["labels"] = classes.tolist()
        plots["positive_class"] = str(classes[1]) if binary else None
    else:
        residuals = np.asarray(y) - predicted
        values = {
            "mae": metrics.mean_absolute_error(y, predicted),
            "mse": metrics.mean_squared_error(y, predicted),
            "rmse": metrics.root_mean_squared_error(y, predicted),
            "r2": metrics.r2_score(y, predicted, force_finite=False)
            if len(y) > 1 and np.any(np.asarray(y) != y[0])
            else None,
            "mape": metrics.mean_absolute_percentage_error(y, predicted)
            if np.all(np.abs(y) > 1e-8)
            else None,
        }
        if values["mape"] is None:
            unavailable["mape"] = "At least one target is zero or near zero."
        if charts:
            counts, edges = np.histogram(residuals, bins=10)
            plots = {
                "actual_predicted": bounded_curve(np.asarray(y), predicted),
                "residual_histogram": {"edges": edges.tolist(), "counts": counts.tolist()},
                "residual_summary": {
                    "mean": float(np.mean(residuals)),
                    "std": float(np.std(residuals)),
                    "min": float(np.min(residuals)),
                    "max": float(np.max(residuals)),
                },
            }
    values = {name: finite(value) if value is not None else None for name, value in values.items()}
    for name, value in values.items():
        if value is None:
            unavailable.setdefault(name, "Metric is undefined for this partition or predictions.")
    return {"metrics": values, "unavailable": unavailable, "charts": plots}
