# AI Data Scientist

LangGraph uses typed tools to interpret requests. The deterministic engine owns admission, modelling, scoring and deployment. An external LLM is optional. The manual form, leaderboard, deployment controls and deterministic result summary remain usable during provider outages.

## Assistant workflow

Read authorised profile metadata → confirm target, task and primary metric → create a validated proposal → persist a pending approval → accept a human decision through the project API → consume approval and enqueue in one transaction → retrieve status and explain recorded results. Deployment uses a separate approval bound to the exact model version.

Persist project-scoped conversations, messages and proposals with timestamps and correlation IDs. Approvals bind actor, project, operation, immutable config or model digest, expiry and idempotent consumption. Reject expired, altered, replayed and unauthorised actions. The graph can request an approval, while the authenticated application UI records the decision.

## Tool boundary

Allow typed profile and column reads, experiment drafting, authorised job status and result queries, model comparison, explanation reads, and report or deployment proposals. Pass a verified actor context to application services. Use per-tool quotas, timeouts, audit events and guarded outputs. Treat dataset text and tool output as untrusted data. Send only approved minimal metadata to the provider. Keep raw private rows, secrets, arbitrary code, shell commands and SQL outside agent permissions. [API](API_SPECIFICATION.md), [security](SECURITY.md)
