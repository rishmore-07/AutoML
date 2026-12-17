# Agent instructions

Work from the existing `automl-studio` directory. Read the [original handoff](docs/PROJECT_SPEC.md), [accepted amendments](docs/DECISION_LOG.md), [current status](docs/PROJECT_STATUS.md), and the design documents relevant to the checkpoint. Preserve the handoff byte-for-byte. Use approved amendments when the handoff and current design differ. Surface unresolved conflicts.

- Work within the approved checkpoint. An explicit owner instruction can authorise multiple named checkpoints. Before advancing, report the proposed files, dependencies, commands, and acceptance checks.
- Obtain approval before installing software, changing system settings, initialising Git, pushing to GitHub, moving the workspace, provisioning cloud resources, enabling billing, or deploying publicly.
- Keep core ML independent of an LLM or coding assistant and avoid mandatory runtime charges. Keep credentials and private data out of prompts and logs. Agents access only typed, authorised application tools. High-impact actions use persisted human approval.
- Record commands, actual verification output, failure and uncertainty. Label mock data, provisional limits, and measured results. Keep pending decisions pending.
- Prefer typed contracts, deterministic tests, pinned dependencies, and small reviewable changes. Review cross-document links and report checkpoint results in [project status](docs/PROJECT_STATUS.md). Follow the [roadmap](docs/DEVELOPMENT_ROADMAP.md).
