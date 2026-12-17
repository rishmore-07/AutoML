# Database design

PostgreSQL is authoritative. Use Alembic migrations, UUID keys, UTC timestamps, a bounded connection pool and explicit project ownership. The API derives user identity from the verified identity provider issuer and subject. Use composite foreign keys or equivalent transactional constraints to prevent references across projects.

## Phase 0.8 schema

Revision `0001_system_metadata` creates `studio.system_metadata`. It has a nonempty `varchar(128)` primary key, a bounded non-null `varchar(2048)` value and two timezone-aware timestamps with server defaults. The repository updates `updated_at` via SQLAlchemy on writes. The repository flushes within the caller’s explicit transaction. There are no public metadata write routes.

Local bootstrap creates the `studio` schema for `studio_migrator` and grants `studio_runtime` schema usage and application-table DML. Alembic stores revisions in `public.alembic_version`, outside the runtime DML grants. The API uses a bounded async connection pool. Readiness checks connectivity only. See the [backend guide](../backend/README.md) for migration and role details.

## Planned entities

| Entity | Key data and constraints |
|---|---|
| users, projects | Unique issuer/subject, project owner, timestamps |
| datasets, dataset_versions, dataset_profiles | Project scope, immutable raw and Parquet references, checksum, dimensions, schema, intake state and profile version |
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
