# Benchmarking strategy

Status is planned. There are no measured performance, capacity or superiority claims.

## Reproducible comparison

Compare AutoML Studio, FLAML and AutoGluon in isolated environments using identical raw snapshots, target definitions, split indices, fixed seeds, metrics, CPU/RAM/thread caps, scratch quota and outer execution budget. Pin interpreter, dependency versions, container digests and code commit. Run each framework separately on the same hardware. Exercise native AMD64 and ARM64 hosts as separate comparisons. Disable benchmark GPU use.

In the controlled track, use externally supplied training and validation splits and score the frozen winner on the same untouched test split. Fix equivalent settings where supported and report unavoidable deviations. If comparing native presets or stacking, label that as a separate track. Include parsing/profiling timing as a separate measurement, and charge search, preprocessing, refit and artifact publication to the common training budget. Use fixed repetitions and capture individual runs.

## Workloads and measures

Include ordinary classification, rare-positive classification, regression, a high-cardinality mixed dataset, and deterministic synthetic fixtures at 10k, 25k, 100k, and 1M rows. Include sparse and dense limits and malformed intake fixtures. Store dataset provenance, redistribution status, fixture-generation settings, manifests and checksums.

| Measure | Protocol |
|---|---|
| Predictive performance | Predeclared metrics and averaging. Use PR-AUC or a stated precision/recall target for imbalance, and MAE/RMSE for regression |
| Profiling and training | Wall duration per stage, CPU seconds and quota-normalised utilisation, peak process-tree RAM, container memory peak and scratch usage |
| Serving | Cold reload, warm prediction p50/p95 and throughput at fixed batch sizes, artifact bytes required for reload, schema and prediction parity |
| Recovery | Force timeout, kill, lease loss and restart. Record duplicate submissions, cancelled jobs, result and artifact recovery, terminal status and rejected stale writes |
| Public feasibility | Test API latency under worker load, external auth, HTTPS and verified billing configuration on the selected deployment |

Treat OOMs, invalid models, timeouts and skipped candidates as outcomes in the report. Record actual rows and candidate counts. Report ingestion, profiling, fit and inference limits independently. The [resource profiles](RESOURCE_MANAGEMENT.md) are unverified ceilings and the [early Oracle checkpoint](DEPLOYMENT.md) establishes infrastructure feasibility before public release.

## Phase 3 measured training

Executed `python -m tests.benchmark_training` from the Linux AMD64 CPython 3.12.16 backend test image (Docker Desktop 12 logical CPU threads and 7,919,992,832 bytes allocated RAM). The benchmark container had 1.5 CPU and 768 MiB, including fixture-generation libraries loaded in its parent; every training child used one numerical thread and the 340 MiB process RSS policy. The separate API integration uses a 512 MiB runtime container. Both bundled datasets and deterministic synthetic fixtures used seed 42, 60/20/20 partitioning, a 120 s total budget, two candidates and the corresponding dummy baseline. Synthetic rows use 5, 15 or 30 numerical inputs plus a 251-level categorical input with missing values; classification is approximately 25% positive. Numerical input is rounded to four decimals to fit the ingestion byte envelope. All five admissions accepted or accepted with an encoding warning, all completed and all five trusted reloads reproduced predictions.

| Dataset (rows × input features) | Primary metric | Baseline validation | Candidate validation | Selected | Final test | End-to-end s | Peak child MiB | Pipeline bytes |
|---|---|---:|---|---|---:|---:|---:|---:|
| Iris (150 × 4) | f1 | 0.167 | logistic 0.933; classification_tree 0.900 | logistic | 0.933 | 25.39 | 207.2 | 1921 |
| Diabetes (442 × 10) | rmse | 75.639 | ridge 51.103; regression_tree 61.023 | ridge | 53.777 | 30.45 | 205.5 | 2038 |
| Synthetic 1000 (1000 × 6) | f1 | 0.000 | logistic 0.885; classification_tree 0.878 | logistic | 0.843 | 29.13 | 207.4 | 3717 |
| Synthetic 10000 (10000 × 16) | rmse | 3.753 | ridge 1.181; regression_tree 1.396 | ridge | 1.195 | 23.98 | 214.0 | 4154 |
| Synthetic 25000 (25000 × 31) | f1 | 0.000 | logistic 0.864; classification_tree 0.814 | logistic | 0.837 | 32.46 | 252.3 | 4960 |

