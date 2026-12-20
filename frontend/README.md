# AutoML Studio frontend

The Next.js application contains a live workspace and an explicitly labelled sample workspace. Both share the collapsible shell, theme and a single real `SystemStatusProvider`. The dashboard and settings show FastAPI liveness, PostgreSQL readiness, metadata, and the last successful check. Refresh runs a new set of checks.

## Routes

| Route | Interface |
|---|---|
| `/`, `/dashboard`, `/projects`, `/settings` | Landing, live onboarding and status, empty live project directory, local preferences and system information |
| `/projects/[projectId]/…` | Live project boundary. Authentication and persisted project data are unavailable until Phase 2 |
| `/demo` | Searchable and sortable sample project directory |
| `/demo/projects/[projectId]` | Sample overview and activity |
| `…/datasets`, `…/datasets/[datasetId]` | Safe CSV selection, profile, columns, quality warnings, charts and bounded preview |
| `…/experiments`, `…/experiments/new`, `…/experiments/[experimentId]`, `…/jobs/[jobId]` | Configuration, resource validation and sample job states |
| `…/experiments/[experimentId]/leaderboard` | Validation comparison, resource trade-offs and selected held-out evaluation |
| `…/models`, `…/models/[modelId]`, `…/models/[modelId]/explain` | Immutable sample registry, model details and task-appropriate explanations |
| `…/assistant` | Sample conversation history, controlled tool events and local approval review |
| `…/deployments`, `…/deployments/[deploymentId]`, `…/monitoring` | Proposal preview, request validation, illustrative response, sample telemetry and drift |
| `…/settings` | Sample project settings review |

Try `/demo/projects/customer-churn` for classification and `/demo/projects/housing-prices` for regression. All sample records and outcomes are deterministic illustrative fixtures. Requests to the live API remain limited to its existing system endpoints. The demo never uploads data, executes jobs, creates accounts, calls an LLM, deploys a model, or sends prediction requests. Forms review drafts in memory. The only locally persisted preferences are interface preferences (theme and sidebar). CSV selection uses file metadata and never reads the file contents.

`src/features/workspace/contracts.ts` defines project, dataset/profile, experiment, job, candidate/model, explanation, assistant/approval, deployment, prediction and monitoring presentation contracts. `catalog.ts` supplies lightweight sample project identities, `fixtures.ts` supplies typed sample results, and `route-content.tsx` resolves validated demo routes. Feature components consume these contracts. Phase 2 and later should adapt confirmed API responses to these interfaces with authenticated project ownership. Recharts and its React-compatible `react-is` peer are pinned; charts load lazily and expose matching data tables.

The two sample projects supply static route parameters for the App Router. Cache Components remain enabled, with partial link prefetching disabled after Chrome verification exposed stale page content during client navigation. The live project boundary continues to resolve at request time.

Phase 2 integration requires authenticated project and dataset ownership, private CSV upload and storage, server-side versioned profiles and actual resource admission. Map typed API responses and structured errors into the existing feature components, preserve explicit unavailable states, and keep demo fixtures in their separate namespace. Training, explanations, approvals, serving and telemetry become live in their respective later backend phases.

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

From the repository root, run `./scripts/verify.ps1 -Suite Frontend` for the clean install, lint, TypeScript (`next typegen && tsc --noEmit`), Node tests, and representative HTTPS build. To run selected checks with installed dependencies, use these commands from `frontend/`:

```powershell
npm.cmd run lint
$env:NEXT_PUBLIC_API_BASE_URL = 'https://api.example.test'
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
Remove-Item Env:NEXT_PUBLIC_API_BASE_URL
```

`./scripts/verify.ps1 -Browser` builds a separate loopback preview and runs Playwright against a disposable API and PostgreSQL instance. The browser tests cover the full sample workflow, live workspace separation, themes, responsive navigation, and API/database outages and recovery. The verification script supports Windows PowerShell 5.1 and PowerShell 7. Use `$env:STUDIO_CAPTURE_SCREENSHOTS='1'` before verification to save actual screenshots under ignored `frontend/test-results/screenshots/`. Installed Chrome is the default browser, or set `STUDIO_BROWSER_CHANNEL=msedge`. Use `-ReuseFrontendInstall` after a verified clean install when memory is constrained. See the [testing strategy](../docs/TESTING_STRATEGY.md).
