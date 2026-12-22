from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

Task = Literal["classification", "regression"]
Metric = Literal[
    "accuracy",
    "precision",
    "recall",
    "f1",
    "balanced_accuracy",
    "roc_auc",
    "average_precision",
    "mae",
    "mse",
    "rmse",
    "r2",
    "mape",
]
Algorithm = Literal[
    "logistic",
    "classification_tree",
    "classification_forest",
    "sgd_classifier",
    "ridge",
    "regression_tree",
    "regression_forest",
    "sgd_regressor",
]
CLASSIFICATION = {
    "accuracy",
    "precision",
    "recall",
    "f1",
    "balanced_accuracy",
    "roc_auc",
    "average_precision",
}
LOWER_IS_BETTER = {"mae", "mse", "rmse", "mape"}
CLASSIFIERS = {"logistic", "classification_tree", "classification_forest", "sgd_classifier"}


class ExperimentConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=3, max_length=80)
    dataset_id: UUID
    dataset_version: int = Field(ge=1)
    target: str = Field(min_length=1, max_length=128)
    task: Task
    metric: Metric
    features: list[str] = Field(min_length=1, max_length=49)
    algorithms: list[Algorithm] = Field(min_length=1, max_length=3)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    train_percent: int = Field(default=60, ge=40, le=80)
    validation_percent: int = Field(default=20, ge=10, le=40)
    test_percent: int = Field(default=20, ge=10, le=40)
    split_strategy: Literal["random", "temporal", "group"] = "random"
    profile: Literal["lightweight", "standard", "large"] = "lightweight"
    budget_seconds: int = Field(default=90, ge=20, le=120)
    numeric_imputation: Literal["median", "mean", "zero"] = "median"
    categorical_imputation: Literal["most_frequent", "constant"] = "most_frequent"
    scaling: Literal["auto", "none"] = "auto"
    max_categories: int = Field(default=16, ge=2, le=32)
    sparse: bool = True
    class_weight: Literal["none", "balanced"] = "none"
    strategy: Literal["quick", "optimised"] = "quick"
    sampler: Literal["random", "tpe"] = "random"
    trial_budget: int = Field(default=5, ge=1, le=5, strict=True)
    cv_folds: int = Field(default=3, ge=2, le=3, strict=True)

    @model_validator(mode="after")
    def consistency(self) -> Self:
        if len(self.name.strip()) < 3:
            raise ValueError(
                "Experiment name must contain at least three non-whitespace characters."
            )
        if self.target in self.features or len(set(self.features)) != len(self.features):
            raise ValueError("Exclude the target and select unique input features.")
        if len(set(self.algorithms)) != len(self.algorithms):
            raise ValueError("Select unique candidate algorithms.")
        classification = self.task == "classification"
        if (self.metric in CLASSIFICATION) != classification or any(
            (algorithm in CLASSIFIERS) != classification for algorithm in self.algorithms
        ):
            raise ValueError("Select metrics and algorithms that support the confirmed task.")
        if not classification and self.class_weight != "none":
            raise ValueError("Class weights apply to classification only.")
        if self.train_percent + self.validation_percent + self.test_percent != 100:
            raise ValueError("Split percentages must add up to 100.")
        return self


class Admission(BaseModel):
    decision: Literal["accepted", "accepted_with_warnings", "modification_recommended", "rejected"]
    warnings: list[str]
    reasons: list[str]
    estimates: dict[str, int]


class ExplanationConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model_id: UUID
    method: Literal["permutation", "shap"] = "permutation"
    sample_size: int = Field(default=32, ge=10, le=64, strict=True)
    background_size: int = Field(default=24, ge=10, le=32, strict=True)
    budget_seconds: int = Field(default=60, ge=20, le=120, strict=True)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
