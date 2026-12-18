# AutoML Studio frontend

The Next.js workspace serves `/` (landing page) and workspace routes `/dashboard`, `/projects`, and `/settings` under a shared collapsible shell. On `/dashboard`, it checks FastAPI directly from the browser via a single shared status context and shows application health, PostgreSQL readiness, metadata, and the last successful check. Refresh runs a new set of checks.

## Start both services

Set up the local credentials first using the [backend guide](../backend/README.md). From the repository root, use a PowerShell terminal for Compose.

```powershell
./scripts/dev.ps1
```

In a second terminal from the repository root:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --port 3000
```

Open [the dashboard](http://localhost:3000/dashboard) using `localhost` for the frontend origin. Stop your Next.js process with Ctrl+C and stop Compose with `./scripts/dev.ps1 -Action Stop` from the root. If a running Next.js process holds the SWC binary on Windows, stop the server you started before running `npm.cmd ci`, or verify from a clean local copy.

## API configuration and errors

`NEXT_PUBLIC_API_BASE_URL` defaults to `http://127.0.0.1:8000` in `next dev`. To override it locally, copy `.env.example` to `.env.local` and set an HTTP(S) origin without a path, credentials, query string, or fragment. A process environment value takes precedence over dotenv files. Production builds require an explicit non-local HTTPS origin and embed it in the browser bundle. Rebuild when that origin changes. Set `STUDIO_BUILD_TARGET=local` only for a local production-mode preview, which can use the loopback default. Keep secrets out of all `NEXT_PUBLIC_*` settings.

FastAPI allows `http://localhost:3000` in development and exposes `X-Request-ID`. If you choose another frontend origin, add only that exact origin to the backend’s `CORS_ALLOWED_ORIGINS` JSON list. The API stays bound to IPv4 loopback for local work. From the browser, `localhost:3000` and `127.0.0.1:3000` are different origins.

The client uses native Fetch and validates health, readiness and metadata at runtime. Each request has a five-second timeout and is cancelled on unmount. Requests run at mount and on manual refresh. A database-outage `503` shows FastAPI as reachable with degraded readiness. The dashboard displays Database ready only after `/ready` explicitly includes `checks.database`. Project records and authentication remain pending.

## Verification

From the repository root, run `./scripts/verify.ps1 -Suite Frontend` for the clean install, lint, TypeScript (`next typegen && tsc --noEmit`), Node tests (`system.test.ts` and `navigation.test.ts`), and representative HTTPS build. To run selected checks with installed dependencies, use these commands from `frontend/`:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
$env:NEXT_PUBLIC_API_BASE_URL = 'https://api.example.test'
npm.cmd run build
Remove-Item Env:NEXT_PUBLIC_API_BASE_URL
```

`./scripts/verify.ps1 -Browser` builds a separate loopback-targeted preview and runs Playwright against a disposable API and PostgreSQL instance. It tests a real outage without stopping the development stack. It uses installed Google Chrome by default, or installed Edge with `STUDIO_BROWSER_CHANNEL=msedge`. See the [testing strategy](../docs/TESTING_STRATEGY.md).
