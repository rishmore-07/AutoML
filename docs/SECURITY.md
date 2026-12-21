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
