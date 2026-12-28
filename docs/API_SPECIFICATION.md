# API specification v1.1

Application API prefix is `/api/v1`. Use `/health` for liveness and `/ready` for dependency readiness outside that prefix. Supabase handles auth callbacks and identity flows. Validate JWTs and ownership in FastAPI. FastAPI generates OpenAPI from Pydantic contracts.

## Implemented in Phase 0.6

| Method and path | Contract |
|---|---|
| GET `/` | Application name, API version and documentation URL when enabled |
| GET `/health` | `200` liveness with no external dependencies |
| GET `/ready` | `200` with `checks.application` and `checks.database` both `ready` after startup and a successful bounded PostgreSQL query. `503` while not ready |
| GET `/api/v1/system/info` | Application name, release version, API version, environment and enabled capabilities |
| GET `/docs`, `/openapi.json` | API documentation and schema in development and test |

Responses carry `X-Request-ID`. JSON errors put the matching ID in `error.request_id`, with `code` and `message`. Validation errors may include `error.details` with the validation source and type. The server preserves HTTP exception headers and returns a generic `500` for unexpected errors. See the [backend guide](../backend/README.md) for examples and local configuration.

Readiness can return `DATABASE_NOT_CONFIGURED` or `DATABASE_UNAVAILABLE` after API startup. PostgreSQL availability does not affect `/health`. Verify migration compatibility separately with `alembic current`.

## Phase 2 application endpoints

`GET /api/v1/auth/config` reports the configured identity mode. All workspace endpoints below require a verified Bearer access token. Users are resolved from issuer and subject; owner identifiers are never accepted from the client. Missing and foreign resources use the same `404` response. `P` is `/api/v1/projects/{project_id}` and `D` is `P/datasets/{dataset_id}`.

| Method and path | Implemented behaviour |
|---|---|
| GET `/api/v1/me`, `/api/v1/me/limits` | Internal identity and configured intake/quota ceilings |
| POST, GET `/api/v1/projects` | Create (`201`), list with bounded offset/limit, escaped name search and sorting |
| GET, PATCH, DELETE `P` | Retrieve, edit or remove the project and its private dataset artifacts; retry pending cleanup |
| GET `P/datasets` | Bounded dataset metadata listing |
| POST `P/datasets/upload?filename=…` | Raw CSV request body streamed with a server-side byte limit; `201` after validation and Parquet conversion. This avoids multipart spooling before authorization. |
| GET, DELETE `D` | Metadata or staged cleanup and removal |
| GET `D/preview?offset=…&limit=…` | Up to 25 stored rows, long displayed cells truncated to 512 characters |
| GET `D/download` | Private original CSV as an authenticated attachment. Original values are preserved; there is no spreadsheet export feature. |
| GET, POST `D/profile` | Fetch stored profile or perform supervised processing and store one profile version; repeated successful POST returns the same profile |
| GET `D/target?column=…`, PATCH `D/target` | Inspect target recommendation or explicitly confirm column and task |

Upload and profiling are bounded synchronous HTTP operations backed by a supervised child process, with `validating`, `ready_for_profiling`, `profiling`, `ready`, `failed` and `deleting` states persisted. Failed intake retains a diagnostic and removes private files, with retryable deletion if cleanup fails. Duplicate project checksums return `409`; oversize requests return `413`; quota/concurrency/rate violations return `429`; invalid content returns `422`. Responses retain the request ID and use `Cache-Control: no-store`.

## Planned application endpoints

In the table, `P` means `/api/v1/projects/{project_id}`. JSON is the default. The current bounded raw-CSV upload is documented above. A future provider-supported resumable upload reserves an authorised private object and verifies the completed object server-side.

| Method and path | Contract |
|---|---|
| GET, POST `P/experiments` | List or submit confirmed config with dataset version, target, task, metric, seed and resource profile. Submit returns `202` with experiment and job IDs |
| GET `P/jobs/{id}`, POST `P/jobs/{id}/cancel` | Authorised status, stage and terminal error, or asynchronous cancellation |
| GET `P/experiments/{id}`, `P/experiments/{id}/models` | Run metadata, scored leaderboard and final evaluation |
| GET, POST `P/experiments/{id}/explanations` | List stored explanations or request bounded work |
| GET `P/models`, `P/models/{id}` | Registry and immutable model version metadata |
| GET, POST `P/deployments`, GET `P/deployments/{id}` | List, request or view a deployment. Activation consumes approval for the exact version |
| POST `/api/v1/deployments/{id}/predict` | Deployment-scoped key, bounded records, predictions and model version |
| GET `P/deployments/{id}/monitoring`, `P/deployments/{id}/drift` | Bounded window, counts and report data |
| GET, POST `P/conversations`, `P/conversations/{id}/messages` | Authorised assistant history and message submission |
| GET `P/approvals`, POST `P/approvals/{id}/decision` | Authorised list and explicit approve or reject. Server derives actor and consumes approved operations once |

