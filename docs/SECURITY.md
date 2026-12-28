# Security and privacy

## Foundation configuration

Development credentials live in `LOCALAPPDATA/AutoMLStudio/database.env`. Store real secrets outside OneDrive and Git, keep them out of `NEXT_PUBLIC_*`, and use `docker compose config --quiet` for configuration validation. The local PostgreSQL service has no published port. The runtime and migration roles use separate credentials. Automated tests use generated temporary credentials and a memory-backed database.

Staging and production reject debug mode, DEBUG logging, missing database credentials, and loopback endpoints. They require verified TLS for database connections and an explicit list of exact HTTPS frontend origins or `[]`. FastAPI hides debug documentation in these environments. Alembic runs with the migration role through a separate command. Validation diagnostics and readiness errors omit submitted credential values. See [backend settings](../backend/README.md#roles-and-settings) and [public build settings](../frontend/README.md#api-configuration-and-errors).

The verification script checks ignored file paths, tracked templates, and selected credential signatures. Audit the current locks with `npm audit --omit=dev` and `npm audit` from `frontend/`, and use `pip check` plus an advisory audit of the two Python lockfiles. Treat those results as a point-in-time check of known issues. The [project status](PROJECT_STATUS.md) records verified findings.

## Release security requirements

Phase 2 verifies hosted Supabase-style JWTs with PyJWT and the configured trusted HTTPS `/auth/v1` issuer's JWKS, using only ES256 or RS256 and requiring expiry, issuance time, audience `authenticated`, authenticated role and UUID subject. The JWKS cache is short-lived, refreshes on an unknown key, and excludes permanent per-key caching. The local-only isolated issuer generates short-lived HS256 fixture identities from an externally generated secret. Both backend deployment environments and frontend deployment builds reject local identity enablement. The token issuer is a trusted local CLI, with no HTTP issuance endpoint, and the backend refuses unsigned tokens and unverified identity headers. The browser uses Supabase PKCE and its SDK session renewal or a tab-scoped local test session; `/me` verifies the identity before private route content is rendered.

Tenant queries derive user ownership from verified issuer/subject and join project ownership before reading or changing datasets, previews, profiles, downloads and targets. Foreign and missing resources return the same `404`. Requests and logs omit dataset contents, tokens and private storage paths. CORS permits exact configured origins and the required methods/headers. Non-upload JSON bodies are capped at 32 KiB, uploads use a streamed byte ceiling, and per-user quotas/rates are serialized with an owner lock. The API uses a generated private volume namespace; the worker receives bounded configuration and paths, without database or identity secrets. Download returns unchanged raw CSV as an attachment; no spreadsheet export is implemented.

Actual hosted OAuth callback, provider configuration and remote object storage remain deployment gates. Further production hardening includes distributed rate limiting, revocation policy, backup/restore, external security testing and worker isolation across deployments.

Use Supabase Auth as the preferred identity candidate. Validate signature, issuer, audience and expiry, map the subject to an internal user and scope every data operation to the project owner. Authenticate before real uploads. Verify external OAuth in the feasibility checkpoint. Supabase's default SMTP is limited to team addresses and has a low sending limit, so public email signup requires separately verified mail delivery. [Supabase Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

- Use private buckets, generated keys, scoped expiring upload/download authorisations, and separate least-privilege credentials for API, worker, and cleanup. Validate final object ownership, content and size. Protect credentials in environment or secret stores and redact logs.
- Bound upload, disk and request sizes, apply abuse and quota controls, and escape formula prefixes when exporting CSV for spreadsheets. Serve HTTPS through the proxy and restrict CORS to exact approved origins.
- Hash prediction keys, expose secrets once, support rotation and revocation, and constrain keys to a deployment. Bound inference concurrency, batch and timeout. Load only verified artifacts created by the trusted worker with compatible runtime metadata.
- Separate API and worker privileges and resource limits. Run containers with reduced privileges and supervise training child processes. Keep DB and worker off public listeners.
- Treat prompts, datasets and tool outputs as untrusted. Gate assistant actions and deployment promotion with persisted human approval. Exclude raw prediction payloads from default monitoring and define retention and deletion for metadata, chat, and artifacts.

Release requires two-account isolation tests across all endpoints and storage, invalid JWT and revoked key tests, queue replay and stale approval tests, upload abuse checks, secret scanning, and backup and recovery verification. [Infrastructure](INFRASTRUCTURE_DESIGN.md), [testing](TESTING_STRATEGY.md)

## Phase 3 training controls

Experiment and job access is nested under tenant-owned projects. Dataset membership, confirmed target/task and version are rechecked before execution. Model references never expose storage locations. The server chooses estimator constructors and bounded parameters from its static registry; the isolated child receives no database or authentication secrets and user-defined executable code is unsupported. The private artifact is generated by the service, verified by SHA-256 before trusted reload, and published only after reproducing predictions. No serialized model upload or public prediction route is available. Logs use bounded server-generated stage descriptions; final charts reveal only bounded evaluated targets/predictions and aggregate metrics to the owning user. Joblib artifacts must remain inside the trusted application boundary.

## Phase 4 queue security

Queue submission, status, cancellation, history and metadata are owner-scoped. Idempotency and queue quotas are transactional. Stale workers must satisfy the current attempt's worker, guard and lease predicates before any progress or terminal write. Cancellation and successful publication serialize on the row lock. The worker stages only server-generated UUID paths and verifies immutable data/configuration signatures. Private orphan cleanup checks canonical references. Child environment variables omit database secrets, tokens and user commands. Structured logs contain request/job/attempt IDs, safe stage names and measured resource values. Hosted credentials stay external and local-test identity remains prohibited in staging and production.

## Phase 5 controls

Search accepts registry identifiers and bounded typed fields. Optuna parameters are validated against fixed typed sets before estimator construction. All trial writes and both model and explanation result publication require the existing attempt fence. Private model checksum and split checksum are verified before explanation deserialization; explanations are stored in bounded UUID-keyed attempt directories. The owner-scoped result endpoint verifies size and checksum before decoding JSON. Uploaded Joblib/Pickle and public inference are outside the Phase 5 scope. Failed explanations preserve the trained model.

The optional AMD64 comparator image contains LightGBM 4.7.0 because FLAML's native AutoML module imports it. The public advisory GHSA-fhjh-xqqj-cjf5 (CVE-2026-92786) covers crafted text models during LightGBM contribution prediction, with no fixed PyPI release identified at the verification date. The benchmark selects scikit-learn estimators exclusively, uses generated or bundled fixtures and its own artifacts, and runs with Docker networking disabled. LightGBM is absent from the application runtime lock. [Advisory](https://github.com/advisories/GHSA-fhjh-xqqj-cjf5).

## Phase 6 provider boundary

The authenticated server selects every tool and checks ownership on each request. Gemini has no action or tool permissions. Only selected question keywords cross the provider boundary. Raw rows, uploaded columns, project identifiers, history, credentials and artifacts remain local. User text is untrusted. Common credential, email and path patterns are redacted in stored questions and titles. Pattern matching cannot detect every sensitive string. Avoid entering secrets in chat. The provider key is backend-only. The browser renders data as plain React text. The application enforces a transactionally locked approval even for locally generated proposals. [Assistant design](AI_AGENT_DESIGN.md)
