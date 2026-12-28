# FastAPI and PostgreSQL

FastAPI runs on Python 3.12. Its lifespan owns an async SQLAlchemy engine using Psycopg 3. Request dependencies yield a fresh session and close it when the request ends. The metadata repository only flushes. Callers define commit and rollback through an explicit transaction such as `async with session_factory.begin()`. Database polling and connection acquisition yield control to the event loop. Alembic uses a short-lived synchronous connection in a separate process.

## Start local development

For first-time setup, create credentials outside OneDrive if the file is absent. Use independent random hexadecimal passwords so the values are safe in Compose URLs. Development commands reuse this file.

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'AutoMLStudio'
$dbEnv = Join-Path $dir 'database.env'
if (-not (Test-Path -LiteralPath $dbEnv)) {
    [IO.Directory]::CreateDirectory($dir) | Out-Null
    $lines = @('POSTGRES_DB=automl_studio')
    foreach ($key in 'POSTGRES_PASSWORD','STUDIO_MIGRATION_PASSWORD','STUDIO_RUNTIME_PASSWORD') {
        $lines += "$key=$([Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)))"
    }
    New-Item -ItemType File -Path $dbEnv -Value ($lines -join [char]10) -ErrorAction Stop | Out-Null
}
```

From the repository root, `./scripts/dev.ps1` checks Compose, builds the API image, waits for PostgreSQL, runs the one-shot migration, starts FastAPI, and checks `/health` and `/ready`. `./scripts/dev.ps1 -Action Migrate` runs the migration and prints the current revision. `./scripts/dev.ps1 -Action Status` checks running services. `./scripts/dev.ps1 -Action Stop` stops only these Compose services and keeps the named volume.

For troubleshooting, use targeted logs and migration history:

```powershell
$dbEnv = Join-Path $env:LOCALAPPDATA 'AutoMLStudio/database.env'
docker compose --env-file $dbEnv -p automl-studio -f compose.yaml logs --tail 50 api postgres
docker compose --env-file $dbEnv -p automl-studio -f compose.yaml run --rm migrate python -m alembic history
```

Compose publishes only FastAPI on IPv4 loopback at port 8000. API containers reach PostgreSQL at `postgres`, with files in the Compose-managed named volume. Use `config --quiet` to keep passwords out of output. Remove conflicting `POSTGRES_DB`, `POSTGRES_PASSWORD`, `STUDIO_MIGRATION_PASSWORD`, or `STUDIO_RUNTIME_PASSWORD` from the calling process environment if the script reports them. Compose would give such variables precedence over `--env-file`.

### Isolated local sign-in

Phase 2 local development supports a signed, short-lived test identity from a trusted CLI. This mechanism is restricted to development/test and is rejected by staging/production. To enable it explicitly in the existing external development environment file, add the following only when no `STUDIO_AUTH_MODE` is already present. Preserve the existing database credentials.

```powershell
$dbEnv = Join-Path $env:LOCALAPPDATA 'AutoMLStudio/database.env'
if (-not (Select-String -LiteralPath $dbEnv -Pattern '^STUDIO_AUTH_MODE=' -Quiet)) {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        $secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        [IO.File]::AppendAllText($dbEnv, [Environment]::NewLine + "STUDIO_AUTH_MODE=local-test`nSTUDIO_LOCAL_IDENTITY_SECRET=$secret`n")
        [Array]::Clear($bytes, 0, $bytes.Length)
    } finally { $rng.Dispose(); Remove-Variable secret -ErrorAction SilentlyContinue }
}
./scripts/dev.ps1
```

Generate one-hour `alice` or `bob` tokens from the running local service and copy directly to your clipboard. Paste into the local sign-in interface; do not paste the token into chat or source files.

```powershell
docker compose --env-file $dbEnv -p automl-studio -f compose.yaml exec -T api python -m app.core.local_identity alice | Set-Clipboard
```

For hosted Supabase Auth, configure `AUTH_MODE=supabase` and the trusted `AUTH_ISSUER=https://<project-ref>.supabase.co/auth/v1` on the deployed API, use asymmetric JWT signing keys, and configure the public frontend key and callback as described in the [frontend guide](../frontend/README.md). Configure GitHub or Google OAuth in the Supabase project and register the production redirect origin. Hosted provider configuration and verification still require owner access. No service-role key belongs in frontend configuration.

