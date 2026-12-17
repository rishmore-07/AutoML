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