Use idempotency keys for asynchronous creation and approval decisions. A reused key with a different digest returns `409`. Use `401` for absent/invalid authentication, `403` or `404` for denied resources as appropriate, `413` for oversize, `422` for semantic validation, `429` for quota, and `503` for temporary unavailability. Return `{"error":{"code":"DATASET_TOO_LARGE","message":"…","request_id":"…"}}`. Bound batch size and pagination. Export actual stage and state rather than invented percentages. [Database](DATABASE_DESIGN.md), [UI routes](UI_UX_DESIGN.md)

## Phase 3 local training endpoints

All paths below are under `/api/v1/projects/{project_id}`, require a verified identity and enforce project ownership.

| Method and relative path | Operation |
|---|---|
| POST `/experiments/admission` | Review typed immutable draft and provisional resource decision |
| POST, GET `/experiments` | Create admitted draft or retrieve persisted history |
| GET `/experiments/{experiment_id}` | Configuration, admission, execution status, candidate leaderboard, selected model and final evaluation |
| POST `/experiments/{experiment_id}/start` | Execute once within bounded synchronous request; completed repeat returns same job |
| GET `/jobs/{job_id}` | Persisted status, measured progress messages and results |
| GET `/experiments/{experiment_id}/models` | Selected version metadata without filesystem paths or deserialization |
| DELETE `/experiments/{experiment_id}` | Remove terminal experiment and its private files; retry cleanup on storage failure |

Start clients should allow 135 seconds for a maximum 120-second training budget and publication overhead. Poll the detail or job endpoint while the start request is pending. Admission/configuration failures use the existing structured error envelope and request IDs; modification or rejection recommendations are recorded in admission responses. The local path uses one bounded execution and never advertises a durable queued job.

## Phase 4 asynchronous training

The Phase 4 start route supersedes the Phase 3 synchronous behaviour. `POST /api/v1/projects/{project_id}/experiments/{experiment_id}/start` validates the stored configuration, dataset version and admission, then commits a queued job and returns HTTP 202 with its identifier and persisted state. The optional `Idempotency-Key` header is scoped to the owner and experiment configuration. Conflicting use, including a different explicit key for an already-keyed execution, returns 409. Repeating start with the same key or without an explicit key returns the existing execution, including after completion. A migrated Phase 3 job can bind its first explicit key on replay. Queue capacity exhaustion returns 429.

| Method and project-relative path | Operation |
|---|---|
| GET `/jobs` | Bounded owner-scoped job history |
| GET `/jobs/{job_id}` | State, stage, logs, candidate snapshots, attempt count, heartbeat, ready/deadline timestamps, failure and elapsed execution |
| POST `/jobs/{job_id}/cancel` | Cancel queued/retry work or request cancellation of active computation and return the updated experiment |
| GET `/experiments/{experiment_id}` | Persisted job snapshot, candidate leaderboard and published model |
| GET `/experiments/{experiment_id}/models` | Owner-scoped immutable model metadata |

Clients poll authenticated endpoints about every 1.5–2 seconds, slowing after transient errors. Terminal jobs stop polling. A queued job remains available when the browser closes. Local test identity may need reauthentication. Active experiments cannot be deleted or have their underlying target changed until execution terminates. Repeating cancellation after terminal completion leaves the committed result intact.

## Phase 5 authenticated endpoints

Existing experiment admission/creation accepts `strategy` (`quick` or `optimised`), `sampler` (`random` or `tpe`), `trial_budget` (1–5) and `cv_folds` (2–3). Defaults preserve legacy Quick Training. Existing start, job-read and cancellation apply the same durable queue. `GET /projects/{project_id}/experiments/{experiment_id}/trials` returns at most five observations and the budget. Append `/{number}` for one trial. `GET` and `POST /projects/{project_id}/experiments/{experiment_id}/explanations` list and submit bounded explanation jobs, with model UUID, method, sample/background sizes, seed and budget. POST returns 202, identical completed or active configurations are reused, and supported method/dimension/queue checks apply. `GET .../explanations/{job_id}/result` reads a completed artifact after checksum and size validation. The generic job endpoint and cancel endpoint support both job types. Ownership checks cover experiment, model, job and artifact metadata; no arbitrary paths or model uploads are accepted.

## Phase 6 assistant

All routes require authenticated project ownership. Prefix `/api/v1/projects/{project_id}/assistant`. The conversation prefix below is `/conversations/{conversation_id}`.

| Method and suffix | Operation |
|---|---|
| GET /status | Provider availability, ready datasets and experiment selectors |
| GET, POST /conversations | List or create a titled conversation |
| GET /conversations/{conversation_id} | Read conversation metadata |
| GET, POST /messages under conversation | Paginated turns or submit text with optional client, dataset and experiment UUIDs |
| GET /runs/{turn_id} under conversation | Turn status, evidence, tool timings and approvals |
| GET /approvals under conversation | Pending decisions |
| GET /approvals/{id} under conversation | Proposal or stored outcome |
| PATCH /approvals/{id} under conversation | Replace training configuration using the current digest |
| POST /approvals/{id}/approve or /reject under conversation | Submit the exact approval digest |

Message text is limited to 1,600 characters. History defaults to 20 items with a maximum of 25. Use `offset` for older pages. Repeat a submission with the same client ID and body to retrieve the same turn. Use the approval response's job ID with the existing job endpoint. Foreign references return 404, expired or superseded decisions return 409 and admission failures return 422 or 429.
