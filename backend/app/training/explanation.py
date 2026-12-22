"""Bounded private explanations over a verified fitted pipeline."""

import hashlib
import json
import os
from importlib.metadata import version
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from scipy.sparse import issparse
from sklearn.inspection import permutation_importance
from sklearn.model_selection import train_test_split

from app.training.contracts import LOWER_IS_BETTER, ExplanationConfig
from app.training.evaluation import evaluate


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def sample_indices(indices, y, config, size, seed):
    if len(indices) <= size:
        return list(indices)
    labels = y[indices] if config.task == "classification" else None
    if labels is not None and size < len(np.unique(labels)):
        raise ValueError("Sample size is smaller than the number of classes.")
    if labels is not None and len(indices) - size < len(np.unique(labels)):
        size = len(indices) - len(np.unique(labels))
    selected, _ = train_test_split(indices, train_size=size, random_state=seed, stratify=labels)
    return list(selected)


def score(pipeline, frame, y, config):
    predictions = pipeline.predict(frame)
    probabilities = pipeline.predict_proba(frame) if config.task == "classification" else None
    result = evaluate(
        config.task, y, predictions, probabilities, getattr(pipeline, "classes_", None)
    )
    value = result["metrics"][config.metric]
    if value is None:
        raise ValueError("The primary metric is undefined for the explanation sample.")
    return -value if config.metric in LOWER_IS_BETTER else value


def transformed_groups(preprocess, schema, config):
    numeric = [name for name in config.features if schema[name] == "numerical"]
    categorical = [name for name in config.features if schema[name] != "numerical"]
    groups = list(numeric)
    if categorical:
        encoder = preprocess.named_transformers_["categorical"]["encode"]
        infrequent = encoder.infrequent_categories_
        for name, categories, rare in zip(
            categorical, encoder.categories_, infrequent, strict=True
        ):
            width = len(categories) - (len(rare) - 1 if rare is not None else 0)
            groups.extend([name] * width)
    return groups


def shap_values(pipeline, frame, background, schema, config):
    import shap

    estimator = pipeline["estimator"]
    classes = getattr(estimator, "classes_", None)
    if classes is not None and len(classes) != 2:
        raise ValueError("SHAP currently supports binary classification and regression.")
    preprocess = pipeline["preprocess"]
    transformed = preprocess.transform(frame)
    reference = preprocess.transform(background)
    if transformed.shape[1] * (len(frame) + len(background)) > 100_000:
        raise ValueError("Transformed SHAP sample exceeds its bounded cell count.")
    transformed = transformed.toarray() if issparse(transformed) else transformed
    reference = reference.toarray() if issparse(reference) else reference
    if hasattr(estimator, "coef_"):
        explainer = shap.LinearExplainer(estimator, shap.maskers.Independent(reference))
        output = explainer(transformed)
        expected = (
            estimator.decision_function(transformed)
            if classes is not None
            else estimator.predict(transformed)
        )
        scale = "log_odds" if classes is not None else "prediction"
        values, bases = output.values, output.base_values
    else:
        explainer = shap.TreeExplainer(estimator, reference, feature_perturbation="interventional")
        output = explainer(transformed)
        values, bases = output.values, output.base_values
        if classes is not None:
            values, bases = values[:, :, 1], bases[:, 1]
        expected = (
            estimator.predict_proba(transformed)[:, 1]
            if classes is not None
            else estimator.predict(transformed)
        )
        scale = "probability" if classes is not None else "prediction"
    groups = transformed_groups(preprocess, schema, config)
    if len(groups) != values.shape[1]:
        raise ValueError("Transformed feature grouping failed.")
    grouped = np.column_stack(
        [
            values[:, [index for index, name in enumerate(groups) if name == feature]].sum(axis=1)
            for feature in config.features
        ]
    )
    bases = np.broadcast_to(np.asarray(bases).reshape(-1), (len(frame),))
    reconstructed = bases + grouped.sum(axis=1)
    if not np.allclose(expected, reconstructed, rtol=1e-4, atol=1e-5):
        raise ValueError("SHAP additivity verification failed.")

    def safe_value(value):
        return None if pd.isna(value) else str(value)[:160]

    return {
        "method": "shap",
        "shap_version": shap.__version__,
        "output_scale": scale,
        "explained_class": str(classes[1]) if classes is not None else None,
        "global": [
            {"feature": feature, "importance": float(np.mean(np.abs(grouped[:, index])))}
            for index, feature in enumerate(config.features)
        ],
        "sampled_contributions": grouped.tolist(),
        "local": {
            "base_value": float(bases[0]),
            "output": float(expected[0]),
            "additivity_verified": True,
            "prediction": str(pipeline.predict(frame.iloc[:1])[0]),
            "probabilities": dict(
                zip(
                    map(str, classes),
                    map(float, pipeline.predict_proba(frame.iloc[:1])[0]),
                    strict=True,
                )
            )
            if classes is not None
            else None,
            "contributions": [
                {
                    "feature": feature,
                    "value": safe_value(frame.iloc[0][feature]),
                    "contribution": float(grouped[0, index]),
                }
                for index, feature in enumerate(config.features)
            ],
        },
    }


