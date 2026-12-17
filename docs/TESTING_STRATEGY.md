# Testing strategy

| Layer | Acceptance focus |
|---|---|
| Pytest unit and ML | CSV boundaries, deterministic splits, training-only fitting, grouped and imbalanced data, regression, unseen categories, metric edge cases and artifact parity |
| PostgreSQL and storage integration | Atomic creation, transaction races, global slot, heartbeat loss, stale-token fencing, cancellation, bounded retries, duplicate requests and cleanup |
| Worker and inference | Process-tree kill, deadline enforcement, restart and restart during artifact publication, cache limits, valid predictions after reload |
| Tenant and abuse | Cross-project denial, invalid tokens, quota breaches, revoked keys, forgery, stale approval and prompt injection |
| Playwright | Authenticated upload, job status across refresh, leaderboard, explanation, approval, prediction and drift. Cover keyboard access and error states |
| CI and deployment | Build and smoke-test both Linux architectures, exercise migrations and restore, and measure API latency and memory under worker load |

Use synthetic fixtures or public datasets with documented provenance. Benchmark competitors in isolated environments under shared split and resource rules. Collect command outputs, exit codes, runtime digests and faults. Public smoke tests use bounded fixtures. See [benchmark protocol](BENCHMARKING_STRATEGY.md) and [Oracle checkpoint](DEPLOYMENT.md).
