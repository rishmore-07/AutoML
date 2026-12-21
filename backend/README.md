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

Verification generates separate temporary test credentials and a local identity signing secret, confirms the database uses tmpfs, and cleans up the test project and its artifact volume when finished. The integration suite checks the database name, host, and identities before touching the schema. It confirms one head at `0003_training_engine`, compares ORM metadata with `alembic check`, and exercises downgrade and reapply exclusively in the test stack. See the [testing strategy](../docs/TESTING_STRATEGY.md).

## Phase 3 local training

The authenticated experiments API implements a bounded synchronous training path. Use a profiled dataset with confirmed target/task; review admission, create an immutable experiment and start it once. Poll the experiment detail or job endpoint during execution. The backend supervises sequential sklearn subprocesses with a shared wall-clock deadline, a single running slot and private verified model publication. Apply Alembic head using the migration role before running the updated API. For reproducible benchmark fixtures, run `python -m tests.benchmark_training` in the backend test image. See [ML engine design](../docs/ML_ENGINE_DESIGN.md) and [resource limits](../docs/RESOURCE_MANAGEMENT.md).