def explain(frame, y, config, payload, directory):
    request = ExplanationConfig.model_validate(payload["explanation"])
    source = Path(payload["model_directory"])
    artifact = source / "pipeline.joblib"
    if (
        artifact.stat().st_size != payload["model_bytes"]
        or checksum(artifact) != payload["model_sha256"]
    ):
        raise OSError("Model integrity verification failed.")
    split_path = source / "split.json"
    if checksum(split_path) != payload["split_sha256"]:
        raise OSError("Split integrity verification failed.")
    splits = json.loads(split_path.read_text(encoding="utf-8"))
    model = joblib.load(artifact)
    test = sample_indices(splits["test"], y, config, request.sample_size, request.seed)
    sample = frame.iloc[test]
    result = {
        "model_id": str(request.model_id),
        "sample_rows": len(test),
        "sample_sha256": hashlib.sha256(json.dumps(test).encode()).hexdigest(),
        "model_sha256": payload["model_sha256"],
        "metric": config.metric,
        "seed": request.seed,
        "scikit_learn_version": version("scikit-learn"),
        "caveats": [
            "Explanations depend on the fitted model and sampled data; they do not establish causality.",
            "Correlated features can share or mask importance. Results may differ between model versions.",
            "Predictive accuracy does not establish fairness.",
        ],
    }
    if request.method == "permutation":
        importance = permutation_importance(
            model,
            sample,
            y[test],
            scoring=lambda estimator, data, target: score(estimator, data, target, config),
            n_repeats=3,
            random_state=request.seed,
            n_jobs=1,
        )
        result.update(
            method="permutation",
            global_importance_direction="performance_decrease",
            global_score=score(model, sample, y[test], config),
        )
        result["global"] = [
            {
                "feature": feature,
                "importance": float(importance.importances_mean[index]),
                "std": float(importance.importances_std[index]),
            }
            for index, feature in enumerate(config.features)
        ]
        estimator = model["estimator"]
        if hasattr(estimator, "feature_importances_"):
            groups = transformed_groups(model["preprocess"], payload["schema"], config)
            result["native_tree_importance"] = [
                {
                    "feature": feature,
                    "importance": float(
                        sum(
                            estimator.feature_importances_[index]
                            for index, name in enumerate(groups)
                            if name == feature
                        )
                    ),
                }
                for feature in config.features
            ]
        elif hasattr(estimator, "coef_"):
            groups = transformed_groups(model["preprocess"], payload["schema"], config)
            coefficients = np.atleast_2d(estimator.coef_)
            if coefficients.size <= 2000 and coefficients.shape[1] == len(groups):
                result["native_linear_coefficients"] = {
                    "representation": "transformed features; coefficient magnitudes depend on preprocessing",
                    "classes": list(map(str, estimator.classes_[-coefficients.shape[0] :]))
                    if hasattr(estimator, "classes_")
                    else None,
                    "features": groups,
                    "coefficients": coefficients.tolist(),
                }
    else:
        background = sample_indices(
            splits["train"] + splits["validation"], y, config, request.background_size, request.seed
        )
        result.update(shap_values(model, sample, frame.iloc[background], payload["schema"], config))
        result["background_rows"] = len(background)
        result["background_sha256"] = hashlib.sha256(json.dumps(background).encode()).hexdigest()
    output = directory / "explanation.json"
    raw = json.dumps(result, allow_nan=False).encode()
    if len(raw) > 1_000_000:
        raise ValueError("Explanation size limit exceeded.")
    output.write_bytes(raw)
    os.chmod(output, 0o600)
    return {"artifact_bytes": len(raw), "sha256": checksum(output), "method": request.method}
