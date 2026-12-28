# Database design

PostgreSQL is authoritative. Use Alembic migrations, UUID keys, UTC timestamps, a bounded connection pool and explicit project ownership. The API derives user identity from the verified identity provider issuer and subject. Use composite foreign keys or equivalent transactional constraints to prevent references across projects.

## Phase 0.8 schema

Revision `0001_system_metadata` creates `studio.system_metadata`. It has a nonempty `varchar(128)` primary key, a bounded non-null `varchar(2048)` value and two timezone-aware timestamps with server defaults. The repository updates `updated_at` via SQLAlchemy on writes. The repository flushes within the caller’s explicit transaction. There are no public metadata write routes.

Local bootstrap creates the `studio` schema for `studio_migrator` and grants `studio_runtime` schema usage and application-table DML. Alembic stores revisions in `public.alembic_version`, outside the runtime DML grants. The API uses a bounded async connection pool. Readiness checks connectivity only. See the [backend guide](../backend/README.md) for migration and role details.

## Phase 2 schema

Incremental revision `0002_workspace_datasets` depends on `0001_system_metadata`. The application uses UUID primary keys, UTC-aware timestamps and the existing separate roles.

| Table | Implemented constraints and lifecycle |
|---|---|
| `users` | Unique issuer and subject, minimal internal identity, per-minute upload/profile counters updated under an owner row lock |
| `projects` | Owner FK, bounded metadata, active/deleting state and indexed owner/creation lookup |
| `datasets` | Project FK, unique generated private storage key, unique project/checksum, nonnegative raw/Parquet/reserved byte counts, immutable version-1 payload, inferred schema, processing state, diagnostic, target/task configuration, timing observations |
| `dataset_profiles` | One versioned profile per dataset, bounded JSON statistics and metadata, cascading removal on dataset deletion |

Upload reservations and quota counters commit before file streaming; the checksum and validated metadata are committed after private raw and Parquet artifacts are available. A failed upload cleans the generated directory and retains a diagnostic with zero reservation. Cleanup failures retain deleting metadata and reservation so deletion can be retried. The database and filesystem have separate transaction boundaries. Project deletion marks the project and dataset records deleting, removes their private files, then deletes the rows. Active processing cannot be deleted before its bounded deadline. Incomplete validation or profiling after abrupt interruption is recoverable by explicit retry or deletion after the deadline. Durable queue reconciliation is a later phase.

## Planned entities

| Entity | Key data and constraints |
|---|---|
| dataset version lineage | Each Phase 2 upload is an immutable dataset record; future lineage and version APIs can extend the current project-scoped design |
| experiments, candidate_results | Project, dataset version, immutable config and seed, persisted split manifest, candidate metrics, measured or estimated resources distinguished, terminal result |
| jobs, job_attempts | Project, job type, target, status, readiness, stage, deadlines, lease, heartbeat, attempt token, cancellation, error and retry state |
| execution_slots | Uniquely allocated global training slot, current job and attempt token, lease and reclaim information |
| operation_requests | Unique project, actor, operation and idempotency key, request digest and response reference |
| model_versions, deployments | Trusted artifact checksum and size, runtime manifest, feature schema, immutable model version, active version and deployment state |
| api_keys | Deployment scope, hashed secret, prefix, expiry and revocation |
| prediction_events, monitoring_reports | Bounded metadata, eligible reference and observation windows, counts and outcomes. Raw prediction inputs excluded by default |
| conversations, messages, action_approvals | Project-scoped conversation and immutable proposal, actor, exact action and config/version digest, decision, expiry and consumption |
| audit_events, artifact_cleanup | Actor, operation, outcome, correlation ID, pending cleanup object and retry state |

## Queue transactions