| Dataset | CSV bytes | Parquet bytes | Baseline / linear / tree preprocessing s / fit s | Final preprocessing s / fit s | Sum stage CPU s | Sampled peak work bytes | Final batch amortized prediction ms/row |
|---|---:|---:|---|---|---:|---:|---:|
| Iris | 2719 | 2324 | 0.078/0.000 · 0.057/0.009 · 0.067/0.003 | 0.069/0.017 | 0.838 | 2598 | 0.2245 |
| Diabetes | 95134 | 17919 | 0.103/0.001 · 0.073/0.007 · 0.129/0.004 | 0.122/0.007 | 1.311 | 4175 | 0.1191 |
| Synthetic 1000 | 49100 | 35815 | 0.070/0.001 · 0.070/0.011 · 0.095/0.007 | 0.077/0.014 | 0.938 | 8644 | 0.0541 |
| Synthetic 10000 | 1388060 | 892129 | 0.089/0.001 · 0.085/0.006 · 0.093/0.118 | 0.124/0.009 | 1.104 | 63081 | 0.0072 |
| Synthetic 25000 | 5845507 | 3989163 | 0.224/0.014 · 0.298/0.141 · 0.219/0.962 | 0.301/0.141 | 4.486 | 168887 | 0.0046 |

Wall clock includes process startups, split preparation, baseline, candidates, final refitting, test evaluation and serialization. Stage CPU excludes interpreter imports. Peak RSS is the maximum individual child measurement. The supervisor samples its private working directory roughly every 50 ms; each observed peak equaled the final split manifest and pipeline sizes. Network latency and sub-sampling-interval disk spikes are unmeasured. This run overlapped frontend verification, so timings include local host contention. The 25,000-row fixture verifies a representative 31-input configuration; the entire theoretical 50-field intake envelope and all algorithm/encoding combinations remain provisional. The Iris dataset is the bundled Fisher dataset; Diabetes is bundled from the Efron, Hastie, Johnstone and Tibshirani regression study. The test scripts use package-provided data and generate temporary fixtures locally, without redistributing data files. [scikit-learn toy datasets](https://scikit-learn.org/stable/datasets/toy_dataset.html)

### Authenticated 512 MiB API measurement

The updated development API completed a separate 25,000-row, 32-field CSV (31 inputs plus an imbalanced binary target), generated with Python's seeded random generator (42), 30 numerical features, a 251-level categorical feature and missing values. Raw size was 5,870,203 bytes, stored Parquet 2,508,747 bytes, upload 4.47 s and profiling 1.11 s. Admission accepted with warnings. The configured 120-second budget and maximum three competitive candidates were used, alongside the baseline. All four validation fits completed in a 36.70 s authenticated start request (36.60 s measured execution before the final SQL commit).

| Algorithm | Validation F1 | Preprocessing s | Estimator fit s | Peak child MiB |
|---|---:|---:|---:|---:|
| Dummy baseline | 0.0000 | 0.418 | 0.030 | 237.5 |
| Logistic regression | 0.8387 | 0.235 | 0.082 | 238.6 |
| Decision tree | 0.8126 | 0.205 | 0.777 | 238.1 |
| Random forest | 0.7618 | 0.197 | 2.463 | 237.6 |

Logistic regression won; final test F1 was 0.8437 and accuracy 0.9256. Fresh refit, private serialization, checksum and reload verification passed with a 4,950-byte pipeline and 251.9 MiB final child RSS. Container lifetime cgroup memory peak was 259,489,792 bytes (247.5 MiB, a different accounting metric from process RSS). Authenticated job and model metadata retrieval passed, and the generated verification project and its private artifacts were removed. This measures one concrete maximum-candidate configuration under the real 512 MiB API limit.
