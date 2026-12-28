# Benchmarking strategy

Local Phase 3 and Phase 4 measurements are recorded below. External framework comparison and hosted capacity validation remain planned.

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

Treat OOMs, invalid models, timeouts and skipped candidates as outcomes in the report. Record actual rows and candidate counts. Report ingestion, profiling, fit and inference limits independently. The [resource profiles](RESOURCE_MANAGEMENT.md) are design ceilings and the [deferred Oracle checkpoint](DEPLOYMENT.md) establishes infrastructure feasibility after Phase 9 and before public release.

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

## Phase 4 durable worker measurements (2026-12-22)

Run `./scripts/benchmark-durable.ps1` in a disposable Compose project with unique database credentials, two real workers, PostgreSQL 17 and an authenticated HTTP client on the Compose network. The API had one CPU and 512 MiB. Each worker had 1.5 CPU and 512 MiB. The fixtures, seeds, split ratios, metric definitions and 120 s budget match the Phase 3 standalone benchmark above. The new run uses actual CSV intake rather than direct fixture-to-Parquet generation. All five comparable jobs and a sixth three-candidate 25,000-row job completed. A competing queued job was cancelled in 34.61 ms, while the first job held the shared slot. All six model records survived a full-stack stop and restart. Every pipeline passed the separate training-time reload and verification step.

| Dataset | Phase 3 / 4 final metric | Phase 3 execution s | Phase 4 submission ms | Queue wait s | Worker execution s | Client run s | Peak child MiB | Artifact bytes |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Iris | F1 0.933 / 0.933 | 25.39 | 49.15 | 1.100 | 26.31 | 28.09 | 204.9 | 1922 |
| Diabetes | RMSE 53.777 / 53.777 | 30.45 | 65.88 | 1.604 | 24.12 | 26.14 | 203.8 | 2038 |
| Synthetic 1000 | F1 0.843 / 0.843 | 29.13 | 40.95 | 0.038 | 21.75 | 22.24 | 205.3 | 3717 |
| Synthetic 10000 | RMSE 1.195 / 1.195 | 23.98 | 50.03 | 0.393 | 20.84 | 21.53 | 212.5 | 4154 |
| Synthetic 25000 | F1 0.837 / 0.837 | 32.46 | 36.34 | 0.699 | 23.96 | 25.43 | 249.6 | 4960 |

The client interval includes queue wait, polling, final detail retrieval and five post-completion status probes. All five winners and baseline/candidate validation scores agree to the reported precision with Phase 3. The sixth job (same 25,000-row data, with random forest added) submitted in 39.64 ms and completed in 32.05 s. Baseline, logistic, tree and forest validation F1 scores were 0.000, 0.864, 0.814 and 0.680. Logistic won with held-out F1 0.8365 and 4,960 artifact bytes, and final child RSS was 250.6 MiB. The identical three-candidate configuration was absent from the Phase 3 standalone table. The previous Phase 3 authenticated three-candidate measurement used a different generator.

| Dataset | Raw / stored Parquet bytes | Profile s | Child startup overhead s (sum) | Stage CPU s (sum) | Load / split / preprocessing / fit / predict s (sums) | Serialize / verify s | Peak sampled scratch bytes |
|---|---|---:|---:|---:|---|---|---:|
| Iris | 2719 / 2050 | 0.333 | 25.010 | 1.233 | 0.492 / 0.041 / 0.358 / 0.045 / 0.022 | 0.013 / 0.014 | 2599 |
| Diabetes | 95134 / 15920 | 0.431 | 23.401 | 0.667 | 0.330 / 0.013 / 0.240 / 0.012 / 0.019 | 0.003 / 0.011 | 4175 |
| Synthetic 1000 | 49100 / 26259 | 0.233 | 20.815 | 0.893 | 0.329 / 0.012 / 0.281 / 0.033 / 0.037 | 0.005 / 0.015 | 8644 |
| Synthetic 10000 | 1388060 / 604367 | 0.708 | 19.477 | 1.270 | 0.513 / 0.012 / 0.487 / 0.186 / 0.047 | 0.004 / 0.014 | 63081 |
| Synthetic 25000 | 5845507 / 2509375 | 1.554 | 20.338 | 3.561 | 0.865 / 0.165 / 0.863 / 1.019 / 0.070 | 0.004 / 0.020 | 168887 |

