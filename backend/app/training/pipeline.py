from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge, SGDClassifier, SGDRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from app.training.contracts import ExperimentConfig
from app.training.search_space import validate_parameters


@dataclass(frozen=True)
class AlgorithmSpec:
    task: str
    constructor: type
    parameters: dict
    scale: bool = False
    class_weight: bool = False
    probability: bool = False
    sparse: bool = True
    decision_score: bool = False


REGISTRY = {
    "logistic": AlgorithmSpec(
        "classification",
        LogisticRegression,
        {"max_iter": 200},
        scale=True,
        class_weight=True,
        probability=True,
        decision_score=True,
    ),
    "classification_tree": AlgorithmSpec(
        "classification",
        DecisionTreeClassifier,
        {"max_depth": 8, "min_samples_leaf": 2},
        class_weight=True,
        probability=True,
    ),
    "classification_forest": AlgorithmSpec(
        "classification",
        RandomForestClassifier,
        {"n_estimators": 32, "max_depth": 8, "min_samples_leaf": 2, "n_jobs": 1},
        class_weight=True,
        probability=True,
    ),
    "sgd_classifier": AlgorithmSpec(
        "classification",
        SGDClassifier,
        {"loss": "log_loss", "max_iter": 500, "tol": 0.001},
        scale=True,
        class_weight=True,
        probability=True,
        decision_score=True,
    ),
    "ridge": AlgorithmSpec(
        "regression", Ridge, {"solver": "lsqr", "alpha": 1.0, "max_iter": 500}, True
    ),
    "regression_tree": AlgorithmSpec(
        "regression", DecisionTreeRegressor, {"max_depth": 8, "min_samples_leaf": 2}
    ),
    "regression_forest": AlgorithmSpec(
        "regression",
        RandomForestRegressor,
        {"n_estimators": 32, "max_depth": 8, "min_samples_leaf": 2, "n_jobs": 1},
    ),
    "sgd_regressor": AlgorithmSpec(
        "regression", SGDRegressor, {"max_iter": 500, "tol": 0.001}, True
    ),
}


def finite_numbers(frame):
    values = np.asarray(frame, dtype=np.float64).copy()
    values[~np.isfinite(values)] = np.nan
    return values


def categorical_strings(frame):
    values = pd.DataFrame(frame).astype("string").to_numpy(dtype=object, na_value=np.nan)
    return values


def build_pipeline(
    config: ExperimentConfig, schema: dict[str, str], algorithm: str, overrides=None
) -> Pipeline:
    baseline = algorithm == "baseline"
    spec = REGISTRY.get(algorithm)
    if not baseline and (
        spec is None or spec.task != config.task or (config.sparse and not spec.sparse)
    ):
        raise ValueError("Candidate is ineligible for this task or matrix representation.")
    numeric = [name for name in config.features if schema[name] == "numerical"]
    categorical = [name for name in config.features if schema[name] in {"categorical", "boolean"}]
    if len(numeric) + len(categorical) != len(config.features):
        raise ValueError("Unsupported input schema.")
    steps = [
        ("finite", FunctionTransformer(finite_numbers)),
        (
            "impute",
            SimpleImputer(
                strategy="constant"
                if config.numeric_imputation == "zero"
                else config.numeric_imputation,
                fill_value=0,
                keep_empty_features=True,
            ),
        ),
    ]
    if spec and spec.scale and config.scaling == "auto":
        steps.append(("scale", StandardScaler()))
    categorical_steps = [
        ("strings", FunctionTransformer(categorical_strings)),
        (
            "impute",
            SimpleImputer(
                strategy=config.categorical_imputation,
                fill_value="__missing__",
                keep_empty_features=True,
            ),
        ),
        (
            "encode",
            OneHotEncoder(
                handle_unknown="infrequent_if_exist",
                max_categories=config.max_categories,
                sparse_output=config.sparse,
            ),
        ),
    ]
    preprocess = ColumnTransformer(
        [
            ("numeric", Pipeline(steps), numeric),
            ("categorical", Pipeline(categorical_steps), categorical),
        ],
        sparse_threshold=1.0 if config.sparse else 0.0,
    )
    if baseline:
        estimator = (
            DummyClassifier(strategy="prior")
            if config.task == "classification"
            else DummyRegressor(strategy="mean")
        )
    else:
        parameters = {**spec.parameters, "random_state": config.seed}
        if overrides is not None:
            parameters.update(validate_parameters(algorithm, overrides))
        if spec.class_weight:
            parameters["class_weight"] = None if config.class_weight == "none" else "balanced"
        estimator = spec.constructor(**parameters)
    return Pipeline([("preprocess", preprocess), ("estimator", estimator)])
