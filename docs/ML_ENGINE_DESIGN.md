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

## Phase 3 local implementation

The implemented modules in `backend/app/training/` are configuration and admission, pipeline registry, splitting and evaluation, deterministic selection, isolated stage execution and supervision. The web API supplies authorized immutable dataset paths, configuration and schema to the executor; ML stages do not import FastAPI or receive database credentials. A future durable worker can replace the local request orchestration while preserving these inputs and results.

The registry provides logistic regression, a classification tree, classification forest and log-loss SGD classifier, plus Ridge, a regression tree, regression forest and SGD regressor. Trees are limited to depth eight and minimum leaf size two; forests use 32 trees and one job. Linear models have fixed bounded iterations and optional numerical scaling. All registered algorithms support the requested task and sparse input; the classification algorithms provide class probabilities and optional balanced class weights. Baselines are a prior dummy classifier and mean dummy regressor. All candidates use the same partition protocol.

Default splits are 60/20/20 with seed 42. Classification is stratified twice and requires every class in each partition. Unsupported time-aware and group-aware configuration is rejected. The explicit feature list excludes the target, identifier-like columns and datetime columns. Full-data profiles support exploratory admission only. Numerical non-finite values become missing; median, mean or zero imputation is supported. Categorical and boolean fields are converted consistently, imputed with a most-frequent or constant value, and one-hot encoded with a 2–32 category bound and unknown-category handling. Sparse encoding is preferred where it reduces the resulting matrix density. Each candidate's preprocessing is fitted exclusively on training observations. A fresh selected pipeline fits training and validation combined.

Classification metrics include accuracy, balanced accuracy, binary precision/recall/F1 with the lexicographically last class as positive, or macro metrics in multiclass settings. Undefined class precision is excluded from the macro average and reported unavailable if the metric has no defined value. ROC-AUC is binary or macro one-vs-rest, and the precision-recall summary is average precision. The confusion matrix rows are actual classes and columns predicted classes. Regression reports MAE, MSE, RMSE, R² and MAPE as a fractional ratio when every absolute target exceeds 1e-8. Undefined values are null with a reason. ROC/PR and actual/predicted points are capped at 100 per curve and regression residuals use ten bins.

The executor selects eligible completed candidates using the declared validation metric direction, then fixed algorithm simplicity and identifier for exact ties. It records whether a candidate improves on the baseline when both primary metrics are defined. Final test evaluation occurs after selection and fresh refit. A trusted Joblib pipeline is serialized privately, SHA-256 checked and reloaded to reproduce predictions. The artifact and split manifest are retained under a generated UUID; a SQL transaction publishes its metadata after the checks. There is no cross-store atomic transaction.

## Phase 4 reuse and publication

The Phase 3 algorithms, split protocol, preprocessing, baseline and derived evaluation metrics are preserved. The independent worker verifies raw/Parquet hashes and the configuration digest before calling the existing executor. Attempt-specific UUID directories contain split manifests and fitted artifacts. Final checksum, size and reload checks precede a fenced transaction that publishes the job result, candidates and immutable model reference. A successful commit owns the artifact. Failed or superseded attempts become cleanup-pending records, and reconciliation checks model references before removing private files. A retry can recompute within one original deadline. Job attempts and result publication are durable while computation is at-least-once where recovery is required.