## Roles and settings

On first start of a fresh volume, PostgreSQL creates the bootstrapping admin and applies the role script. `studio_migrator` owns the `studio` schema and can create the Alembic revision table in `public`. `studio_runtime` has application-table DML and schema usage. It cannot create tables in either schema or modify the Alembic revision table. Run schema upgrades explicitly using the one-shot service. The API startup leaves migrations to that command.

Changing the environment file does not rotate credentials on an initialized volume. Rotate a role through an authorized PostgreSQL session, update the secret source, and restart the affected service to renew pooled connections. Verify application access before retiring the old credential. Keep bootstrap credentials separate from the migration and runtime credentials.

| Backend setting | Default | Purpose |
|---|---:|---|
| `APP_ENV` | `development` | `development`, `test`, `staging`, or `production`. The runtime image defaults to `production`, local Compose overrides it |
| `APP_NAME`, `APP_VERSION`, `API_V1_PREFIX` | `AutoML Studio`, `0.1.0`, `/api/v1` | API identity and route mount |
| `DEBUG`, `LOG_LEVEL` | `false`, automatic | INFO by default. Staging and production reject debug mode and DEBUG logging |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` in development, empty in test | JSON array of exact origins. Staging and production require an explicit array of non-local HTTPS origins or `[]` |
| `DATABASE_URL` | Unset outside Compose | Secret `postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE` URL |
| `DATABASE_POOL_SIZE` | 5 | Base connections per API process |
| `DATABASE_MAX_OVERFLOW` | 2 | Extra connections per process |
| `DATABASE_POOL_TIMEOUT` | 10 s | Normal pool checkout wait |
| `DATABASE_CONNECT_TIMEOUT` | 5 s | Psycopg connection timeout |
| `DATABASE_POOL_RECYCLE` | 1,800 s | Recycle older connections at checkout |
| `DATABASE_STATEMENT_TIMEOUT` | 5,000 ms | PostgreSQL statement timeout |
| `AUTH_MODE`, `AUTH_ISSUER`, `LOCAL_IDENTITY_SECRET` | `disabled`, unset, unset | Identity provider mode, trusted public issuer and secret local-only signing key |
| `STORAGE_DIRECTORY` | `/var/lib/studio/datasets` | Private storage location |
| `UPLOAD_MAX_BYTES`, `PARQUET_MAX_BYTES` | 10,000,000 / 40,000,000 | Raw upload and processed file ceilings |
| `DATASET_MAX_ROWS`, `DATASET_MAX_COLUMNS` | 25,000 / 50 | Public Lightweight intake dimensions |
| `DATASET_MAX_FIELD_CHARS`, `DATASET_MAX_ROW_CHARS` | 8,192 / 65,536 | CSV field and record limits |
| `USER_STORAGE_BYTES`, `USER_DATASET_LIMIT`, `USER_PROJECT_LIMIT` | 150,000,000 / 20 / 30 | Tenant storage and record quotas |
| `UPLOAD_REQUESTS_PER_MINUTE`, `PROFILE_REQUESTS_PER_MINUTE` | 4 / 4 | Per-user intake and profile rate limits |
| `DATASET_PROCESSING_TIMEOUT`, `DATASET_UPLOAD_TIMEOUT` | 45 s each | Bounded processing and intake |
| `PROFILING_MEMORY_MB`, `PROFILING_SCRATCH_MB` | 96 / 64 | Profiling memory and spill limits |
| `PROFILE_CATEGORIES`, `PROFILE_HISTOGRAM_BINS`, `PROFILE_CORRELATION_WIDTH` | 10 each | Profile result bounds |

Process environment overrides the optional backend `.env`, which overrides defaults. Compose supplies development values explicitly. For staging and production, both FastAPI and the Alembic runner require a database URL with credentials, a non-local host, and `sslmode=verify-full`. Use the trusted libpq CA or pass `sslrootcert` to the mounted CA path. Alembic needs database settings for the migration role. API CORS settings do not apply to Alembic. Verify provider connection quotas, Alembic DDL access, and pooler compatibility before production use. See [infrastructure](../docs/INFRASTRUCTURE_DESIGN.md).

## Routes and readiness

`GET /health` is independent of PostgreSQL and returns `{"status":"healthy","service":"automl-studio-api"}`. `GET /ready` requires application startup and a pooled `SELECT 1` within a two-second async budget. One application-owned probe task manages its session and is shared by concurrent checks. The HTTP deadline is independent of driver cancellation and session cleanup, so a stalled connection cannot delay the response while the probe releases its resources. On success it returns `{"status":"ready","checks":{"application":"ready","database":"ready"}}`. Database outages return `503` with `DATABASE_UNAVAILABLE`, a generic message, and a request ID. With no database URL, the code is `DATABASE_NOT_CONFIGURED`. Readiness checks connectivity. Use Alembic `current` to check the schema revision.

`GET /` and `GET /api/v1/system/info` continue to return system metadata. Swagger and OpenAPI are available in development and test. The localhost frontend origin remains allowed in development, and errors preserve the existing `X-Request-ID` header.

Phase 2 adds authenticated identity, project CRUD, dataset streaming upload/list/detail/preview/download/deletion, stored profile generation and target confirmation. The [API specification](../docs/API_SPECIFICATION.md#phase-2-application-endpoints) records methods and response behavior. Migration `0002_workspace_datasets` adds the tenant and dataset tables while preserving the original revision.

Local dataset artifacts are persisted in a private `datasets-data` Docker volume. The API streams original CSV data, validates UTF-8 and limits, and supervises a DuckDB subprocess for Parquet and profiles. Default enabled limits are documented in [resource management](../docs/RESOURCE_MANAGEMENT.md#phase-2-processing-limits). `STORAGE_DIRECTORY` can select another private local directory. Resource settings, including `UPLOAD_MAX_BYTES`, `DATASET_MAX_ROWS`, `DATASET_MAX_COLUMNS`, `USER_STORAGE_BYTES`, `USER_DATASET_LIMIT`, and `DATASET_PROCESSING_TIMEOUT`, can be set via backend environment configuration. SQLite is not used for application persistence. Object storage adapter deployment is deferred to the cloud feasibility gate.

## Verification

The locked stack adds SQLAlchemy `2.1.10`, Psycopg and Psycopg Binary `3.3.10`, Greenlet `3.5.6`, and Alembic `1.20.1`. PostgreSQL is `17.12` and Python is `3.12.16`. Runtime and dev locks verify wheel hashes on installation. Linux ARM64 wheel availability is checked separately from running the application on ARM64.

From the repository root, run the backend unit suite and the isolated PostgreSQL suite:

```powershell
./scripts/verify.ps1 -Suite Backend
./scripts/verify.ps1 -Suite Postgres
```

Verification generates separate temporary test credentials and a local identity signing secret, confirms the database uses tmpfs, and cleans up the test project and its artifact volume when finished. The integration suite checks the database name, host, and identities before touching the schema. It confirms one head at `0004_durable_training`, compares ORM metadata with `alembic check`, and exercises downgrade and reapply exclusively in the test stack. See the [testing strategy](../docs/TESTING_STRATEGY.md).

## Phase 3 local training

Phase 3 introduced a bounded synchronous training path, subsequently replaced by Phase 4 durable submission. Use a profiled dataset with confirmed target/task, review admission and create an immutable experiment. For reproducible standalone engine benchmark fixtures, run `python -m tests.benchmark_training` in the backend test image. See [ML engine design](../docs/ML_ENGINE_DESIGN.md) and [resource limits](../docs/RESOURCE_MANAGEMENT.md).

## Phase 4 durable training

Run `./scripts/dev.ps1` from the repository root. It builds the API and worker image, applies `0004_durable_training` using the separate migration role, and starts PostgreSQL, API and worker. Local training now returns HTTP 202 with a durable job identifier. The worker independently claims and executes the request. Verify or stop the development stack using `./scripts/dev.ps1 -Action Status` or `-Action Stop`. On Windows the script materializes the source-only build context in a temporary directory to avoid synchronized-file reparse errors. Existing named volumes and external credentials are retained.

Run `./scripts/verify.ps1 -Browser` for disposable integration and Chrome verification and `./scripts/benchmark-durable.ps1` for comparable datasets, two workers and a full-stack restart. Append `-Quick` to exercise the Iris and Diabetes pipelines, competing processing requests, and checksum and metric verification after full restart. Local aggregate diagnostics are available via `docker compose --env-file <external-env> exec -T worker python -m app.training.diagnostics`. Worker processes are single-host and share the exact same private storage directory.

### Queue and deployment environment inventory

The existing settings table above covers base API, database and local auth configuration. The following settings extend those values. Process variables are in `backend/.env.example` for direct development. Compose overrides belong in the existing external local database environment or the external copy of `infrastructure/hosted.env.example`. Values are non-secret unless indicated.

| Backend variable | Compose override (where applicable) | Default / role |
|---|---|---|
| `QUEUE_CAPACITY` | `STUDIO_QUEUE_CAPACITY` | 20 nonterminal jobs globally, optional |
| `USER_QUEUE_LIMIT` | `STUDIO_USER_QUEUE_LIMIT` | 3 nonterminal jobs per account, optional |
| `WORKER_ID` | Worker process environment | Generated hostname and unique suffix, optional |
| `WORKER_MAX_ATTEMPTS` | `STUDIO_WORKER_MAX_ATTEMPTS` | 2 total attempts stored at submission, optional |
| `WORKER_POLL_SECONDS` | `STUDIO_WORKER_POLL_SECONDS` | 0.5 s minimum idle poll, optional |
| `WORKER_HEARTBEAT_SECONDS` | `STUDIO_WORKER_HEARTBEAT_SECONDS` | 1 s, optional |
| `WORKER_LEASE_SECONDS` | `STUDIO_WORKER_LEASE_SECONDS` | 10 s, at least three heartbeat intervals, optional |
| `WORKER_RETRY_SECONDS` | `STUDIO_WORKER_RETRY_SECONDS` | 2 s backoff, optional |
| `WORKER_RSS_MB` | `STUDIO_WORKER_RSS_MB` | 340 MiB maximum monitored child RSS, optional |
| `WORKER_SCRATCH_MB` | `STUDIO_WORKER_SCRATCH_MB` | 64 MiB sampled work directory ceiling, optional |
| `STORAGE_DIRECTORY` | Shared volume mount | `/var/lib/studio/datasets`, required consistent mount |
| `STUDIO_BACKEND_BUILD_CONTEXT` | Script-managed | Temporary source context, optional |
| `STUDIO_API_MEMORY`, `STUDIO_WORKER_MEMORY` | Hosted only | 512m each, optional, with verified headroom above child RSS |
| `STUDIO_PLATFORM` | Hosted only | linux/arm64, optional |
| `STUDIO_ARTIFACT_DIRECTORY` | Hosted only | Required persistent private host directory |
| `STUDIO_DATABASE_CA_FILE` | Hosted only | Required trusted public CA file, read-only mount |
| `DATABASE_URL` | Hosted only | Required secret runtime-role verified-TLS DSN |
| `STUDIO_MIGRATION_DATABASE_URL` | Hosted only | Required secret separate migration-role verified-TLS DSN |
| `AUTH_ISSUER`, `CORS_ALLOWED_ORIGINS` | Hosted API | Required public HTTPS issuer and exact frontend origins |
| `STUDIO_API_HOST`, `STUDIO_PROXY_IMAGE` | Hosted optional proxy | localhost and versioned Caddy image by default |
| `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Frontend environment | Public hosted configuration, required for hosted login |
| `NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY` | Frontend environment | 0 default, 1 restricted to local development/test |

