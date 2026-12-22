# AutoML Studio

AutoML Studio takes tabular classification and regression projects from CSV intake to monitored, authenticated predictions. Its CPU-first ML workflow works with or without an LLM.

Start with [Architecture v1.1](docs/ARCHITECTURE.md), [decisions](docs/DECISION_LOG.md), [project status](docs/PROJECT_STATUS.md), and [agent instructions](AGENTS.md). The [original handoff](docs/PROJECT_SPEC.md) is preserved. Accepted amendments are recorded in the decision log.

## Product and engineering

- [Product requirements](docs/PRODUCT_REQUIREMENTS.md) · [UI design](docs/UI_UX_DESIGN.md)
- [Technology stack](docs/TECH_STACK.md) · [Database design](docs/DATABASE_DESIGN.md) · [API specification](docs/API_SPECIFICATION.md)
- [ML engine](docs/ML_ENGINE_DESIGN.md) · [Large datasets](docs/LARGE_DATASET_STRATEGY.md) · [Resource management](docs/RESOURCE_MANAGEMENT.md)
- [AI agent](docs/AI_AGENT_DESIGN.md) · [Security](docs/SECURITY.md) · [Testing](docs/TESTING_STRATEGY.md)
- [Open-source references](docs/OPEN_SOURCE_REFERENCES.md) · [Third-party licenses](docs/THIRD_PARTY_LICENSES.md) · [Benchmarking](docs/BENCHMARKING_STRATEGY.md)

## Development and deployment

Read the [roadmap](docs/DEVELOPMENT_ROADMAP.md) and [development guidelines](docs/DEVELOPMENT_GUIDELINES.md) before starting a checkpoint. [Infrastructure](docs/INFRASTRUCTURE_DESIGN.md) and [deployment](docs/DEPLOYMENT.md) document the conditional Oracle Cloud preference and the owner-deferred feasibility gate after Phase 9. Check [project status](docs/PROJECT_STATUS.md) for the verified local state and setup approval.

## Local development

Use PowerShell 7, Node.js 24, and Docker Desktop in Linux mode with Compose 2.24.4 or later. For a fresh setup, follow the [backend credential setup](backend/README.md#start-local-development) once. Start and check the stack from the repository root:

```powershell
./scripts/dev.ps1
./scripts/dev.ps1 -Action Status
```

For a real private workspace, first enable the [isolated local identity issuer](backend/README.md#isolated-local-sign-in) or configure Supabase authentication. In a second terminal, run `Set-Location frontend`, `npm.cmd ci`, `$env:NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY='1'` for the isolated local issuer, and `npm.cmd run dev -- --port 3000`. Open the [workspace](http://localhost:3000/dashboard). The sample workspace remains available at `/demo`. To stop, use Ctrl+C in the frontend terminal you started and run `./scripts/dev.ps1 -Action Stop` from the root. The Docker named volumes retain PostgreSQL and dataset artifacts.

The development stack starts an independent training worker. Experiment submission queues a persistent job and returns immediately. The worker continues training during browser navigation and API restarts. Select Quick Training or bounded Optimised Training on a confirmed dataset, and request explainability from completed model pages. See the [durable worker guide](backend/README.md#phase-4-durable-training) and [advanced training guide](backend/README.md#advanced-training-and-explanation) for configuration and resource limits.

From the repository root, `./scripts/verify.ps1 -Browser` runs the full verification with installed Chrome. `./scripts/verify.ps1` runs the automated checks without the browser. For a browser-only rerun after the automated checks pass, use `./scripts/verify.ps1 -Suite Browser -ReuseFrontendInstall`. Stop your frontend dev server before a clean install in the same checkout on Windows. See the [frontend guide](frontend/README.md) for the public API origin and the [testing strategy](docs/TESTING_STRATEGY.md) for local suites, migration checks, and CI.

Run `./scripts/benchmark-durable.ps1` for the isolated training, latency and restart benchmark. The [measured results](docs/BENCHMARKING_STRATEGY.md#phase-4-durable-worker-measurements-2026-12-22) and [cloud verification gate](docs/DEPLOYMENT.md#phase-41-feasibility-research--22-december-2026) record the available evidence and owner-dependent checks.