Fixed overhead dominates these small jobs. Each run used five isolated Python subprocesses (split, baseline, two candidates, final refit). Startup overhead is child wall time less measured stage time, so it includes interpreter/import costs, launch, IPC and exit. The average per-child overhead was approximately 3.9–5.0 s. The fit and stage CPU observations support investigating reusable isolation mechanisms in a later approved milestone. Current process isolation and immutable split behavior are preserved. Single runs describe local behavior with host contention and do not support a comparative speed claim.

The successful benchmark runs preceded the final preparation-stage headroom adjustment from 12 to 20 seconds, which arose after a later busy-host Chrome failure. The completed benchmark measurements use the earlier tighter stage budget. The final configuration retains the same cumulative training deadline and final-refit reserve.

The zero-F1 synthetic dummy baseline is consistent with `DummyClassifier(strategy="prior")`, which predicts the most frequent class, and binary F1 for positive label `yes`. Training/validation class counts were 444/156 and 148/52 (1,000 rows), and 11,228/3,772 and 3,743/1,257 (25,000 rows), ordered `no`/`yes`. Predicting only the majority class yields zero recall and F1 for the positive label, undefined precision (represented as null), and validation accuracies 0.740 and 0.7486. Iris uses macro averaging across three balanced classes. Hyperparameters and metrics were preserved.

### Responsive API and resource consumption

Concurrent authenticated reads probed seven routes during each of five jobs. The table gives ranges of the individual workload medians and p95s in milliseconds. Each active route has 291 measurements total and each idle route has 50, except idle job status with 25. Profiling probes have 65 measurements per route. These are local Compose-network timings.

| Route | Idle median / p95 range | Training median / p95 range | Profiling median / p95 range |
|---|---|---|---|
| `/health` | 9–15 / 13–25 | 11–15 / 22–23 | 7–12 / 10–27 |
| `/ready` | 15–20 / 19–58 | 17–21 / 36–53 | 17–38 / 33–121 |
| Projects | 47–75 / 61–99 | 61–80 / 123–165 | 39–70 / 65–173 |
| Datasets | 56–89 / 79–110 | 71–91 / 137–205 | 42–87 / 70–180 |
| Experiments | 52–85 / 64–105 | 75–94 / 138–201 | — |
| Job history | 60–91 / 89–124 | 101–117 / 181–247 | 59–148 / 104–322 |
| Job status | 26–34 / 30–61 | 79–99 / 155–241 | — |

Idle Docker samples measured API 67.33 MiB, workers 59.67 and 59.66 MiB, and PostgreSQL 36.19 MiB. Lifetime cgroup memory peaks were API 135.4 MiB, workers 228.1 and 231.4 MiB, and PostgreSQL 107.2 MiB. Corresponding cumulative CPU seconds, including initialization and polling, were 79.63, 39.55, 141.27 and 30.35. Docker and per-child RSS account for memory differently. The worker's 340 MiB sampled RSS threshold, 64 MiB sampled scratch threshold, 512 MiB cgroup ceiling and stage deadlines apply independently. Scratch sampling can miss sub-interval spikes. Results do not establish cloud resource capacity.

A separate live Chrome training sample, after the API container was restarted during classification, recorded API 79.91 MiB at 39.58% CPU, worker 236.3 MiB at 107.24% CPU and PostgreSQL 88.66 MiB at 20.58% CPU. Worker logs showed `Evaluating logistic on validation data` for the same attempt that had prepared the splits and baseline before the API restart. These point-in-time Docker statistics are distinct from lifetime cgroup peaks and per-child RSS.

The focused `./scripts/benchmark-durable.ps1 -Quick` run independently completed Iris and Diabetes, with submissions of 81.76 and 51.10 ms and observed client intervals of 30.44 and 28.69 s. A second worker could not claim the competing queued job while Iris was training. Actual competing preview, profile and upload requests returned `429 PROCESSING_BUSY` in 534.43, 534.56 and 530.86 ms respectively. Following a complete stop and restart of PostgreSQL, API and both workers, the test client read both private pipeline files, verified their sizes and SHA-256 checksums, reloaded each trusted Joblib pipeline, evaluated its original held-out split and reproduced the recorded primary metric within numerical tolerance. The cancelled queued job also retained its terminal state.

### Private Standard and Large research

