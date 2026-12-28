# Phase 5 local verification

## Implementation and acceptance evidence

| Area | Evidence |
|---|---|
| Training strategies | Quick remains the default. Optimised uses seeded Optuna RandomSampler or TPESampler, the same eight bounded scikit-learn estimators, and a global maximum of five trials. [Search spaces and selection](ML_ENGINE_DESIGN.md#phase-5-implementation). |
| Statistical protocol | Stratified or ordinary seeded cross-validation over development rows only, fresh preprocessing per fold, consistent metric direction, fold mean and standard deviation, deterministic tie-breaking, and a separate final refit and held-out evaluation. Tests exercise fold isolation, rare classes, undefined metrics and model reload. |
| Resource and retry budgets | One global durable execution slot, one numerical thread, 120 seconds maximum cumulative wall budget, 340 MiB child RSS and 512 MiB worker container. Attempt-fenced trial reservation precedes fitting. Retry preserves completed compatible trials and never replenishes exhausted reservations. Median pruning only compares intermediate fold means within the same algorithm. |
| Explainability | Original-column permutation importance and separately labelled tree-native importance. Bounded interventional LinearExplainer for logistic/ridge and TreeExplainer for binary classification and regression trees/forests, grouped signed feature contributions with additive reconstruction tests. Separate durable explanation jobs enforce ownership, artifact checksum, sample and width bounds, and failure isolation. |
| Durable persistence | Alembic revision `0005_advanced_automl` introduces trial history and scoped explanation jobs. Migration consistency, upgrade/downgrade of the empty Phase 5 extension, prior data preservation, stale-attempt rejection, active trial and explanation cancellation, and simulated explanation publication interruption were verified with PostgreSQL. |
| Product integration | Live strategy, sampler, trial and fold controls, admission feedback, persisted progress, comparison leaderboard, final metrics, hyperparameters and real permutation/SHAP explanations. The authenticated workspace and demo routes retain their separate data paths. |

## Automated and browser verification

- The complete local workflow passed 29 frontend unit tests, 100 backend unit tests, 14 PostgreSQL integration tests and all ten Chrome cases (153 distinct tests). The subsequent backend run passed 105 tests, including the expanded tree/forest SHAP additivity cases. Thirteen PostgreSQL cases passed in that run, and the remaining focused lifecycle test passed after correcting the explanation cancellation response refresh. The final targeted browser run recorded Playwright status `passed` with no failed tests. Across these runs, 158 distinct tests passed.
- The latest targeted browser journey captured nine screenshots of advanced configuration, active optimisation, the trial history, leaderboard, selected hyperparameters, held-out metrics, permutation importance, SHAP waterfall and the responsive mobile interface. The real optimisation job was observed running before API restart. The completed explanation results persisted through page reload.
- Frontend lint, TypeScript, the Next.js build, backend Ruff, Docker Compose validation, dependency consistency and secret hygiene passed. npm audit reported zero findings. The installed Python advisory check initially found advisories for the base-image installer; hash-locked pip 26.3.1 cleared them and the subsequent check found no active advisories among 54 installed packages. The comparator-only LightGBM advisory and its isolated generated-data execution boundary are documented in [security](SECURITY.md#phase-5-controls).
- Protected handoff and UI design files retained their approved SHA-256 values. No new environment variables or paid runtime services were needed.

## Benchmark and deployment evidence

The benchmark methodology, source attribution and resource limits are in [benchmarking](BENCHMARKING_STRATEGY.md#phase-5-comparison-harness). The AMD64 comparator ran offline in a 512 MiB, 1.5 CPU container using one numerical thread. All 24 runs completed and their artifact reloads were verified. The input and outer-split SHA-256 matched between modes on every fixture.

### Held-out comparisons

Each cell contains the final held-out metric followed by end-to-end training seconds. Explanation time is measured separately. F1 is maximised and RMSE minimised.

| Fixture | Metric | Studio Quick | Studio Optimised | FLAML controlled | FLAML native |
|---|---|---:|---:|---:|---:|
| Iris | F1 | 0.9333 / 33.88 | 1.0000 / 18.75 | 0.9333 / 5.43 | 0.8329 / 6.96 |
| Breast Cancer | F1 | 0.9861 / 30.78 | 0.9793 / 15.09 | 0.9861 / 6.50 | 0.9583 / 6.51 |
| Diabetes | RMSE | 53.7775 / 30.95 | 53.8429 / 17.29 | 53.6263 / 6.13 | 58.1702 / 6.14 |
| Synthetic 1,000 | F1 | 0.8431 / 31.04 | 0.8350 / 15.49 | 0.8431 / 6.65 | 0.7527 / 5.99 |
| Synthetic 10,000 | RMSE | 1.1950 / 30.91 | 1.1950 / 18.01 | 1.1945 / 6.06 | 2.1700 / 7.07 |
| Synthetic 25,000 | F1 | 0.8365 / 34.27 | 0.8374 / 24.49 | 0.8374 / 19.35 | 0.5373 / 11.73 |

All 30 Studio trial reservations were accounted for, with 18 completed and 12 actually pruned. Iris selected logistic regression with C=10 (CV F1 0.9667). Diabetes selected ridge with alpha=0.1 (CV RMSE 55.8849). FLAML controlled completed three trials per fixture under a five-trial cap. Native logged five trials per fixture using its own RF/ExtraTrees evaluation. Studio and controlled FLAML used the same configured estimator spaces and deterministic folds. Native FLAML delegated its internal preprocessing and CV to the framework. End-to-end times include the Studio subprocess startup and isolation overhead. These single seeded runs establish observed tradeoffs, with no statistical superiority conclusion.

Quick reproduced all five comparable Phase 4 held-out metrics. The previous Phase 4 executor times were 20.84–26.31 s and this Phase 5 direct benchmark measured 27.09–29.54 s for the corresponding jobs. The comparison has different process and host-load boundaries. Aggregate subprocess startup overhead was 25.10–28.07 s on Phase 5 versus 19.48–25.01 s on Phase 4. Actual estimator fit durations remained small (up to 1.18 s), which identifies the measured startup overhead as the principal elapsed-time difference. Repeated warm held-out prediction calls took 3.67–29.55 ms for Quick and 3.74–22.64 ms for Optimised. Combined measured Python parent and training-stage CPU times ranged from 5.20–10.30 s for Quick and 5.59–14.39 s for Optimised. FLAML controlled process CPU ranged from 4.62–18.07 s, and native from 5.12–10.56 s.

The highest measured Studio process RSS was 250.9 MiB. The FLAML comparator reached 262.5 MiB. The cumulative benchmark container peak was 479.6 MiB, with a maximum observed scratch footprint of 3.99 MiB. Studio fitted artifacts ranged from 1,921 to 4,963 bytes. The twelve Studio permutation and SHAP jobs all completed, with 4.79–9.62 s subprocess wall time and peak RSS up to 237.2 MiB.

### Authenticated optimisation, explanations and restart

`scripts/benchmark-durable.ps1 -Advanced` passed using a disposable PostgreSQL database and two independent workers. It completed Iris and Diabetes with three reserved trials each, cancelled a competing queued job, rejected concurrent dataset processing with HTTP 429, generated private permutation and SHAP artifacts and verified all completed trial records, model SHA-256 and reloaded held-out metrics and explanations after a full API/worker/database restart. Disposable containers and volumes were removed successfully.

| Measurement | Iris | Diabetes |
|---|---:|---:|
| Submission latency | 194.17 ms | 71.33 ms |
| Client training elapsed | 21.44 s | 12.51 s |
| Held-out F1 / RMSE | 1.0000 | 53.8429 |
| Active health p95 | 33.90 ms | 25.03 ms |
| Active job polling p95 | 240.25 ms | 169.49 ms |
| Explanation job elapsed | 9.19 s | 8.90 s |
| Explanation polling p95 | 219.37 ms | 365.53 ms |
| Explanation subprocess RSS | 205.7 MiB | 214.4 MiB |

The queued cancellation took 86.79 ms. Active training health endpoints had 36 and 27 samples, and explanation polling had 19 and 17 samples. Container memory peaks were API 106.0 MiB, workers 195.4 and 70.0 MiB, and PostgreSQL 109.0 MiB. Cgroup cumulative CPU was API 56.0 s, workers 74.5 and 29.6 s, and PostgreSQL 59.4 s. These cumulative counters include startup and idle work as well as active jobs. The dedicated benchmark has one global execution slot, and the observed worker process RSS is reported independently of cgroup charging.

### Private scalability

| Rows | Optimised outcome | Executor time | Measured child peak RSS | Final RMSE |
|---:|---|---:|---:|---:|
| 50,000 | Completed, two completed trials and one pruned | 11.56 s | 234.36 MiB | 1.1931 |
| 100,000 | Completed, two completed trials and one pruned | 16.51 s | 262.51 MiB | 1.2015 |
| 250,000 | Worker memory limit reached before a result was published | 5.59 s | Threshold enforced, peak unavailable | — |

The scaling path stopped at the observed resource boundary. These private controlled experiments support the existing Lightweight-only public policy. Standard and Large remain disabled.

### Architecture portability

The normal AMD64 runtime and test targets rebuilt successfully from the pinned base and hash-locked requirements. The final ARM64 runtime verification image was built by extending the previously verified Phase 4 ARM64 image, installing the current complete lock and the new installer lock and copying the current application and migrations. The new ARM64 native wheels for SHAP and PyYAML and architecture-independent Optuna dependencies installed successfully. `pip check` passed. The image identified as ARM64, and an emulated process reported `aarch64`, Optuna 5.1.0, SHAP 0.54.1 and scikit-learn 1.10.0.

The full emulated worker comparison for Iris and Diabetes reached the search-stage wall-clock budget and returned explicit `TRAINING_TIMEOUT` failures before completing a trial. The 512 MiB emulated comparison container reached its memory ceiling. The measured AMD64 production-equivalent workflow passed. Native ARM64 durable execution and its resource envelope still require the deferred hosting checkpoint.

The separate single-process check in `backend/tests/verify_advanced_portability.py` passed under ARM64 emulation with three actual Optuna trials per task, a fresh refit, checksum verification, pipeline reload and SHAP additive reconstruction. The binary classification tree returned test F1 1.0000 with probability-scale contributions. Ridge regression returned test RMSE 0.1060 with prediction-scale contributions. The generated 150-row fixtures took 18.11 and 7.24 seconds after imports, with a cumulative process peak of 344,424 KiB. A local acknowledgement thread drove the actual optimisation events in this component test. The full durable worker timeout remains a separate limitation.

### Release boundary

The local implementation covers Quick and Optimised Training, private explanations and the FLAML comparison. The authenticated routes expose experiment admission, job execution and cancellation, trial list and detail, explanation submission and history, and integrity-checked results. [API contracts](API_SPECIFICATION.md#phase-5-authenticated-endpoints).

Only Lightweight is enabled. Multiclass and SGD models support permutation importance, with SHAP limited to the documented estimators. The sampled explanations describe fitted model behaviour, and small single-seed comparisons provide limited evidence about generalisation. The runtime uses pinned CPU dependencies. FLAML and its optional libraries remain in the isolated benchmark image. [Licensing](THIRD_PARTY_LICENSES.md#phase-5-locked-additions).

Phase 4.1 cloud feasibility remains deferred until after Phase 9 and before Phase 10. Hosted CI and native ARM64 remain unverified. Phase 6 requires separate owner approval.