Create the experiment, job and idempotency record in one transaction. If assistant-triggered, consume the approved request in that same transaction. Claim an eligible row and acquire the single training slot in one short transaction using `FOR UPDATE SKIP LOCKED`. Use database time for lease decisions. Fence heartbeat, progress, cancellation acknowledgement and completion with the current attempt token. Keep the slot held until the old process tree is confirmed stopped or a conservative enforced process lifetime has elapsed.

Use private attempt-specific keys. Commit the final model reference, canonical metrics, job result and slot release together after uploaded artifacts pass checks. A lost response replays the stored operation result. A failed publication leaves objects eligible for cleanup. Index project lookups, ready jobs, lease expiry and deployment/time scans. Apply retention and test migration and restore on staging. [Resource management](RESOURCE_MANAGEMENT.md)

## Phase 3 incremental persistence

Migration `0003_training_engine` follows `0002_workspace_datasets`. The new UUID-keyed `experiments`, `jobs`, `candidate_results` and `model_versions` tables retain immutable configuration, dataset checksum/version, feature/target schema, admission, execution logs, candidate validation metrics, split provenance, held-out evaluation and artifact metadata. Unique experiment/job and job/algorithm constraints prevent duplicate executions or candidate rows. A partial unique index on the local execution slot ensures global running-job concurrency of one. Dataset and project deletion requires removal of referencing experiments first to keep artifact cleanup consistent. The durable queue, leases and retry lifecycle remain Phase 4.

## Phase 4 durable queue

Revision `0004_durable_training` extends `jobs` with owner/project, type, immutable effective configuration and SHA-256, raw and Parquet dataset provenance, owner-scoped idempotency key, ready/started/completed timestamps, bounded attempts, worker/attempt/guard identity, heartbeat, lease and cumulative deadline, cancellation and failure fields. `job_attempts` records attempt identity, timestamps, measured stage observations and cleanup state. A new nullable dataset Parquet checksum is set during intake. Legacy datasets are checksummed once before durable submission. Legacy completed records retain their artifact references, while legacy active local requests are migrated to interrupted terminal state.

Queue capacity checks and claim/recovery serialize via a short PostgreSQL transaction advisory lock. FIFO eligible jobs use `FOR UPDATE SKIP LOCKED`. A partial unique index admits only one claimed/running/cancel-requested row. The worker verifies all attempt-sensitive updates under a row lock with worker ID, attempt token, guard identity, status and unexpired lease. Terminal results and their unique model/candidate references commit together.

States are queued → claimed → running → completed/failed/timed_out. Queued and retry_wait can cancel directly. Claimed/running cancellation moves through cancel_requested until computation stops. Retryable failures may move to retry_wait, then a fresh attempt, until the first claim's cumulative deadline or maximum attempts. Existing completed, failed, cancelled, timed_out and interrupted records are terminal. Expired active rows on an unconfirmed host or volume remain quarantined with an explicit failure code.

## Phase 5 incremental migration

Revision `0005_advanced_automl` adds the bounded `jobs.trial_history` JSONB array, a job-type check and a partial unique experiment index for training jobs. Explanation jobs use the existing job and attempt entities. The array is bounded by immutable trial budget, and each reservation/update holds the current attempt fence and row lock. Model config and the selected trial, folds, objective and library versions are persisted with results. Explanation artifacts use the published attempt UUID, checked size and SHA-256 in `jobs.result`, and the immutable model reference in `effective_config`. Existing training rows acquire an empty array. Downgrade is supported before Phase 5 history exists and refuses to discard persisted trial or explanation records.

## Phase 6 migration

Revision `0006_agentic_ai` adds `studio.conversations`, `studio.agent_turns` and `studio.action_approvals`. A turn combines the user and assistant messages with evidence, tool timings, context references, provider counts and request ID. The unique conversation and client ID pair supports replay. Approval records bind scoped identifiers, action and digest to JSONB payload, admission and checkpoint, plus expiry, decision actor and job reference. Project deletion cascades through history. Downgrade refuses to discard existing conversations. [Assistant design](AI_AGENT_DESIGN.md)
