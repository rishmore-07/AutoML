# Technology stack

| Layer | Approved v1.1 baseline |
|---|---|
| UI | Next.js, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Lucide |
| API | Python, FastAPI, Pydantic |
| Persistence | PostgreSQL, SQLAlchemy, Alembic, private object storage through an adapter |
| Data and ML | DuckDB, Pandas, NumPy, Parquet, scikit-learn, Optuna, SHAP and permutation importance. XGBoost optional after benchmarks |
| Execution | PostgreSQL-only durable queue, supervised Python child processes, API and worker resource isolation |
| Tracking and serving | Authoritative PostgreSQL experiment and model registry, optional MLflow export, shared authenticated prediction service |
| Agent | LangGraph typed tools, persisted human approvals, optional external LLM |
| Monitoring | Evidently, in-app dashboard and service metrics |
| Verification and delivery | Pytest, Playwright, Docker, Docker Compose, GitHub Actions |

Python 3.12, Node.js 24 LTS, and PostgreSQL 17 are proposed compatibility baselines. Pin supported versions after dependency and image verification for `linux/amd64` and `linux/arm64`. Verify the driver, numerical stack and optional extras against the same runtime image. [Infrastructure](INFRASTRUCTURE_DESIGN.md), [licenses](THIRD_PARTY_LICENSES.md)
