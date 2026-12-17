# Project status

Architecture v1.1, Phase 0.1, and Phase 0.2 environment checks are verified as of 2026-12-17. Local Git is initialised at `automl-studio/` with `main` matching `origin/main`, top-level workspace directories and cross-platform config files are in place, and no application code has been scaffolded yet. Committing/pushing new config files, Phase 0.5+ scaffolding, dependency installation and cloud provisioning require explicit owner approval. [Architecture](ARCHITECTURE.md), [decisions](DECISION_LOG.md)

| Checkpoint | State |
|---|---|
| Architecture v1.1 | Approved baseline documented. Validated relative links and cross-document contracts |
| Phase 0.1 | Completed (read-only inspection). Hardware, tools, WSL and local PostgreSQL/Docker status verified below |
| Phase 0.2 | Verified complete (2026-12-17). Docker Desktop WSL2 engine (`linux/x86_64`), `postgres:17` (`17.12`), `python:3.12-slim` (`3.12.16`), Node `v24.18.0`, npm `11.16.0`, Git `2.55.0.windows.2`, WSL `2.7.3.0`, and native Python `3.13.14` verified |
| Phase 0.3 & 0.4 | Workspace & repository foundation configured (2026-12-17). Existing repo (`automl-studio/.git`) and `origin` (`https://github.com/rishmore-07/AutoML.git`, `main` at `9cfead2`) reused; top-level directories, `.gitignore`, `.gitattributes`, `.editorconfig`, and `DEVELOPMENT_GUIDELINES.md` updated. Staging/committing/pushing new changes awaiting owner Git approval |
| Phase 0.5–0.10 and Phases 1–10 | Pending, including early OCI feasibility at Phase 4.1 |

## Workspace and integrity

The intended root is `C:/Users/Nikita More/OneDrive/Desktop/AutoML/automl-studio`. The OneDrive environment variable and Windows Desktop known folder confirm it is inside OneDrive. The root contains `README.md`, `AGENTS.md`, `.gitignore` and `docs/`. Both Git root and status commands exited 128 because there is no repository. The workspace remains in its current location. Use a nonsynced virtual environment, scratch, data and artifact directory. Keep the PostgreSQL volume managed by Docker and check local availability of build inputs before builds. If frontend dependency churn causes sync issues, agree on an alternate workspace before moving it.

`PROJECT_SPEC.md` SHA-256 before and after the documentation changes was `2AE05A3B2949E161B97AD60921139876917625B4708CAF249085B1C543403079`. [Original handoff](PROJECT_SPEC.md)

## Actual environment

| Area | Result |
|---|---|
| Windows | Windows 11 Home Single Language 26H2, x64/AMD64, build 26300.10251 |
| CPU | AMD Ryzen 7 7445HS with Radeon 740M Graphics, 6 physical cores and 12 logical processors |
| RAM and disk | 16 GiB installed, 15.23 GiB OS-visible, 1.24 GiB available at the inspection snapshot. C: about 223.8 GiB free of 475.8 GiB |
| Virtualisation | Firmware virtualisation enabled and a hypervisor present. Windows reported the SLAT indicator as false in this running configuration. Linux container startup remains unverified |
| Python | 3.13.14 and pip 26.3. User installation under `AppData/Local/Programs/Python/Python313`. The Python launcher executable exists at `AppData/Local/Programs/Python/Launcher/py.exe` and is off PATH in the inspected shell. Its unrestricted `-0p` lists only 3.13. A `Python312` directory contains `Doc`, with no interpreter at the expected path. Launcher `-3.12 --version` exited 103 |
| Node/npm | Node.js v24.18.0 and npm 11.16.0 at `C:/Program Files/nodejs`. Verified with `npm.cmd` |
| Git and editor | Git 2.55.0.windows.2 at `C:/Program Files/Git/cmd/git.exe`. VS Code 1.145.2 x64 at `AppData/Local/Programs/Microsoft VS Code/bin/code.cmd` |
| Docker | Desktop product version 4.93.0.240920, CLI 29.8.1 and Compose v5.5.1, under `AppData/Local/Programs/DockerDesktop`. Context `desktop-linux`. Both engine probes exited 1 because the Linux engine pipe was absent. The unrestricted check found no running Desktop or backend process |
| WSL | WSL 2.7.3.0, kernel 6.6.114.1-1, default version 2. Default `Ubuntu` and `docker-desktop` are registered, stopped and version 2 |
| PostgreSQL | `psql` and `pg_isready` absent from PATH. No standard Program Files installation, matching Windows service, or TCP listener on 5432. PostgreSQL 17 runtime is pending |

