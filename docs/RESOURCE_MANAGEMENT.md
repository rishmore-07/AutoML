# Resource management

## Provisional benchmark profiles

Limits are configurable by environment and are ceilings for the benchmark, subject to stricter admission decisions. MB means decimal megabytes. Features exclude the target. Intake separately caps total CSV fields, including the target and any metadata columns.

| Profile | CSV | Rows | Features | Candidates | Training wall time | Optuna trials |
|---|---:|---:|---:|---:|---:|---:|
| Lightweight | 10 MB | 25,000 | 50 | 3 | 120 seconds | Up to 5 |
| Standard | 100 MB | 100,000 | 100 | 5 | 300 seconds | Up to 20 |
| Large | 500 MB | 1,000,000 | 200 | 8 | 900 seconds | Up to 50 |

Initially allow one training job globally. Enable public Lightweight only within measured limits. Keep Standard and Large private until benchmarked and approved. Train execution uses a wall-clock envelope from first attempt start, with retry and cleanup policy explicit. Keep queue wait separately visible. Reserve budget for refit, evaluation and result publication. A run can use fewer trials or candidates than the ceiling.

## Phase 2 processing limits

The API has one supervised CSV validation/Parquet, preview or profiling slot per API process. It rejects busy requests with `429`; it never presents an in-memory queue as durable work. Defaults are a 45 s upload deadline and 45 s processing deadline, 10 MB raw, 40 MB Parquet, 25,000 rows, 50 total fields, 8,192 characters per field, 65,536 per record, 25 preview rows, ten categories, ten histogram bins and ten correlation fields. Configuration permits stricter limits. DuckDB uses one thread, a 96 MB internal memory limit, and a 64 MB spill limit; the Compose API has a 512 MiB container limit and 1.5 CPU cap. The DuckDB limit alone is not an OS RSS guarantee. The child is killed and reaped on deadline or cancellation.

Per-user defaults reserve up to raw plus Parquet ceilings under a database owner lock, with 150 MB storage, 20 dataset records, 30 projects and four upload and four profile requests per minute. Staged reservations count toward quota. Estimates report inferred feature width and dense/sparse matrix assumptions, missingness and cardinality warnings; fitting, intermediate copies, split manifests and the model itself are additional costs. Standard and Large remain future benchmark envelopes.

## Admission and isolation

Evaluate CPU quota and contention, available RAM and scratch, dimensions and types, category cardinality, encoded width, sparse/dense representation, peak intermediate copies, estimator complexity, expected artifact size and remaining budget. Account for API/inference headroom, parallel children, preprocessing, and serialization. Recheck dynamic capacity at claim time. Refuse infeasible candidates with an explanation or ask the user to approve a smaller sample or budget configuration.

Set container CPU and memory limits for API and worker, and a bounded scratch mount with cleanup. Set numerical library and estimator thread caps before importing training libraries. The supervisor applies a hard monotonic timeout and terminates the process group, escalating and reaping as needed. Linux container limits remain the outer boundary. Bound inference batch size, concurrency, deadline and cache memory independently. Track cgroup/container memory and process-tree RAM separately. Reserve space for logs, temporary Parquet, spill and retries.

## Durable execution

1. Atomically create the experiment and job with its idempotency key and approval consumption where required.
2. Claim using a short PostgreSQL transaction with `FOR UPDATE SKIP LOCKED` and the database-enforced training slot. Store the lease, heartbeat deadline and unique attempt token.
3. Heartbeat while supervising the child. On cancel, timeout, lease loss, or a shutdown signal, stop and reap the process tree. If death is uncertain, hold the slot until the enforced maximum lifetime has elapsed.
4. Stage private artifacts under the attempt token and verify checksums. Publish the canonical result and model reference in a single fenced transaction. Record the winning result, terminal status and slot release together. Retry cleanup for abandoned objects.
5. On restart, reconcile expired jobs and cancelled or pending publication. Retry only transient failures with bounded attempts and backoff within the remaining budget. The implemented states are `queued`, `claimed`, `running`, `cancel_requested`, `retry_wait`, `completed`, `failed`, `cancelled`, and `timed_out`, plus `interrupted` for historical Phase 3 executions.

Measure resource changes against [benchmarking](BENCHMARKING_STRATEGY.md). See [database constraints](DATABASE_DESIGN.md) and [worker feasibility](DEPLOYMENT.md).

## Phase 3 local training controls

