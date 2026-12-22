"""Versioned bounded parameters. No arbitrary estimator arguments enter the pipeline."""

SEARCH_VERSION = "1"

TREE = {"max_depth": (4, 6, 8, 10), "min_samples_leaf": (1, 2, 4, 8)}
FOREST = {**TREE, "n_estimators": (16, 24, 32), "max_features": ("sqrt", 0.5, 1.0)}
SGD = {"alpha": (0.0001, 0.001, 0.01), "penalty": ("l2", "l1", "elasticnet")}
SPACES = {
    "logistic": {"C": (0.01, 0.1, 1.0, 10.0)},
    "classification_tree": {**TREE, "criterion": ("gini", "entropy")},
    "classification_forest": FOREST,
    "sgd_classifier": SGD,
    "ridge": {"alpha": (0.01, 0.1, 1.0, 10.0, 100.0)},
    "regression_tree": TREE,
    "regression_forest": FOREST,
    "sgd_regressor": SGD,
}


def validate_parameters(algorithm: str, parameters: dict) -> dict:
    space = SPACES.get(algorithm)
    if space is None or parameters.keys() != space.keys():
        raise ValueError("Invalid bounded search parameters.")
    for name, value in parameters.items():
        if not any(type(value) is type(choice) and value == choice for choice in space[name]):
            raise ValueError("Search parameter outside the approved range.")
    return dict(parameters)


def suggest(trial, algorithm: str) -> dict:
    return {
        name: trial.suggest_categorical(name, choices)
        for name, choices in SPACES[algorithm].items()
    }
