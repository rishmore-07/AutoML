# Architecture decisions

Owner instruction dated 2026-12-17 approved Architecture v1.1 and the OCI preference. These amendments apply to the current implementation design. [Original handoff](PROJECT_SPEC.md) is preserved verbatim. “Approved” describes a design decision. Deployment and benchmark verification have their own gates.

| Decision | Status | Consequence and evidence needed |
|---|---|---|
| D01 Tabular classification and regression with CPU-first custom orchestration | Approved | Validate split and pipeline correctness and benchmark eligible algorithms. XGBoost optional |
| D02 Real public workflow with zero mandatory paid runtime spend | Confirmed constraint | Publish only a verified hosted envelope. No paid tier activation without approval |
| D03 Development assistant tooling | Owner approved earlier | Development tooling stays outside runtime requirements |
| D04 Manual ML flow and optional LangGraph/LLM integration | Approved | Human approvals bind actions. Test provider outage and replay |
| D05 DuckDB, NumPy, Pandas and Parquet | Approved | Measure ingestion, profile, training and spill separately |
| D06 Modular monolith with API and worker roles and PostgreSQL-only durable queue | Approved | Replaces the original Redis/Celery approach. Verify slots, expiry, fencing, cancellation and restart |
| D07 Cloud-independent adapters and dual-architecture images | Approved | CI build and native ARM64 smoke and model reload required |
| D08 Identity and tenant enforcement before real public uploads | Approved | Verify Supabase Auth OAuth with a new external user and confirm any email path |
| D09 Lightweight, Standard and Large profiles, one global training job | Approved profile design. Capacity unverified | Standard and Large remain private pending real benchmarks and release approval |
| D10 OCI Always Free A1 Flex on Ubuntu, target 2 OCPUs and 12 GB. Vercel and Supabase supporting candidates | Approved preference. Account, billing, provisioning and workload unverified | Deferred 4.1 feasibility. Fallback order AWS credit-eligible EC2, reduced Render, local Compose |
| D11 Python 3.12, Node.js 24 LTS and PostgreSQL 17 | Proposed version baselines | Inspect what is installed. Pin compatible versions after architecture-specific verification |
| D12 SQLAlchemy/Alembic, versioned API and project scopes | Approved stack and documented contract | Validate generated OpenAPI, migrations, singular ownership and project routes |
| D13 PostgreSQL experiment history and registry, optional MLflow, Evidently in-app | Approved | Verify optional export isolation and bounded monitoring |
| D14 Oracle feasibility | Superseded scheduling | Owner deferred actual cloud feasibility until after Phase 9 and before Phase 10. Provisioning requires a separate approval |

[Architecture](ARCHITECTURE.md) · [Deployment](DEPLOYMENT.md) · [Project status](PROJECT_STATUS.md)
## Phase 4 implementation decisions

- Use the existing PostgreSQL jobs table with owner-scoped idempotency, a transaction-protected queue capacity, FIFO claiming, a global active-slot index and attempt-level lease fencing. Retain completed Phase 3 artifact references.
- Implement a shared single-host Linux filesystem lifetime guard alongside PostgreSQL to prevent reclaiming a job while the prior child computation may be alive. A different unconfirmed guard identity quarantines the slot. Hosted deployment must use one host and shared private persistent storage.
- Charge all retries and backoff against the deadline established on the first claim. Bound attempts and retry temporary infrastructure failures only. Retain the Phase 3 ML evaluation protocol. Standard/Large and public cloud release remain separate owner-approved gates.


## Phase 5 implementation decisions

- Use bounded Optuna in-memory per-algorithm studies with durable trial reservations and fresh studies on retry. Completed matching-fold/version trials remain eligible. Exact study state restoration is not implemented.
- Keep explanation jobs on the existing single-slot durable queue. Publish private, bounded, checksummed JSON. The same model and configuration may reuse a completed or active explanation.
- Restrict SHAP to verified tree and linear model output semantics. Use sampled permutation importance for the broader supported model family.
- Owner deferred actual Oracle feasibility to after Phase 9 and before Phase 10. Local development and Docker portability remain independent of hosted resources.

## Phase 6 implementation decisions

Use LangGraph for explicit intent routing and a pure approval interrupt. Store its checkpoint with the PostgreSQL approval to avoid a new service. Use a deterministic default and opt-in Gemini REST routing. Render scientific facts locally and reuse the existing queue and resource admission. Hosted feasibility stays deferred. [Assistant design](AI_AGENT_DESIGN.md)
