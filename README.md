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

Read the [roadmap](docs/DEVELOPMENT_ROADMAP.md) and [development guidelines](docs/DEVELOPMENT_GUIDELINES.md) before starting a checkpoint. [Infrastructure](docs/INFRASTRUCTURE_DESIGN.md) and [deployment](docs/DEPLOYMENT.md) document the conditional Oracle Cloud preference and the early feasibility gate. Check [project status](docs/PROJECT_STATUS.md) for the verified local state and setup approval.

## Local frontend and backend

The Next.js frontend lives in `frontend/` (`Next.js 16.5.3`, `React 19.3.1`, TypeScript strict mode, Tailwind CSS v4, `shadcn/ui`, `lucide-react`, `next-themes`).

- **Environment:** Copy `frontend/.env.example` to `frontend/.env.local` if customising `NEXT_PUBLIC_API_BASE_URL`. It defaults to `http://127.0.0.1:8000`. Public environment variables must be free of secrets.
- **Commands (run inside `frontend/`, use `npm.cmd` / `npx.cmd` in restricted Windows PowerShell):**
  - Install dependencies: `npm install`
  - Development server: `npm run dev`
  - Lint: `npm run lint`
  - Type check: `npx tsc --noEmit`
  - API client tests: `npm test`
  - Production build: `npm run build`
- **Implemented routes:** `/` (landing page) and `/dashboard` (workspace shell with live FastAPI status). Open `http://localhost:3000/dashboard` when both services are running.

## Backend setup (Phase 0.6)

The [frontend integration guide](frontend/README.md) gives exact PowerShell commands to run both services and check recovery. The [backend guide](backend/README.md) covers Docker configuration and API tests. The Python 3.12 API serves `/`, `/health`, `/ready`, and `/api/v1/system/info`. Start the container with `APP_ENV=development` for `/docs` and `/openapi.json`. Readiness checks application startup. PostgreSQL connectivity is the next checkpoint.
