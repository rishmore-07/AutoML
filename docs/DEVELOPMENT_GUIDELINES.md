# Development guidelines

The working root is the existing `automl-studio` directory. Introduce `frontend/`, `backend/`, tests, container files and GitHub Actions when their checkpoints are approved. Use small reviewable changes, pinned dependencies, a Python virtual environment and a committed npm lockfile once scaffolding begins. Work with synthetic or licensed fixtures. Keep secrets and generated files out of version control and build contexts.

On Windows, confirm local paths and shell compatibility. If a synced workspace causes file churn or lock issues, document the evidence and agree on a local path before moving it. Keep large datasets, scratch and artifacts in configurable nonsynced locations. Use Docker Compose with an isolated PostgreSQL data volume once that setup is approved.

Authorise and plan each checkpoint, verify actual outputs and report limitations before advancing. Check migrations, project scope, failure paths and CPU budgets in design reviews. CI should build both Linux architectures, smoke-test artifacts on their destination runtime, and keep destructive or paid actions behind explicit owner approval. [Agent instructions](../AGENTS.md), [roadmap](DEVELOPMENT_ROADMAP.md)
