# Resource management

## Provisional benchmark profiles

Limits are configurable by environment and are ceilings for the benchmark, subject to stricter admission decisions. MB means decimal megabytes. Features exclude the target. Intake separately caps total CSV fields, including the target and any metadata columns.

| Profile | CSV | Rows | Features | Candidates | Training wall time | Optuna trials |
|---|---:|---:|---:|---:|---:|---:|
| Lightweight | 10 MB | 25,000 | 50 | 3 | 120 seconds | Up to 5 |
| Standard | 100 MB | 100,000 | 100 | 5 | 300 seconds | Up to 20 |
| Large | 500 MB | 1,000,000 | 200 | 8 | 900 seconds | Up to 50 |

Initially allow one training job globally. Enable public Lightweight only within measured limits. Keep Standard and Large private until benchmarked and approved. Train execution uses a wall-clock envelope from first attempt start, with retry and cleanup policy explicit. Keep queue wait separately visible. Reserve budget for refit, evaluation and result publication. A run can use fewer trials or candidates than the ceiling.

## Admission and isolation

Evaluate CPU quota and contention, available RAM and scratch, dimensions and types, category cardinality, encoded width, sparse/dense representation, peak intermediate copies, estimator complexity, expected artifact size and remaining budget. Account for API/inference headroom, parallel children, preprocessing, and serialization. Recheck dynamic capacity at claim time. Refuse infeasible candidates with an explanation or ask the user to approve a smaller sample or budget configuration.

Set container CPU and memory limits for API and worker, and a bounded scratch mount with cleanup. Set numerical library and estimator thread caps before importing training libraries. The supervisor applies a hard monotonic timeout and terminates the process group, escalating and reaping as needed. Linux container limits remain the outer boundary. Bound inference batch size, concurrency, deadline and cache memory independently. Track cgroup/container memory and process-tree RAM separately. Reserve space for logs, temporary Parquet, spill and retries.

## Durable execution

1. Atomically create the experiment and job with its idempotency key and approval consumption where required.
2. Claim using a short PostgreSQL transaction with `FOR UPDATE SKIP LOCKED` and the database-enforced training slot. Store the lease, heartbeat deadline and unique attempt token.
3. Heartbeat while supervising the child. On cancel, timeout, lease loss, or a shutdown signal, stop and reap the process tree. If death is uncertain, hold the slot until the enforced maximum lifetime has elapsed.
4. Stage private artifacts under the attempt token and verify checksums. Publish the canonical result and model reference in a single fenced transaction. Record the winning result, terminal status and slot release together. Retry cleanup for abandoned objects.
5. On restart, reconcile expired jobs and cancelled or pending publication. Retry only transient failures with bounded attempts and backoff within the remaining budget. Use `queued`, `running`, `succeeded`, `failed`, `cancelled`, and `timed_out`. Expose cancellation requested as an intermediate flag while the process is being stopped.

Measure resource changes against [benchmarking](BENCHMARKING_STRATEGY.md). See [database constraints](DATABASE_DESIGN.md) and [worker feasibility](DEPLOYMENT.md).
