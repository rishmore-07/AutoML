# AutoML Studio frontend

The Next.js application contains a live workspace and an explicitly labelled sample workspace. Both share the collapsible shell, theme and a single real `SystemStatusProvider`. The dashboard and settings show FastAPI liveness, PostgreSQL readiness, metadata, and the last successful check. Refresh runs a new set of checks.

## Routes

| Route | Interface |
|---|---|
| `/`, `/dashboard`, `/projects`, `/settings` | Landing, protected workspace, persistent private project directory, local preferences and real system/identity information |
| `/projects/[projectId]`, `…/settings` | Verified project overview, metadata editing and deletion |
| `/projects/[projectId]/datasets`, `…/datasets/[datasetId]` | Private CSV upload, metadata, bounded preview, actual stored profile, target confirmation and resource estimates |
| `/projects/[projectId]/experiments`, `…/experiments/[experimentId]` | Immutable experiment configuration, admission, real training, persisted validation leaderboard, selected pipeline metadata and final evaluation |
| `/demo` | Searchable and sortable sample project directory |
| `/demo/projects/[projectId]` | Sample overview and activity |
| `…/datasets`, `…/datasets/[datasetId]` | Safe CSV selection, profile, columns, quality warnings, charts and bounded preview |
| `…/experiments`, `…/experiments/new`, `…/experiments/[experimentId]`, `…/jobs/[jobId]` | Configuration, resource validation and sample job states |
| `…/experiments/[experimentId]/leaderboard` | Validation comparison, resource trade-offs and selected held-out evaluation |
| `…/models`, `…/models/[modelId]`, `…/models/[modelId]/explain` | Immutable sample registry, model details and task-appropriate explanations |
| `…/assistant` | Sample conversation history, controlled tool events and local approval review |
| `…/deployments`, `…/deployments/[deploymentId]`, `…/monitoring` | Proposal preview, request validation, illustrative response, sample telemetry and drift |
| `…/settings` | Sample project settings review |

Try `/demo/projects/customer-churn` for classification and `/demo/projects/housing-prices` for regression. All sample records and outcomes are deterministic illustrative fixtures. The demo never uploads data, executes jobs, creates projects, calls an LLM, deploys a model, or sends prediction requests. Forms review drafts in memory. Real project and dataset functions exist in `/projects`, and require a verified identity. They use typed fetch requests and server-side storage. The isolated demo remains accessible without authentication.

`src/features/workspace/contracts.ts` defines demo presentation contracts for project, dataset/profile, experiment, job, candidate/model, explanation, assistant/approval, deployment, prediction and monitoring views. `catalog.ts` supplies lightweight sample project identities, `fixtures.ts` supplies typed sample results, and `route-content.tsx` resolves validated demo routes. Recharts and its React-compatible `react-is` peer are pinned; charts load lazily and expose matching data tables.

The two sample projects supply static route parameters for the App Router. Cache Components remain enabled, with partial link prefetching disabled after Chrome verification exposed stale page content during client navigation. The live project boundary continues to resolve at request time.

Phase 2 implements authenticated project and dataset ownership, private CSV upload and storage, server-side versioned profiles, target confirmation and resource estimates. `src/features/live` contains the API presentation contracts, session provider and live feature components, which reuse the existing workspace UI primitives. Phase 3 enables the private experiment training and evaluation workflow. Explanations, approvals, serving and telemetry become live in their respective later backend phases.

## Start both services

Set up the local credentials first using the [backend guide](../backend/README.md). From the repository root, use a PowerShell terminal for Compose.

```powershell
./scripts/dev.ps1
```

In a second terminal from the repository root:

```powershell
Set-Location frontend
npm.cmd ci
$env:NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY = '1'
npm.cmd run dev -- --port 3000
```

