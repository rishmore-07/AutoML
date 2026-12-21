from app.training.contracts import LOWER_IS_BETTER


def choose_winner(results: list[dict], metric: str) -> dict | None:
    eligible = [
        r
        for r in results
        if r["algorithm"] != "baseline"
        and r["status"] == "completed"
        and r["evaluation"]["metrics"].get(metric) is not None
    ]
    direction = 1 if metric in LOWER_IS_BETTER else -1
    complexity = {
        "logistic": 0,
        "ridge": 0,
        "sgd_classifier": 1,
        "sgd_regressor": 1,
        "classification_tree": 2,
        "regression_tree": 2,
        "classification_forest": 3,
        "regression_forest": 3,
    }
    return min(
        eligible,
        key=lambda r: (
            direction * r["evaluation"]["metrics"][metric],
            complexity[r["algorithm"]],
            r["algorithm"],
        ),
        default=None,
    )
