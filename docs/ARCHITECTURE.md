# Architecture v1.1

The approved baseline is a modular monolith with separate API and worker process roles. [Decision log](DECISION_LOG.md) records approved design choices and pending verification.

```mermaid
flowchart LR
  UI[Next.js browser UI] --> Auth[Supabase Auth]
  UI --> API[FastAPI]
  API --> DB[(PostgreSQL state and queue)]
  API --> OS[(Private object storage)]
  API --> Agent[LangGraph typed tools]
  API --> Inference[Shared authenticated inference]
  Inference --> OS
  Inference --> DB
  Worker[Worker supervisor and bounded child] --> DB
  Worker --> OS
  Worker -. optional export .-> MLflow[MLflow]
```

## Boundaries

- FastAPI authorises project-scoped operations, accepts uploads, validates experiment requests, enqueues work, polls state and serves bounded prediction requests. Identity verification and tenant checks precede public intake.
- PostgreSQL owns dataset and experiment metadata, the only durable queue, approvals, the model registry and active deployment versions. Store bulk data, Parquet, fitted pipelines and reports in private object storage. MLflow is an optional export.
- The worker runs profiling, CPU-only training, explanations and scheduled reports with bounded concurrency and scratch storage. A supervised child executes the ML engine. Keep host-specific code in deployment configuration and adapters.
- The inference module verifies compatible, immutable model versions and enforces cache, request, batch and concurrency limits. Evidently generates bounded drift reports for the application dashboard.
- The manual ML path is always available. The optional LLM uses typed application tools and cannot approve its own actions.

## Execution

Create experiments and training jobs atomically and return a job ID. Claim work transactionally with a PostgreSQL slot, lease and attempt token. Heartbeat while supervising the process tree. Publish results once, fencing stale attempts and staging artifacts at private attempt-specific keys. Recover or terminalise expired jobs, honor cancellation, and clean abandoned artifacts. See [database design](DATABASE_DESIGN.md) and [resource management](RESOURCE_MANAGEMENT.md).

The owner selected OCI Always Free Ampere A1 Flex on Ubuntu, targeting 2 OCPUs and 12 GB RAM, as the preferred deployment candidate, subject to account, ARM64, provisioning, billing and workload verification. Docker Compose separates API and training containers, behind an HTTPS reverse proxy. Vercel and Supabase are supporting candidates. [Infrastructure](INFRASTRUCTURE_DESIGN.md) defines portability and [deployment](DEPLOYMENT.md) defines the feasibility gate.

## Phase 4 implementation

Next.js submits admitted immutable experiments to FastAPI, which returns a durable PostgreSQL job with HTTP 202. The independent `app.training.service` worker polls the database and runs the existing Phase 3 engine, including through API restarts and page navigation. The worker and the API's dataset-processing subprocesses share a lifetime lock on the same private Linux storage volume. PostgreSQL owns scheduling, active-slot uniqueness, leases and fencing. The shared lock additionally proves local process termination before expired work is reclaimed. This deployment requires one Linux host and one shared persistent filesystem. Uncertainty across hosts quarantines the active slot. See [resource management](RESOURCE_MANAGEMENT.md) and [database design](DATABASE_DESIGN.md).

## Phase 5 extension

The worker selects Quick Training or an isolated Optimised Training child. Optuna and SHAP imports occur only in relevant child stages. Trial observations cross a bounded attempt-specific atomic progress file and receive a PostgreSQL acknowledgement before computation proceeds. Explanation jobs share the same single-slot queue, lease, cancellation and private storage. The authenticated API manages experiment and explanation metadata and verifies explanation artifact integrity on retrieval. [ML engine](ML_ENGINE_DESIGN.md), [API](API_SPECIFICATION.md).

## Phase 6 assistant

The API hosts a bounded LangGraph router and deterministic retrieval services. A project-scoped conversation stores a user question and grounded response per turn. A separate interrupt graph persists the approval checkpoint in PostgreSQL. Approved requests share the existing transaction, admission, idempotency and worker paths. [Assistant design](AI_AGENT_DESIGN.md)
