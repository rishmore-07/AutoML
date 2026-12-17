# AutoML Studio frontend

The Next.js dashboard serves at [localhost:3000/dashboard](http://localhost:3000/dashboard). The dashboard checks FastAPI directly from the browser after hydration. It displays application liveness, readiness, version, environment, capabilities and the last successful check. A manual refresh runs one new set of checks.

## Start both services

From the repository root, use a PowerShell terminal for the backend.

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3000,8000 -ErrorAction SilentlyContinue
docker build --target runtime -t automl-studio-backend:phase07 ./backend
docker run --rm -d --name automl-studio-backend-dev -p 127.0.0.1:8000:8000 -e APP_ENV=development automl-studio-backend:phase07
curl.exe --noproxy '*' --ipv4 -fsS http://127.0.0.1:8000/health
```

In a second terminal from the repository root:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --port 3000
```

Open [the dashboard](http://localhost:3000/dashboard) using `localhost` for the frontend origin. Use `docker logs -f automl-studio-backend-dev` for API logs. Stop Next.js with Ctrl+C in its terminal and the API with `docker stop automl-studio-backend-dev`. Check the listener before choosing a port and leave unrelated services running.

## API configuration and errors

`NEXT_PUBLIC_API_BASE_URL` defaults to `http://127.0.0.1:8000`. To override it, copy `.env.example` to `.env.local` and set an HTTP(S) origin without a path, credentials, query string, or fragment. This public value is embedded in a production build. Restart Next.js after changing it in development and rebuild for a different production origin. Keep secrets out of `NEXT_PUBLIC_*` settings.

FastAPI allows `http://localhost:3000` in development and exposes `X-Request-ID`. If you choose another frontend origin, add only that exact origin to the backend’s `CORS_ALLOWED_ORIGINS` JSON list. The API stays bound to IPv4 loopback for local work. From the browser, `localhost:3000` and `127.0.0.1:3000` are different origins.

The client uses native Fetch and validates health and metadata response fields at runtime. Each request has a five-second timeout and is cancelled when the dashboard unmounts. Requests run at mount and on manual refresh. HTTP errors, timeout, network failure, and invalid responses remain distinct, with the backend request ID shown when available. Application readiness only checks startup at this checkpoint. PostgreSQL, project data and authentication are pending.

## Verification

Run from `frontend/` using Node.js 24 and the checked-in npm lock.

```powershell
npm.cmd run lint
npx.cmd --no-install tsc --noEmit
npm.cmd test
npm.cmd run build
```

`npm.cmd test` compiles the API tests with the existing TypeScript dependency and runs them with Node’s built-in test runner. Its network fakes exercise the API client only inside automated tests. Check the live dashboard by starting the backend, stopping its container, refreshing the status, then starting it again and refreshing. See [project status](../docs/PROJECT_STATUS.md) for recorded verification.
