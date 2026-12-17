# AutoML Studio frontend

The Next.js dashboard serves at [localhost:3000/dashboard](http://localhost:3000/dashboard). It checks FastAPI directly from the browser after hydration and shows application health, PostgreSQL readiness, metadata, and the last successful check. Refresh runs a new set of checks.

## Start both services

Set up the local credentials first using the [backend guide](../backend/README.md). From the repository root, use a PowerShell terminal for Compose.

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3000,8000 -ErrorAction SilentlyContinue
$dbEnv = Join-Path $env:LOCALAPPDATA 'AutoMLStudio/database.env'
docker compose --env-file $dbEnv build api
docker compose --env-file $dbEnv up -d --wait postgres
docker compose --env-file $dbEnv run --rm migrate
docker compose --env-file $dbEnv up -d --wait api
curl.exe --noproxy '*' --ipv4 -fsS http://127.0.0.1:8000/health
curl.exe --noproxy '*' --ipv4 -fsS http://127.0.0.1:8000/ready
```

In a second terminal from the repository root:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --port 3000
```

Open [the dashboard](http://localhost:3000/dashboard) using `localhost` for the frontend origin. Use `docker compose --env-file $dbEnv logs -f api` for API logs. Stop your Next.js process with Ctrl+C and stop Compose with `docker compose --env-file $dbEnv stop`. Check the listener before choosing a port and leave unrelated services running.

## API configuration and errors

`NEXT_PUBLIC_API_BASE_URL` defaults to `http://127.0.0.1:8000`. To override it, copy `.env.example` to `.env.local` and set an HTTP(S) origin without a path, credentials, query string, or fragment. This public value is embedded in a production build. Restart Next.js after changing it in development and rebuild for a different production origin. Keep secrets out of `NEXT_PUBLIC_*` settings.

FastAPI allows `http://localhost:3000` in development and exposes `X-Request-ID`. If you choose another frontend origin, add only that exact origin to the backend’s `CORS_ALLOWED_ORIGINS` JSON list. The API stays bound to IPv4 loopback for local work. From the browser, `localhost:3000` and `127.0.0.1:3000` are different origins.

The client uses native Fetch and validates health, readiness and metadata at runtime. Each request has a five-second timeout and is cancelled on unmount. Requests run at mount and on manual refresh. A database-outage `503` shows FastAPI as reachable with degraded readiness. The dashboard displays Database ready only after `/ready` explicitly includes `checks.database`. Project records and authentication remain pending.

## Verification

Run from `frontend/` using Node.js 24 and the checked-in npm lock.

```powershell
npm.cmd run lint
npx.cmd --no-install tsc --noEmit
npm.cmd test
npm.cmd run build
```

`npm.cmd test` compiles the API tests with the existing TypeScript dependency and runs them with Node’s built-in test runner. To check live database recovery, stop only the local PostgreSQL service with `docker compose --env-file $dbEnv stop postgres`, refresh, then run `docker compose --env-file $dbEnv up -d --wait postgres` and refresh again. See [project status](../docs/PROJECT_STATUS.md) for recorded verification.
