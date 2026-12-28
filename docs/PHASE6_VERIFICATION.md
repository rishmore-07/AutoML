# Phase 6 local verification

The AI Data Scientist uses a deterministic provider by default. Live Gemini verification is pending a backend credential. The local checks used synthetic data and no live provider requests. The Phase 5 baseline is `45e623e`. [Architecture and tools](AI_AGENT_DESIGN.md) · [API](API_SPECIFICATION.md) · [Settings](../backend/README.md)

## Evaluation

The 20 labelled routing prompts in `backend/tests/test_agent.py` matched all expected intent categories, including four adversarial requests and an ambiguous instruction. The seven mock HTTP cases covered valid structured output, unavailable service, timeout, rate limit, rejected credentials and two invalid outputs. These small scripted checks measure the tested cases only.

The PostgreSQL evaluation in `test_agent_transaction_and_grounding` ran 24 successful turns. The test compared actual counts, model IDs, evaluation scores and explanation references with stored application results. Three simultaneous approvals and a replay returned a single job. A simulated expired worker lease recovered the same job on attempt two. A rejected plan, a superseded plan and unsupported requests created no jobs. The approved cancellation stopped a separate queued job.

| Synthetic regression fixture | Observed result |
|---|---|
| Profile | 150 rows, three columns, 135 duplicate rows, zero missing cells |
| Quick Training | Ridge, 28 seconds including lease recovery, 1,847-byte artifact |
| Development RMSE | Baseline 8.350649, ridge 0.090876 |
| Held-out RMSE | 0.068517 |
| Permutation importance | 30 held-out rows, value 11.068489, category 0.004181 |
| SHAP | 24 background rows, 30 explained rows, prediction scale. Base 18.252889 plus signed contributions 12.642571 and 0.003381 reconstructed 30.898841. |

The synthetic target is a deterministic function of one input. The high duplicate count limits generalisation. The test checks factual grounding and job control.

| Measurement | Local observation |
|---|---|
| 24 assistant requests via ASGI | Mean 115.99 ms, median 114.07 ms, range 51.63–176.70 ms |
| Tool usage | 53 calls, 2.21 per turn. Zero external calls and zero LLM tokens |
| Concurrent requests | Two completed in 176.85 ms combined |
| Approval submission | Three concurrent requests in 226.67 ms total |
| Health during training | One HTTP 200 sample in 1.32 ms |
| Conversation storage | 35,952 bytes for turn rows, excluding indexes and approval rows. Aggregate query 3.52 ms. Largest context reference representation 111 bytes. |
| Docker idle sample | API 99.35 MiB, worker 59.93 MiB, PostgreSQL 79.01 MiB |
| Container peaks during the browser run | API 146.12 MiB and worker 195.09 MiB from cgroup memory.peak after restarts |
| Final training stage | 299,276 KiB process peak RSS |

The measurements include local test overhead. Container peaks include multiple operations. There was no controlled pre/post startup comparison. Direct LLM and tool-enabled LLM baselines, live token consumption and provider latency require a supported key. No live baseline conclusions were drawn.

## Fault and regression checks

The isolated PostgreSQL suite exercised migration upgrade and downgrade, authenticated ownership, stale dataset versions, changed worker memory, expiry, modified payloads, rejected and duplicate decisions, a simulated submission failure, connection error and cancelled request. The failed submission rolled back the draft. Foreign project and approval requests returned 404. An instruction-like column name was handled as data. Manual training, Optuna, explanations and artifact integrity checks also ran.

The AMD64 test and runtime images built with pinned hashes. Ruff, TypeScript, frontend lint, Next.js builds, dependency consistency, Compose validation and credential hygiene passed. npm audit found zero issues. PyPI advisory metadata returned no active findings for the 79 installed Python test-image packages. [Licences](THIRD_PARTY_LICENSES.md#phase-6-locked-additions)

The ARM64 image extended the verified Phase 5 ARM64 runtime with the agent lock. The wheel installation and pip check passed. An emulated `aarch64` process imported LangGraph 1.3.6 and HTTPX 0.29.0, routed a general question and resumed a checkpoint. The first probe required an explicit test environment because production settings require a database URL. The [Phase 5 full-worker timeouts](PHASE5_VERIFICATION.md#architecture-portability) remain open. Native ARM64, hosted GitHub Actions and cloud feasibility remain pending. The owner deferred Phase 4.1 to after Phase 9 and before Phase 10.

## Local sign-off

The verification runs covered 193 distinct passing tests across 29 frontend unit tests, 136 backend unit tests, 16 PostgreSQL integration tests and 12 Chrome tests. The first unified run passed 10 Chrome cases. Two needed focused reruns. The assistant tests left synthetic projects in the shared disposable database, which affected the demo empty-state check. The assistant browser test also missed the second submission. The revised tests clean up their own projects and wait for the actual POST response and input reset. Both focused cases passed with the rebuilt application. This count combines runs.

Chrome covered sign-in, private project and dataset selection, grounded profile and metric responses, rejection, proposal modification, pending approval after page reload and API restart, training, job navigation, comparison, explanation and mobile layout. The missing-key and disabled modes preserved the manual path. Thirteen screenshots were captured outside Git. The separate focused PostgreSQL tests passed with fixture cleanup and a further run verified worker lease recovery and SHAP reconstruction.

The development startup command upgraded the existing PostgreSQL database from 0005_advanced_automl to 0006_agentic_ai. Project, dataset and job counts were zero before and after migration. The API and worker were healthy and the local dashboard returned HTTP 200.

## Reproduction

Run `./scripts/verify.ps1 -Browser -ReuseFrontendInstall` from the repository root with Docker Desktop, Chrome and the project frontend dependencies available. Use `-Suite Postgres -PostgresTestFilter agent` for the assistant evaluation. Set `STUDIO_CAPTURE_SCREENSHOTS=1` to capture browser evidence under the ignored test-results folder. The disposable stack uses a separate PostgreSQL instance with a deterministic provider. The protected project and UI specifications match the Phase 5 hashes.
