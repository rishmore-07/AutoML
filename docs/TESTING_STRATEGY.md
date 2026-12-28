# Testing strategy

## Foundation verification

Run from the repository root in PowerShell 7 with Node.js 24 and Docker Compose 2.24.4 or later:

```powershell
./scripts/verify.ps1 -Browser
```

| Suite | Commands and coverage |
|---|---|
| `-Suite Frontend` | Repository hygiene, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` with a representative HTTPS origin. Node tests cover public config, API contracts, timeouts, cancellation and dashboard status |
| `-Suite Backend` | Hash-verified Docker test build, Ruff lint and format, isolated Pytest unit suite and `pip check`. Covers environment setup, secret redaction, CORS, request IDs, error contracts and readiness |
| `-Suite Postgres` | Quiet validation of both Compose configs, PostgreSQL 17 in tmpfs and Pytest integration tests. Covers the single expected Alembic head, empty upgrade, isolated downgrade and reapply, `alembic check`, role restrictions, CRUD, rollback, bounded readiness, and recovery |
| `-Browser` with the full suite | One Playwright worker uses an installed browser and a Next.js production-mode preview. It visits the landing page and dashboard, checks the live API, pauses only the isolated PostgreSQL container, checks `200` liveness and `503` readiness, then verifies refresh and recovery after resuming PostgreSQL. The runner confirms the migration head remains present |

The default `./scripts/verify.ps1` runs the three suites sequentially. `-Browser` also builds the preview with test API port 18000 and starts Next.js on port 3100. Both bind to numeric loopback. Keep those ports free when running smoke tests. The default channel is installed Chrome. Set `STUDIO_BROWSER_CHANNEL=msedge` for installed Edge. The browser spec expects the test context created by the wrapper. If `npm ci` fails on a locked SWC file on Windows, stop the dev server using that checkout or use a clean local copy.

After a successful clean frontend verification against the same lockfile, `./scripts/verify.ps1 -Browser -ReuseFrontendInstall` can reuse the installed packages to avoid repeating extraction on a memory-constrained laptop. It checks the installed dependency tree and runs the complete lint, type check, test, build, backend, database, and browser sequence. CI always performs a clean installation.

The script generates random temporary credentials, clears conflicting inherited Compose credentials, verifies the test mount is tmpfs, and cleans up only the disposable Compose project. The development volume and credentials are outside the test path. Phase 0.8 separately verified committed data across API and PostgreSQL restarts with the development volume.

## Phase 2 coverage

The existing verification commands now also exercise local signed identity validation (invalid signature, issuer, audience, expiry, role and unsigned token rejection), production configuration isolation, asymmetric hosted-token verification against a controlled test key, strict CSV validation and actual DuckDB statistics. PostgreSQL integration covers the `0002_workspace_datasets` migration lifecycle, two identities and cross-user denial of project/dataset routes, persistence across application lifespans, duplicate and interrupted upload cleanup, target confirmation, and generated 1,000/10,000/25,000 row resource benchmarks. The generated fixtures have no external data licensing requirements.

Chrome uses the trusted local identity CLI in the disposable API container to obtain test access tokens. The new browser journey performs real sign-in, project creation/editing, invalid CSV rejection, classification and regression upload/profile, target confirmation, refresh, API recreation with the isolated named artifact volume, sign-out and cross-user denial. It also checks the isolated sample workspace. Previous demo, shell and API/PostgreSQL outage tests remain in the suite. Actual screenshots are generated only when `STUDIO_CAPTURE_SCREENSHOTS=1`. Hosted OAuth and cloud storage are separate verification gates.

## Hosted CI

[`ci.yml`](../.github/workflows/ci.yml) invokes the same three suite commands in separate standard Ubuntu jobs on pull requests, `main` pushes and manual dispatch. The frontend job caches npm downloads by lockfile. Each job has a timeout, and newer runs cancel superseded runs for the same event and ref. Checkout and Node setup are pinned by full commit SHA with read-only repository permission. The browser suite stays local to avoid hosted browser jobs. Hosted execution and the applicable repository usage allowance require verification after an approved push. [GitHub Actions billing and usage](https://docs.github.com/en/actions/concepts/billing-and-usage)

## Later feature and release coverage

| Layer | Acceptance focus |
|---|---|
| Pytest unit and ML | CSV boundaries, deterministic splits, training-only fitting, grouped and imbalanced data, regression, unseen categories, metric edge cases and artifact parity |
| PostgreSQL and storage integration | Atomic creation, transaction races, global slot, heartbeat loss, stale-token fencing, cancellation, bounded retries, duplicate requests and cleanup |
| Worker and inference | Process-tree kill, deadline enforcement, restart and restart during artifact publication, cache limits, valid predictions after reload |
| Tenant and abuse | Cross-project denial, invalid tokens, quota breaches, revoked keys, forgery, stale approval and prompt injection |
| Playwright | Authenticated upload, job status across refresh, leaderboard, explanation, approval, prediction and drift. Cover keyboard access and error states |
| CI and deployment | Build and smoke-test both Linux architectures, exercise migrations and restore, and measure API latency and memory under worker load |

Use synthetic fixtures or public datasets with documented provenance. Benchmark competitors in isolated environments under shared split and resource rules. Collect command outputs, exit codes, runtime digests and faults. Public smoke tests use bounded fixtures. See [benchmark protocol](BENCHMARKING_STRATEGY.md) and [Oracle checkpoint](DEPLOYMENT.md).

## Phase 3 training verification

The suite includes deterministic and stratified partition checks, invalid configuration, leakage and unknown-category checks, bounded encoding, real bundled multiclass and regression fixtures across the estimator registry, mathematical metric examples, candidate selection direction, admission, subprocess deadline and process cleanup, and held-out test isolation. PostgreSQL integration runs actual classification and regression pipelines, checks duplicate and foreign-user requests, concurrent starts across separate API instances, expired execution recovery, simulated storage publication failure, persisted artifact checksums and private cleanup. Browser verification exercises both task configurations and admission, the live leaderboard and test evaluation with the real backend, persistence through refresh and API restart, invalid configuration, rare-class split failure and responsive rendering. All preceding Phase 2 tests remain in the unified command.

## Phase 4 verification workflow

`./scripts/verify.ps1 -Browser` builds a temporary source-only backend context (avoids Windows synchronized-file reparse failures), checks the frontend and backend, migrates temporary PostgreSQL, exercises queue capacity, idempotency, claims, fencing, cancellation and recovery, then starts separate API and worker containers for Chrome tests. Worker failure and database outage use only the isolated test Compose project. `./scripts/verify.ps1 -Suite Browser -ReuseFrontendInstall` provides a focused browser rerun with a fresh local-target frontend build and disposable database migration after the automated checks have passed. Add `-BrowserTestFilter '<test title>'` when repeating an individual browser assertion. `./scripts/benchmark-durable.ps1` creates a separate disposable named database volume for the comparable datasets, two workers, aggregate resource and API latency measurements, and a complete stack restart check. Cleanup is restricted to the generated test project. The hosted browser-worker CI workflow is prepared for explicit dispatch after an approved push.

## Phase 5 verification

The regular backend test suite includes actual supervised Optuna classification/regression, fold isolation, bounded parameter validation, permutation and SHAP generation and tampered-model rejection. The disposable PostgreSQL suite covers migration preservation, trial reservation and stale-fence rejection with a retry, owner-scoped explanations, cache reuse, artifact tampering and active-trial cancellation. The Chrome workflow covers persisted trial history, selection, private global importance and individual SHAP results. See PROJECT_STATUS for actual results, including any remaining verification gaps.

## Phase 6 verification

Use `./scripts/verify.ps1 -Browser -ReuseFrontendInstall` for the unified checks. Use `-Suite Postgres -PostgresTestFilter agent` for transactional and fault tests. The deterministic provider and synthetic data run offline. Mock HTTP transports cover Gemini response validation and failure handling. Chrome exercises real private projects and restarts the isolated API with an outstanding approval. [Verification](PHASE6_VERIFICATION.md)