Enable the isolated local test issuer in the backend using the [local identity setup](../backend/README.md#isolated-local-sign-in). Generate a signed token via its trusted CLI and paste it into the workspace sign-in form. The local session persists within the browser tab across refresh, expires after one hour, and is cleared on sign-out or an invalid token. Backend verification of `/me` precedes private content. Test identity is rejected by production builds and backend staging/production settings.

For Supabase OAuth, set `NEXT_PUBLIC_SUPABASE_URL` to the project HTTPS origin and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to its `sb_publishable_…` key. Enable the desired GitHub or Google provider in Supabase and allow the `https://<frontend-origin>/dashboard` redirect. The SDK handles PKCE, restored sessions and renewal. The corresponding backend issuer and asymmetric signing keys must be configured. Hosted OAuth verification remains pending external configuration.

Open [the dashboard](http://localhost:3000/dashboard) using `localhost` for the frontend origin. Stop your Next.js process with Ctrl+C and stop Compose with `./scripts/dev.ps1 -Action Stop` from the root. If a running Next.js process holds the SWC binary on Windows, stop the server you started before running `npm.cmd ci`, or verify from a clean local copy.

## API configuration and errors

`NEXT_PUBLIC_API_BASE_URL` defaults to `http://127.0.0.1:8000` in `next dev`. To override it locally, copy `.env.example` to `.env.local` and set an HTTP(S) origin without a path, credentials, query string, or fragment. A process environment value takes precedence over dotenv files. Production builds require an explicit non-local HTTPS origin and embed it in the browser bundle. Rebuild when that origin changes. Set `STUDIO_BUILD_TARGET=local` only for a local production-mode preview, which can use the loopback default. Keep secrets out of all `NEXT_PUBLIC_*` settings.

FastAPI allows `http://localhost:3000` in development and exposes `X-Request-ID`. If you choose another frontend origin, add only that exact origin to the backend’s `CORS_ALLOWED_ORIGINS` JSON list. The API stays bound to IPv4 loopback for local work. From the browser, `localhost:3000` and `127.0.0.1:3000` are different origins.

The client uses native Fetch and validates health, readiness and domain response shapes at runtime. Read requests use a five-second default timeout and cancel on unmount. Upload and profile actions have longer explicit deadlines. A database-outage `503` shows FastAPI as reachable with degraded readiness. The dashboard displays Database ready only after `/ready` explicitly includes `checks.database`. Authentication failure gates private content; API failures produce retryable feedback instead of sample data.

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

## Phase 3 live experiments

Select a profiled dataset with confirmed task from a private project's Experiments module. Configure the metric, inputs, preprocessing, split, candidate algorithms and budget, review admission, create the draft and start training. The pending request displays persisted stage messages through polling. The leaderboard displays candidate validation metrics and the selected model's separate final held-out evaluation. Refreshing retrieves persisted results. The demo workspace remains isolated.

## Phase 4 asynchronous jobs

Start training submits an owner-scoped durable job with HTTP 202 and an idempotency key. The worker continues when the experiment is closed or the API restarts. Return to Experiment history or open the experiment again to retrieve queued, running, retry, cancelled, failed or completed state. Active snapshots show the actual execution stage, elapsed execution, completed evaluations against planned evaluations, attempt and last heartbeat. The count includes the completed baseline and completed candidate evaluations, while skipped and failed candidates retain their individual status. Cancellation is available for queued and running jobs. Local test identity uses session storage, so a newly opened browser tab may require sign-in. Polling stops after a terminal state and slows on transient failures. Hosted provider sign-in remains subject to owner configuration.

## Phase 5 live workspace

The private Experiments route provides Quick/Optimised training strategy, search sampler, trial and fold configuration, admission, durable progress, a trial table and chart, and separate selection and held-out evaluation metrics. Completed model pages and the linked project Explainability route provide on-demand model selection, method and resource controls, global importance and individual SHAP contributions when supported. Demo fixtures retain the separate demo namespace.

## Phase 6 live assistant

Open AI Data Scientist from an authenticated project. Create a conversation, choose a profiled dataset, then ask for analysis or a training plan. Inspect evidence, review the proposal and approve, reject or adjust the budget. The job link opens the experiment, and the assistant polls its persisted status. Refresh retrieves the stored history and pending approvals. Choose Manual experiments for direct configuration. [Assistant design](../docs/AI_AGENT_DESIGN.md)
