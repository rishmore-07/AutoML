# Development guidelines

The working root is the existing `automl-studio` directory with top-level directories `frontend/`, `backend/`, `docs/`, `tests/`, `benchmarks/`, `scripts/`, `infrastructure/`, and `.github/workflows/`. Populate code inside each directory only when its checkpoint is approved. Use small reviewable changes, pinned dependencies, a Python virtual environment, and a committed npm lockfile once scaffolding begins. Work with synthetic or licensed fixtures. Keep secrets, credentials, uploaded datasets, trained models, virtual environments, and generated dependencies out of version control and build contexts.

## Git and commit conventions

- Keep `main` clean and deployable; use short-lived feature branches (`feat/<scope>`, `fix/<scope>`, `docs/<scope>`, `chore/<scope>`, `test/<scope>`, `ci/<scope>`).
- Use Conventional Commits: `<type>(<scope>): <imperative summary>` (for example, `feat(frontend): scaffold Next.js app shell` or `fix(api): enforce project ownership`).
- Never rewrite shared history (`git push --force`), commit secrets/artifacts, or push without explicit owner approval.

## Cross-platform and testing rules

- Start local services with `./scripts/dev.ps1` and run `./scripts/verify.ps1 -Browser` before foundation sign-off. Use `-Suite Frontend`, `-Suite Backend`, or `-Suite Postgres` for focused runs. The browser suite is local and CI uses the same three suite entry points.
- Follow `.gitattributes` and `.editorconfig` (LF line endings for source, Markdown, YAML, Dockerfiles, and shell scripts) so builds stay compatible across Windows AMD64 development and Ubuntu Linux ARM64 deployment.
- On Windows, confirm local paths and shell compatibility. If a synced OneDrive workspace causes file churn or lock issues, document the evidence and agree on a local path before moving it. Keep large datasets, scratch, virtual environments, and artifacts in configurable nonsynced locations. Use Docker Compose with an isolated PostgreSQL data volume once that setup is approved.
- Run a secret/file scan (`git status` / `.gitignore` check) before staging files. Run relevant automated checks (`pytest` for backend/ML/security, lint/typecheck/tests and Playwright for frontend) with each behaviour change and report actual outputs, failures, and limitations before advancing.

Authorise and plan each checkpoint, verify actual outputs and report limitations before advancing. Check migrations, project scope, failure paths and CPU budgets in design reviews. CI should build both Linux architectures (`linux/amd64` and `linux/arm64`), smoke-test artifacts on their destination runtime, and keep destructive or paid actions behind explicit owner approval. [Agent instructions](../AGENTS.md), [roadmap](DEVELOPMENT_ROADMAP.md)
