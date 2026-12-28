# AI Data Scientist

LangGraph uses typed tools to interpret requests. The deterministic engine owns admission, modelling and scoring. An external LLM is optional. The manual form, leaderboard and deterministic result summary remain usable during provider outages.

## Assistant workflow

Read authorised profile metadata → confirm target, task and primary metric → create a validated proposal → persist a pending approval → accept a human decision through the project API → consume approval and enqueue in one transaction → retrieve status and explain recorded results. Phase 7 will require a separate approval bound to the exact model version.

Persist project-scoped conversations, messages and proposals with timestamps and correlation IDs. Approvals bind actor, project, operation, immutable config or model digest, expiry and idempotent consumption. Reject expired, altered and unauthorised actions. Return the stored result for a replay of an identical decision. The graph can request an approval, while the authenticated application UI records the decision.

## Tool boundary

Allow typed profile and column reads, experiment drafting, authorised job status and result queries, model comparison and explanation reads. Pass a verified actor context to application services. Use per-tool quotas, timeouts, audit events and guarded outputs. Treat dataset text and tool output as untrusted data. Send only approved minimal metadata to the provider. Keep raw private rows, secrets, arbitrary code, shell commands and SQL outside agent permissions. [API](API_SPECIFICATION.md), [security](SECURITY.md)

## Phase 6 implementation

The authenticated project API resolves the actor and conversation. LangGraph runs `START → route → retrieve → END`. The route node selects an intent and the retrieval node dispatches to deterministic specialists. A separate `START → confirm → END` graph interrupts on actionable proposals. The application resumes it only after checking the persisted approval. Only the application transaction can create a draft, enqueue a job, request cancellation or queue an explanation.

| Specialist | Intents and tools |
|---|---|
| Dataset analyst | Overview, quality, target and task use `resolve_dataset` and `get_dataset_profile`. Profile counts and warnings come from the stored statistical profile. |
| ML strategist | Metric and algorithm recommendations use confirmed target type, class counts, error priorities and resource limits. |
| Planner and validator | Train and optimise use `get_experiment_configuration` for follow-ups, typed experiment validation and `estimate_experiment_resources`. |
| Results analyst | Status, results, summary, comparison and cancellation use `resolve_experiment` and `get_experiment_results`. A ranking requires matching dataset version, metric, split and evaluation protocol. |
| Explainability analyst | `list_explanations` and `get_explanation_results` read verified artifacts. The assistant reports the sample, feature grouping, model version and signed SHAP output scale. |

General, ambiguous and unsupported questions receive bounded local guidance. The provider receives only an allowlist of question keywords and returns one read-only intent. Local rendering uses actual profile, model and job values. Provider misclassification can still select the wrong topic. The UI links to the underlying resources. Recent context retains references and metric preferences, and fresh queries resolve the facts.

PostgreSQL stores the gate checkpoint and metadata in the action record. A fresh in-memory saver restores the checkpoint by approval UUID. The server binds a canonical digest to the owner, project, conversation, turn, expiry, action, payload and admission. A decision locks the record and verifies the digest and current resources. A modified configuration supersedes its predecessor. A successful retry returns the original job. The worker runs independently of the browser and API. See [API](API_SPECIFICATION.md), [security](SECURITY.md) and [verification](PHASE6_VERIFICATION.md).