`docker run --rm --cpus 1.5 --memory 768m -e OPENBLAS_NUM_THREADS=1 -e OMP_NUM_THREADS=1 --entrypoint python automl-studio-backend:test -m tests.benchmark_scaling` generated narrow regression fixtures privately on AMD64. Each fixture used eight numerical inputs, one 251-level categorical input, seeded noise, missing data, default bounded encoding, a dummy baseline, one Ridge candidate, and a 120 s cumulative budget. The 768 MiB research container includes the fixture generator and training supervisor, and the child retains the 340 MiB monitored RSS ceiling and 64 MiB scratch ceiling. Public CSV intake limits were preserved.

| Rows × inputs | Outcome | Execution s | Observed stage RSS MiB | Held-out RMSE | Artifact bytes |
|---|---|---:|---:|---:|---:|
| 50,000 × 9 | Completed | 26.10 | 229.2 | 1.1931 | 3806 |
| 100,000 × 9 | Completed | 21.55 | 259.8 | 1.2015 | 3813 |
| 250,000 × 9 | Final refit failed at memory threshold | 24.41 | 314.9 in completed stages | — | — |

At 250,000 rows both validation fits completed, then the supervisor rejected the final stage because measured child RSS exceeded 340 MiB. The failed stage did not return a complete resource observation or publish a model. The probe stopped at that boundary and did not attempt 500,000 or 1,000,000 rows. This establishes a narrow 100,000-row private research result and a memory-limited failure at 250,000 rows. Standard and Large remain disabled pending broader shape, preprocessing and estimator benchmarks and explicit approval. The current pipeline materializes projected data and transformed partitions, including for SGD. See [larger dataset strategy](LARGE_DATASET_STRATEGY.md).

## Phase 5 comparison harness

`backend/tests/benchmark_advanced.py` generates the Phase 3/4 deterministic fixtures and bundled Breast Cancer Wisconsin data. Quick and Optimised use the actual Studio executor. The FLAML controlled mode uses its tuning interface with the Studio search spaces, independent fold pipelines, identical split and primary metric. Native mode delegates model selection and internal evaluation/preprocessing to FLAML and restricts its documented estimator family. The external driver enforces process RSS, scratch and elapsed thresholds, records failures and retains only JSON observations. Run the locked benchmark-only `benchmarks/Dockerfile.phase5` image with a 512 MiB container and one numerical thread. Dataset provenance and actual results are recorded in the Phase 5 status evidence.

The benchmark uses scikit-learn 1.10.0's bundled Iris (150 rows, four features), Diabetes (442 rows, ten features) and Breast Cancer Wisconsin Diagnostic (569 rows, 30 features). The diabetes fixture retains the library's upstream normalisation for comparability with Phase 4. Application preprocessing is fitted inside each development fold. Iris originated with R. A. Fisher (1936), and the Wisconsin dataset with Wolberg, Mangasarian, Street and Street (1993). The UCI source releases are CC BY 4.0. No raw dataset copy is committed. Synthetic fixtures use seed 42 and controlled mixtures of numerical and categorical features, missingness and cardinality. [Scikit-learn datasets](https://scikit-learn.org/stable/datasets/toy_dataset.html), [Iris source](https://archive.ics.uci.edu/dataset/53/iris), [Wisconsin source](https://doi.org/10.24432/C5DW2B).

Reproduce on Linux AMD64 or Docker Desktop using:

```powershell
docker build --target test -t automl-studio-backend:phase5-test backend
docker build -f benchmarks/Dockerfile.phase5 -t automl-studio-benchmark:phase5 benchmarks
docker run --rm --network none --memory 512m --cpus 1.5 -e OPENBLAS_NUM_THREADS=1 -e OMP_NUM_THREADS=1 automl-studio-benchmark:phase5 python -m tests.benchmark_advanced
```

For the authenticated API, worker latency and persistent restart evidence, run `scripts/benchmark-durable.ps1 -Advanced` using its uniquely named disposable Compose project. For private optimised scaling, run `python -m tests.benchmark_scaling --optimised` in the locked test image with the same container envelope.

## Phase 6 evaluation

The deterministic routing fixtures label 20 prompts before execution. The PostgreSQL assistant tests verify numbers against stored profiles and actual models, check action permissions and compare job IDs across concurrent requests. Timings use a monotonic clock around the ASGI client. Storage uses PostgreSQL row sizes for the test conversation. Provider mocks test protocol behavior only. A direct live LLM comparison requires an authorised key and matched synthetic tasks. [Results](PHASE6_VERIFICATION.md)
