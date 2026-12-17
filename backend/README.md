# FastAPI and PostgreSQL

FastAPI runs on Python 3.12. Its lifespan owns an async SQLAlchemy engine using Psycopg 3. Request dependencies yield a fresh session and close it when the request ends. The metadata repository only flushes. Callers define commit and rollback through an explicit transaction such as `async with session_factory.begin()`. Database polling and connection acquisition yield control to the event loop. Alembic uses a short-lived synchronous connection in a separate process.

## Start local development

From the repository root, create the ignored local configuration outside OneDrive if it does not already exist. Use independent random hexadecimal passwords so the values are safe in Compose connection URLs.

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
docker compose --env-file $dbEnv config --quiet
docker compose --env-file $dbEnv build api
docker compose --env-file $dbEnv up -d --wait postgres
docker compose --env-file $dbEnv run --rm migrate
docker compose --env-file $dbEnv up -d --wait api
curl.exe --noproxy '*' --ipv4 -fsS http://127.0.0.1:8000/health
curl.exe --noproxy '*' --ipv4 -fsS http://127.0.0.1:8000/ready
```

Open [Swagger](http://127.0.0.1:8000/docs) or start Next.js using the [frontend guide](../frontend/README.md). Use `docker compose --env-file $dbEnv logs api` for logs. `docker compose --env-file $dbEnv stop` stops the services and keeps the named volume. To inspect migration state, run:

```powershell
docker compose --env-file $dbEnv run --rm migrate python -m alembic current
docker compose --env-file $dbEnv run --rm migrate python -m alembic history
```

Use `config --quiet` because full Compose output resolves passwords. The PostgreSQL service has no published port. API containers connect to the service hostname `postgres`. FastAPI is published on IPv4 loopback. PostgreSQL files live in the Compose-managed named volume.

## Roles and settings

On first start of a fresh volume, PostgreSQL creates the bootstrapping admin and applies the role script. `studio_migrator` owns the `studio` schema and can create the Alembic revision table in `public`. `studio_runtime` has application-table DML and schema usage. It cannot create tables in either schema or modify the Alembic revision table. Run schema upgrades explicitly using the one-shot service. The API startup leaves migrations to that command.

Changing the environment file does not rotate credentials on an initialized volume. Rotate a role through an authorized PostgreSQL session, update the secret source, and restart the affected service to renew pooled connections. Verify application access before retiring the old credential. Keep bootstrap credentials separate from the migration and runtime credentials.

| Backend setting | Default | Purpose |
|---|---:|---|
| `DATABASE_URL` | Unset outside Compose | Secret `postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE` URL |
| `DATABASE_POOL_SIZE` | 5 | Base connections per API process |
| `DATABASE_MAX_OVERFLOW` | 2 | Extra connections per process |
| `DATABASE_POOL_TIMEOUT` | 10 s | Normal pool checkout wait |
| `DATABASE_CONNECT_TIMEOUT` | 5 s | Psycopg connection timeout |
| `DATABASE_POOL_RECYCLE` | 1,800 s | Recycle older connections at checkout |
| `DATABASE_STATEMENT_TIMEOUT` | 5,000 ms | PostgreSQL statement timeout |

The pool uses pre-ping and redacts SQL parameters. Settings mask the URL. For a future Supabase connection, provision application and migration roles separately, use the provider’s approved endpoint and certificate chain, and set `sslmode=verify-full` with a trusted CA. Verify connection quotas, Alembic DDL access, and compatibility of startup options with any pooler. The local Compose connection uses the private Docker network and the local cluster. See [infrastructure](../docs/INFRASTRUCTURE_DESIGN.md).

## Routes and readiness

`GET /health` is independent of PostgreSQL and returns `{"status":"healthy","service":"automl-studio-api"}`. `GET /ready` requires application startup and a pooled `SELECT 1` within a two-second async budget. On success it returns `{"status":"ready","checks":{"application":"ready","database":"ready"}}`. Database outages return `503` with `DATABASE_UNAVAILABLE`, a generic message, and a request ID. With no database URL, the code is `DATABASE_NOT_CONFIGURED`. Readiness checks connectivity. Use Alembic `current` to check the schema revision.

`GET /` and `GET /api/v1/system/info` continue to return system metadata. Swagger and OpenAPI are available in development and test. The localhost frontend origin remains allowed in development, and errors preserve the existing `X-Request-ID` header.

## Verification

The locked stack adds SQLAlchemy `2.1.10`, Psycopg and Psycopg Binary `3.3.10`, Greenlet `3.5.6`, and Alembic `1.20.1`. PostgreSQL is `17.12` and Python is `3.12.16`. Runtime and dev locks verify wheel hashes on installation. Linux ARM64 wheel availability is checked separately from running the application on ARM64.

Run the unit suite without a database:

```powershell
docker build --target test -t automl-studio-backend:phase08-test ./backend
docker run --rm --entrypoint ruff automl-studio-backend:phase08-test check --no-cache app tests alembic
docker run --rm --entrypoint ruff automl-studio-backend:phase08-test format --check --no-cache app tests alembic
docker run --rm automl-studio-backend:phase08-test
```

For destructive migration tests, use the temporary Compose overlay and generate fresh credentials. The integration suite validates the distinct test database name, service host and migration/runtime identities before modifying the schema. The test database uses tmpfs and is removed with its container.

```powershell
$nonce = [Guid]::NewGuid().ToString('N').Substring(0, 10)
$testEnv = Join-Path $env:TEMP "automl-studio-$nonce.env"
$lines = @("POSTGRES_DB=automl_studio_test_$nonce")
foreach ($key in 'POSTGRES_PASSWORD','STUDIO_MIGRATION_PASSWORD','STUDIO_RUNTIME_PASSWORD') {
    $lines += "$key=$([Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)))"
}
New-Item -ItemType File -Path $testEnv -Value ($lines -join [char]10) -ErrorAction Stop | Out-Null
$arguments = @('--env-file', $testEnv, '-p', "automl-studio-test-$nonce", '-f', 'compose.yaml', '-f', 'compose.test.yaml')
try {
    docker compose @arguments config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Test Compose configuration failed.' }
    docker compose @arguments run --rm --build tests
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL integration tests failed.' }
}
finally {
    docker compose @arguments down
    Remove-Item -LiteralPath $testEnv
}
```

Run downgrade and reapply only in the isolated test stack. The initial revision `0001_system_metadata` manages `studio.system_metadata`. The [project status](../docs/PROJECT_STATUS.md) records restart, resource and migration observations.
