# ML engine design

## Scientific workflow

Confirm immutable dataset version, target, task and primary metric. Save reproducible train/validation/test indices and seed. Stratify classification where feasible, use group-aware splits for known related rows, and reject invalid splits or insufficient class counts. A time-ordered evaluation requires explicit split semantics. Fit imputation, encoders, scaling and feature selection within training partitions or folds. Restrict resampling and representative subsampling to those partitions. Profile data quality for users, and treat suspicious associations as indicators requiring review.

Use `Pipeline` and `ColumnTransformer` for preprocessing parity. Fit bounded sparse one-hot encoding where supported, cap cardinality and transformed width, and handle unseen categories. Select linear scaling and sparse/dense conversion per estimator. Use common evaluation partitions and metrics across candidates.

| Task | Eligible CPU algorithms |
|---|---|
| Classification | Logistic Regression, Decision Tree, Random Forest, SGD Classifier, Gradient Boosting, optional XGBoost |
| Regression | Linear Regression, Ridge Regression, Decision Tree Regressor, Random Forest Regressor, SGD Regressor, Gradient Boosting, optional XGBoost |

Filter candidates by task, data types, sparsity, cardinality, estimated width and memory, metric requirements, artifact size and remaining time. Bound tree depth, estimators and threads. Use incremental SGD only with supported transformations and a stable training-derived feature map. Evaluate XGBoost after dependency and resource benchmarks. Deep learning, GPU and distributed training are deferred.

## Selection, evaluation and explanations

Establish a cheap viable baseline. Tune sequentially with Optuna over validation or CV results within the trial cap and hard job deadline. Reserve time for refit, final evaluation and artifact publication. Record skipped candidates, failed trials and remaining budget. Rank by the primary validation metric with explicit resource trade-offs. Freeze model and any threshold before a final refit on allowed development data and one test evaluation. Record metric direction, class averaging and undefined cases. Support classification precision, recall, F1, ROC-AUC and PR-AUC where valid, and regression MAE, RMSE and R².

Bound SHAP background and explanation samples and permutation repetitions, and state which model and split were used. Save preprocessing and estimator together with dataset checksum, split, runtime manifest, schema, measured size and artifact checksum. Validate serving parity after reload. [Resource limits](RESOURCE_MANAGEMENT.md), [artifact portability](INFRASTRUCTURE_DESIGN.md)
