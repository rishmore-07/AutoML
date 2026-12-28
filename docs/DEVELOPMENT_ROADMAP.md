# Development roadmap

| Phase | Deliverable and exit evidence |
|---|---|
| 0 | Development foundation. Local Next.js reads FastAPI and the API can read and write a PostgreSQL test record |
| 1 | Accessible project-scoped UI shell with labelled mock data |
| 2 | CSV intake, private storage, profiling and tenant checks. Add auth before any real public data |
| 3 | Working classification and regression pipelines, correct evaluation and reloadable artifacts |
| 4 | PostgreSQL queue, durable worker, cancellation and recovery, visible run history. Optional MLflow export after resource verification |
| 5 | Bounded Optuna, permutation importance, SHAP and reproducible comparisons |
| 6 | LangGraph assistant with typed tools and persisted approvals. [Verification](PHASE6_VERIFICATION.md) |
| 7 | Shared authenticated inference and model promotion approval for external clients |
| 8 | In-app service and drift monitoring |
| 9 | Security hardening, cross-user denial, overload and recovery checks |
| **4.1** | **Deferred Oracle feasibility.** After Phase 9 and before Phase 10, run the [cloud checkpoint](DEPLOYMENT.md) with owner authorization. Verify native ARM64, training, API responsiveness, resources, persistence, recovery, external auth, HTTPS and billing |
| 10 | Multi-architecture release, CI/CD, public journey and operations verification |

## Phase 0 checkpoints

0.1 read-only environment inspection. 0.2 approved setup and missing tools. 0.3 approved Git and GitHub setup. 0.4 review workspace conventions. 0.5 frontend scaffold. 0.6 API scaffold and health. 0.7 connect UI to API. 0.8 database connectivity. 0.9 environment, secrets and tests. 0.10 review. [Project status](PROJECT_STATUS.md) records progress and approval.