The restricted shell denied CIM and service inspection and returned `Wsl/E_ACCESSDENIED` for WSL status and distribution listing. An authorised read-only retry obtained the hardware, service, listener and WSL results. Version probes for the available Python, pip, Node, npm, Git, Docker CLI, Compose, WSL and VS Code exited 0. Windows physical RAM and CPU were verified with CIM and local native queries. Available memory is a snapshot. No tools or settings changed during inspection.

## Phase 0.2 plan pending approval

1. Reuse current Node, npm, Git, VS Code, WSL and Docker Desktop. Re-run `node --version`, `npm.cmd --version`, `git --version`, `wsl --version` and `wsl --list --verbose` from a shell with normal access. Keep PowerShell policy unchanged.
2. Start the existing Docker Desktop in WSL2 Linux mode after approval. Verify `docker version`, `docker compose version` and `docker info --format '{{.OSType}}/{{.Architecture}}'`. If the engine still fails, diagnose the startup error and WSL status. Change configuration only for a demonstrated dependency and with approval. Recheck available RAM before Docker workloads.
3. Use a supported Python 3.12 Linux container for baseline parity and reuse the existing Python 3.13 for native smoke work while dependency compatibility is verified. If native work needs an environment, create it with `python -m venv` at a user-writable nonsynced path and verify it using the environment interpreter's `--version` and `-m pip --version`. A native 3.12 installation is optional and justified only by a specific parity need. Python.org identifies 3.12.10 as the last release with binary installers, so verify a maintained distribution if a native installation is required. [Python 3.12 release status](https://www.python.org/downloads/release/python-31216/)
4. Use a PostgreSQL 17 Linux image rather than a Windows service. After Docker works and image pulls are approved, verify with `docker pull postgres:17` and `docker run --rm --entrypoint postgres postgres:17 --version`. At the database checkpoint, add the Compose service with a named volume, run `docker compose exec -T postgres pg_isready` and check a real read/write. A standalone Windows `psql` client, launcher PATH change, and additional WSL distributions are optional only when needed.

## Phase 0.2, 0.3, and 0.4 verification (2026-12-17)

- **Phase 0.2 verified:** Normal-shell probes returned Node `v24.18.0`, npm `11.16.0`, Git `2.55.0.windows.2`, native Python `3.13.14` (`pip 26.3`), WSL `2.7.3.0` (`docker-desktop` Running), Docker `29.8.1` / Compose `v5.5.1` (`linux/x86_64`, exit `0`), `postgres:17` (`PostgreSQL 17.12`), and `python:3.12-slim` (`Python 3.12.16`). Snapshot free RAM was ~`1.22 GiB` of `15.23 GiB` total; monitor available memory before running heavy containers or builds.
- **Phase 0.3 & 0.4 foundation:** Reused `automl-studio/.git` (`main` synced with `origin/main` at `9cfead2`, `docs: initialize AutoML Studio documentation baseline`). Created `frontend/`, `backend/`, `tests/`, `benchmarks/`, `scripts/`, `infrastructure/`, and `.github/workflows/`. Configured `.gitignore`, `.gitattributes` (LF for source/scripts/YAML/Dockerfiles, CRLF for Windows `.ps1`/`.bat`/`.cmd`), `.editorconfig`, and Git/testing rules in [development guidelines](DEVELOPMENT_GUIDELINES.md). `PROJECT_SPEC.md` SHA-256 remains `2AE05A3B2949E161B97AD60921139876917625B4708CAF249085B1C543403079`.
- **Remaining before Phase 0.5:** Owner approval to stage/commit (and optionally push) Phase 0.3/0.4 config & doc updates; closing memory-heavy background apps if needed before Next.js/Docker work.

Cloud account eligibility, billing settings, capacity and workload feasibility remain unverified. No images were built, no benchmarks ran, and there is no live application. Native ARM64 dependency resolution and artifact-reload validation are pending. [Roadmap](DEVELOPMENT_ROADMAP.md), [deployment](DEPLOYMENT.md)
