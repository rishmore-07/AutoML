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

## Planned application endpoints

In the table, `P` means `/api/v1/projects/{project_id}`. JSON is the default. Uploads use a bounded multipart stream initially. A later provider-supported resumable upload reserves an authorised private object and verifies the completed object server-side.

| Method and path | Contract |
|---|---|
| GET, POST `/api/v1/projects` | List or create project |
| GET `P` | Project detail |
| GET, POST `P/datasets` | List or submit CSV for validation and profiling. Submit returns `202` and identifiers |
| GET `P/datasets/{id}`, `P/datasets/{id}/profile`, `P/datasets/{id}/columns` | Metadata, authenticated profile or columns |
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
