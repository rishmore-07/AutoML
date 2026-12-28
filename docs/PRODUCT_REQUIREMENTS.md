# Product requirements

AutoML Studio helps developers, students and small teams build, explain, deploy and monitor tabular classification and regression models.

| Requirement | Acceptance |
|---|---|
| Identity and projects | A new external user can sign in through an eligible identity flow. Every resource is scoped to its owner and project |
| CSV intake and profiling | Valid files produce a bounded profile with exact and approximate statistics labelled. Malformed files and quota violations produce actionable errors |
| Experiment configuration | Confirm dataset version, target, task, primary metric and effective budget |
| CPU-first training | Classification and regression produce real, reproducible validation comparisons and an untouched final evaluation |
| Durable jobs | Status survives browser and worker restarts. Cancellation, retries and failure are visible |
| Explainability | Bounded permutation and SHAP explanations identify the reference sample, scope and limitations |
| Assistant | Grounded proposals and persisted human approvals. Manual workflow works without an LLM |
| Registry and serving | Versioned fitted pipeline predicts with preprocessing parity and authenticated access. Human approval precedes promotion |
| Monitoring | Show service errors, latency and drift. Consumer quality metrics require suitable labels |
| Public demo | An external user can complete the workflow with no mandatory paid runtime subscription |

Public release requires auth, resource isolation and quotas, private storage, HTTPS, recoverable state and measured capacity. The [benchmark profiles](RESOURCE_MANAGEMENT.md) are test targets. Standard and Large remain private until benchmarks pass and publication is approved.

MVP scope is CPU-only tabular ML. Defer deep learning, GPU and VRAM requirements, distributed training, images and NLP, Kubernetes, and unattended promotion. [Architecture](ARCHITECTURE.md)

## Phase 6 private projects

The AI Data Scientist lets an authenticated user select a profiled dataset, review evidence and propose a bounded experiment. Approve, reject or revise the proposal. The conversation links to durable jobs and verified results. Manual Experiments stays available during provider outages. [Assistant design](AI_AGENT_DESIGN.md)
