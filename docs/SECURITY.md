# Security and privacy

Use Supabase Auth as the preferred identity candidate. Validate signature, issuer, audience and expiry, map the subject to an internal user and scope every data operation to the project owner. Authenticate before real uploads. Verify external OAuth in the feasibility checkpoint. Supabase's default SMTP is limited to team addresses and has a low sending limit, so public email signup requires separately verified mail delivery. [Supabase Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

- Use private buckets, generated keys, scoped expiring upload/download authorisations, and separate least-privilege credentials for API, worker, and cleanup. Validate final object ownership, content and size. Protect credentials in environment or secret stores and redact logs.
- Bound upload, disk and request sizes, apply abuse and quota controls, and escape formula prefixes when exporting CSV for spreadsheets. Serve HTTPS through the proxy and restrict CORS to exact approved origins.
- Hash prediction keys, expose secrets once, support rotation and revocation, and constrain keys to a deployment. Bound inference concurrency, batch and timeout. Load only verified artifacts created by the trusted worker with compatible runtime metadata.
- Separate API and worker privileges and resource limits. Run containers with reduced privileges and supervise training child processes. Keep DB and worker off public listeners.
- Treat prompts, datasets and tool outputs as untrusted. Gate assistant actions and deployment promotion with persisted human approval. Exclude raw prediction payloads from default monitoring and define retention and deletion for metadata, chat, and artifacts.

Release requires two-account isolation tests across all endpoints and storage, invalid JWT and revoked key tests, queue replay and stale approval tests, upload abuse checks, secret scanning, and backup and recovery verification. [Infrastructure](INFRASTRUCTURE_DESIGN.md), [testing](TESTING_STRATEGY.md)