The numerical thread count and one active training slot are invariant policy. Each admitted experiment stores its 20–120 second approved cumulative deadline budget. The worker uses two pooled connections regardless of the API pool setting. Database passwords, local signing secret, OAuth provider secrets and migration credentials remain external. See [hosted feasibility and approvals](../docs/DEPLOYMENT.md#phase-41-feasibility-research--22-december-2026).

Local Compose requires `POSTGRES_DB` (defaults to `automl_studio`) and independently generated secret `POSTGRES_PASSWORD`, `STUDIO_MIGRATION_PASSWORD`, and `STUDIO_RUNTIME_PASSWORD`. For the local identity flow use `STUDIO_AUTH_MODE=local-test` and secret `STUDIO_LOCAL_IDENTITY_SECRET`. Hosted auth uses `STUDIO_AUTH_MODE=supabase` and public `STUDIO_AUTH_ISSUER` in local Compose if testing that provider. Tests generate these values independently, supply secret `TEST_DATABASE_URL` and `TEST_MIGRATION_DATABASE_URL`, and use `STUDIO_CAPTURE_SCREENSHOTS=1` for optional real browser screenshots. `BENCH_API_BASE_URL` selects the benchmark's private Compose API origin.

`STUDIO_SMOKE_PROJECT` and `STUDIO_SMOKE_ENV_FILE` are non-secret script-managed identifiers for the disposable browser Compose project and its protected credential-file path. `STUDIO_BROWSER_CHANNEL` is optional and defaults to Chrome locally. The frontend uses `STUDIO_BUILD_TARGET=local` for loopback production-mode previews or `production` for HTTPS-targeted builds. Verification sets `NEXT_TELEMETRY_DISABLED=1`. These settings belong to verification process environments.

## Advanced training and explanation

The API accepts `strategy=optimised` for a bounded Optuna search with `trial_budget` 1–5, `cv_folds` 2–3 and a `sampler` of random or tpe. Quick Training is the default. Use the existing app/worker Compose services and apply Alembic revision `0005_advanced_automl`. The explanation endpoint submits private permutation or supported SHAP work to the same queue. The new `requirements-build.txt` pins the compatible installer version for both Docker targets. No environment variable or external API key is added for Phase 5. See [ML engine design](../docs/ML_ENGINE_DESIGN.md) and [API](../docs/API_SPECIFICATION.md).

## Phase 6 AI Data Scientist

Apply revision `0006_agentic_ai` using `./scripts/dev.ps1 -Action Start` from the repository root. The agent dependency lock is `requirements-agent.txt`. The default provider is deterministic. Local Compose reads `STUDIO_AI_ENABLED`, `STUDIO_AI_PROVIDER`, `STUDIO_AI_MODEL` and `STUDIO_GEMINI_API_KEY` from `%LOCALAPPDATA%\AutoMLStudio\database.env`. The equivalent API environment names omit `STUDIO_`. The model defaults to `gemini-3.1-flash-lite`. Choose `disabled` to disable assistant actions. A missing Gemini key uses deterministic analysis.

Additional API settings are `AI_MAX_INPUT_TOKENS`, `AI_MAX_OUTPUT_TOKENS`, `AI_MAX_LLM_CALLS`, `AI_MAX_TOOL_CALLS`, `AI_MAX_GRAPH_STEPS`, `AI_REQUEST_TIMEOUT_SECONDS`, `AI_MAX_CONCURRENT_REQUESTS`, `AI_DAILY_REQUEST_LIMIT`, `AI_GLOBAL_PROVIDER_LIMIT`, `AI_RETRY_LIMIT`, `AI_APPROVAL_TTL_SECONDS` and `AI_MAX_CONTEXT_MESSAGES`. Transient retry defaults to zero. [Limits](../docs/RESOURCE_MANAGEMENT.md) and [API](../docs/API_SPECIFICATION.md)