The Lightweight profile is the only enabled training profile: 10 MB raw CSV, 25,000 rows, 50 fields, 40 MB validated Parquet, at most three candidate algorithms, an automatic baseline and a user-configured 20–120 second total execution budget. Standard and Large return a rejection. Admission uses exploratory counts, bounded encoding width, 8-byte dense and 12-byte sparse nonzero assumptions, raw/processed expansion, temporary copies and an additional forest allowance. A provisional 210 MiB import/runtime allowance reflects measured worker memory. Admissions may recommend narrowing the feature set or matrix width and never modify configurations implicitly.

The API container retains the 512 MiB and 1.5 CPU limits. A database partial unique index restricts running training jobs to one globally and the local process shares the dataset-processing semaphore. The worker runs with one numerical thread, an 80 MB DuckDB memory limit, 32 MB DuckDB spill limit, 20 MB per-file boundary and 340 MiB monitored RSS limit. The executor checks Linux process RSS and working-directory sizes roughly every 50 ms and also checks reported peak RSS; the container memory cap supplies the enclosing hard memory boundary. The deadline includes child startup, loading, splitting, validation and final refit. At least 30% of the budget (minimum eight seconds) is reserved for final evaluation and serialization, including two seconds for API-side artifact publication. The API applies the remaining overall deadline to publication. Candidate timeouts terminate the process group and return structured status. An expired execution becomes interrupted on a subsequent authorized experiment operation. Twenty stored experiments per account and 20 MB per pipeline bound model storage independently of the existing dataset quota.

## Phase 4 execution policy

Compose separates the 512 MiB, 1-CPU API from the 512 MiB, 1.5-CPU worker. The same volume directory inode is locked by training and dataset processing across processes. A child inherits the lock descriptor, so the kernel retains the lock until its last holder terminates. The Linux bootstrap installs a parent-death signal before numerical imports. Normal shutdown sends SIGTERM followed by SIGKILL if necessary and reaps the child. Workers only reclaim expired leases while holding the same volume/kernel guard. Another guard identity quarantines the slot. This is single-host protection, with PostgreSQL uniqueness additionally enforcing a single active training record.

Default queue capacity is 20 nonterminal jobs globally and three per account, including running work. Default lease is ten seconds with one-second heartbeats and bounded idle polling from 0.5 to five seconds. New jobs have at most two attempts. The wall-clock deadline begins at first claim and includes attempt time, retry backoff and final publication. Temporary storage or DB failure and interruption may retry when sufficient original budget remains. Cancellation, integrity failures, invalid data and timeout are terminal. Stored attempt observations record measured completed stages. An interrupted stage may lack a final measurement. The worker uses one numerical thread and the Phase 3 RSS threshold, with 64 MiB sampled work-directory ceiling, 32 MB DuckDB spill and bounded child output. Standard/Large remain unavailable in public admission.

Split preparation has a 20-second stage ceiling bounded by the candidate deadline. A real Chrome run on the busy local host exhausted the inherited 12-second preparation ceiling during independent worker/API startup, with time still available in the 90-second overall execution budget. The increased stage allowance accommodates import and split startup while preserving the original total deadline, finalization reserve of the greater of eight seconds or 30% of the remaining budget, and the numerical-thread, memory and scratch limits. Smaller overall budgets continue to shorten the preparation deadline.

## Phase 5 resource controls

Optimisation charges every reserved trial, including interrupted and failed attempts, against the same global limit of five. Up to three folds, one numeric thread, 120 seconds cumulative, a 340 MiB subprocess RSS limit, a 512 MiB worker container and 64 MiB scratch remain the Lightweight bounds. Admission adds a conservative 24 MiB for optimisation overhead and recommends at least 40 seconds. Explanation requests have a separate 20–120 second deadline, ten to 64 explained rows, ten to 32 background rows, a 100,000 transformed-cell cap and a one-megabyte private result cap. Five requests per experiment bound storage and repeated computation. Standard and Large stay disabled.

## Phase 6 limits

The API defaults to two concurrent assistant runs per process and 15 seconds for routing and retrieval. The daily allowance is 30 turns per user and 100 provider calls across the database. A short advisory lock reserves provider quota before any external I/O. Usage counts follow stored turns. Deleting a project removes its usage history. Keep provider-side quota controls enabled. Conversations allow up to 100 turns each and 20 conversations per account. The default context uses six recent turns. A turn allows six tool calls, eight graph steps, one LLM call, 2,048 input tokens and 128 output tokens. The input check uses a conservative serialized byte limit. A proposal expires after 900 seconds. Manual training uses the existing worker resource envelope. [Configuration](../backend/README.md)
