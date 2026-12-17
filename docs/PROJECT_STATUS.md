# Project status

Architecture v1.1 is approved and checkpoints 0.1–0.8 have been verified as of 2026-12-18. The Next.js dashboard reads FastAPI and PostgreSQL readiness on `feat/database-foundation`. [Architecture](ARCHITECTURE.md), [decisions](DECISION_LOG.md)

| Checkpoint | State |
|---|---|
| Architecture v1.1 | Approved baseline documented. Validated relative links and cross-document contracts |
| Phase 0.1 | Completed (read-only inspection). Hardware, tools, WSL and local PostgreSQL/Docker status verified below |
| Phase 0.2 | Verified complete (2026-12-17). Docker Desktop WSL2 engine (`linux/x86_64`), `postgres:17` (`17.12`), `python:3.12-slim` (`3.12.16`), Node `v24.18.0`, npm `11.16.0`, Git `2.55.0.windows.2`, WSL `2.7.3.0`, and native Python `3.13.14` verified |
| Phase 0.3 & 0.4 | Completed on `main` (`d6bd75b`, local commit; not pushed). Existing repo (`automl-studio/.git`) and `origin` (`https://github.com/rishmore-07/AutoML.git`) reused; top-level directories, `.gitignore`, `.gitattributes`, `.editorconfig`, and `DEVELOPMENT_GUIDELINES.md` configured |
| Phase 0.5 | Implemented on `feat/frontend-foundation` (2026-12-18). Next.js `16.5.3` (`react@19.3.1`, TypeScript strict, Tailwind CSS `4.3.3`, `shadcn/ui`, `lucide-react`, `next-themes`), `/` landing page, `/dashboard` workspace shell, error/loading/404 boundaries, `.env.example`, and typed `src/config/env.ts` + `src/types/api.ts`. `npm run lint`, `tsc --noEmit`, `npm run build`, and `next dev` startup verified; live Chrome DevTools inspection blocked (`DevToolsActivePort` `ENOENT`) |
| Phase 0.6 | Verified locally. Runtime and test images built, Ruff checks passed, 23 tests passed, and live API and documentation requests passed |
| Phase 0.7 | Verified. Dashboard fetches real FastAPI status. Browser outage, recovery and CORS checks passed |
| Phase 0.8 | Verified. PostgreSQL persistence, Alembic lifecycle, readiness, and browser outage and recovery passed |
| Phase 0.9 | Ready for separate approval. Environment configuration and automated testing |
| Phase 0.10 and Phases 1–10 | Pending, including early OCI feasibility at Phase 4.1 |

## Workspace and integrity

The active Git checkout is `C:/Users/Nikita More/OneDrive/Desktop/AutoML/automl-studio`. Phase 0.6 branched from the frontend foundation commit `423463a` in that checkout. Keep large scratch, data and artifacts outside synced locations, and use Docker-managed PostgreSQL volumes when persistence is introduced.

`PROJECT_SPEC.md` SHA-256 before and after the documentation changes was `2AE05A3B2949E161B97AD60921139876917625B4708CAF249085B1C543403079`. [Original handoff](PROJECT_SPEC.md)

## Phase 0.1 environment snapshot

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

## Phase 0.2 planning record

1. Reuse current Node, npm, Git, VS Code, WSL and Docker Desktop. Re-run `node --version`, `npm.cmd --version`, `git --version`, `wsl --version` and `wsl --list --verbose` from a shell with normal access. Keep PowerShell policy unchanged.
2. Start the existing Docker Desktop in WSL2 Linux mode after approval. Verify `docker version`, `docker compose version` and `docker info --format '{{.OSType}}/{{.Architecture}}'`. If the engine still fails, diagnose the startup error and WSL status. Change configuration only for a demonstrated dependency and with approval. Recheck available RAM before Docker workloads.
3. Use a supported Python 3.12 Linux container for baseline parity and reuse the existing Python 3.13 for native smoke work while dependency compatibility is verified. If native work needs an environment, create it with `python -m venv` at a user-writable nonsynced path and verify it using the environment interpreter's `--version` and `-m pip --version`. A native 3.12 installation is optional and justified only by a specific parity need. Python.org identifies 3.12.10 as the last release with binary installers, so verify a maintained distribution if a native installation is required. [Python 3.12 release status](https://www.python.org/downloads/release/python-31216/)
4. Use a PostgreSQL 17 Linux image rather than a Windows service. After Docker works and image pulls are approved, verify with `docker pull postgres:17` and `docker run --rm --entrypoint postgres postgres:17 --version`. At the database checkpoint, add the Compose service with a named volume, run `docker compose exec -T postgres pg_isready` and check a real read/write. A standalone Windows `psql` client, launcher PATH change, and additional WSL distributions are optional only when needed.

## Phase 0.2, 0.3, and 0.4 verification (2026-12-17)

- **Phase 0.2 verified:** Normal-shell probes returned Node `v24.18.0`, npm `11.16.0`, Git `2.55.0.windows.2`, native Python `3.13.14` (`pip 26.3`), WSL `2.7.3.0` (`docker-desktop` Running), Docker `29.8.1` / Compose `v5.5.1` (`linux/x86_64`, exit `0`), `postgres:17` (`PostgreSQL 17.12`), and `python:3.12-slim` (`Python 3.12.16`). Snapshot free RAM was ~`1.22 GiB` of `15.23 GiB` total; monitor available memory before running heavy containers or builds.
- **Phase 0.3 & 0.4 foundation:** Reused `automl-studio/.git` (`main` synced with `origin/main` at `9cfead2`, `docs: initialize AutoML Studio documentation baseline`). Created `frontend/`, `backend/`, `tests/`, `benchmarks/`, `scripts/`, `infrastructure/`, and `.github/workflows/`. Configured `.gitignore`, `.gitattributes` (LF for source/scripts/YAML/Dockerfiles, CRLF for Windows `.ps1`/`.bat`/`.cmd`), `.editorconfig`, and Git/testing rules in [development guidelines](DEVELOPMENT_GUIDELINES.md). `PROJECT_SPEC.md` SHA-256 remains `2AE05A3B2949E161B97AD60921139876917625B4708CAF249085B1C543403079`.
- **Remaining before Phase 0.5:** Owner approval to stage/commit (and optionally push) Phase 0.3/0.4 config & doc updates; closing memory-heavy background apps if needed before Next.js/Docker work.

## Phase 0.5 verification (2026-12-18)

- **Packages installed (`frontend/package.json` + `package-lock.json` preserved):** `next@16.5.3`, `react@19.3.1`, `react-dom@19.3.1`, `lucide-react@^1.94.0`, `next-themes@^0.4.6`, `radix-ui@^1.9.0`, `class-variance-authority@^0.7.1`, `cn@^0.5.2`, `shadcn@^4.24.1`, `tw-animate-css@^1.5.0`, `tailwindcss@4.3.3`, `@tailwindcss/turbopack@4.3.3`, `typescript@^5`, `eslint@^10`, `eslint-config-next@16.5.3` (`0` npm audit vulnerabilities).
- **Checks run (`frontend/`):** `npm.cmd run lint` (exit `0`), `npx.cmd tsc --noEmit` (exit `0`), `npm.cmd run build` (exit `0`; static prerender of `/`, `/_not-found`, `/dashboard`), and `npm.cmd run dev -- --port 3000` (`Ready in 1550ms`).
- **Known limitation / unverified check:** Live browser rendering/screenshots via `chrome_devtools` could not run because Chrome remote debugging was unavailable (`DevToolsActivePort` `ENOENT`). Manual browser check or enabling Chrome remote debugging is needed to visually inspect 390 px / 768 px / 1440 px viewports and runtime theme switching.
- **Next checkpoint:** Phase 0.6 — FastAPI backend foundation and `/health` endpoint.

## Phase 0.6 verification (2026-12-18)

- **Prerequisites:** Verified the active Git root and the 0.3–0.5 commits, rebuilt the frontend with `npm.cmd run build` (exit 0), queried Docker's Linux AMD64 engine, and ran Python 3.12.16 from the cached base image.
- **Backend builds and automated checks:** Runtime and test Docker targets built (exit 0). Ruff lint and formatting checks passed (exit 0, 15 Python files). Pytest passed **23 tests** in 0.30 seconds on Python 3.12.16. `pip check` passed during both builds. The [backend guide](../backend/README.md) records exact dependency pins and local commands.
- **Live smoke:** Bound to `127.0.0.1:8000`. IPv4 curl returned `200` for `/`, `/health`, `/ready`, `/api/v1/system/info`, `/docs` and `/openapi.json`, and the expected JSON `404` for a missing route. Each request carried the expected request ID. Container health was `healthy`, the process used UID/GID `10001`, and the runtime application directory contained only `app` and the runtime lock. Logs recorded expected paths and timings with no startup errors. The first PowerShell HTTP probe did not reach the running API. IPv4 curl succeeded. The smoke container was removed.
- **Resource and ARM64 evidence:** One idle Docker snapshot was **37.59 MiB** memory and **0.24%** CPU. Both platforms were present in the pinned Python image index. Hash-checked download of all 25 locked wheels for Linux ARM64 succeeded. Runtime execution was AMD64 only.
- **Handoff:** Readiness checks the application lifecycle. PostgreSQL and frontend integration remain later checkpoints. `PROJECT_SPEC.md` retained SHA-256 `2AE05A3B2949E161B97AD60921139876917625B4708CAF249085B1C543403079`. Phase 0.7 awaits owner approval.

Cloud account eligibility, billing settings, capacity and workload feasibility remain unverified. Native ARM64 execution and artifact-reload validation are pending. [Roadmap](DEVELOPMENT_ROADMAP.md), [deployment](DEPLOYMENT.md)

## Phase 0.7 verification (2026-12-18)

- **Repository and prerequisites:** Both `423463a` (frontend) and `77c0906` (backend) are ancestors of the integration branch in the active OneDrive checkout. Node `24.18.0`, npm `11.16.0`, Docker `linux/x86_64`, both backend Docker builds, and the frontend baseline build were verified. The already-running Next.js process for this checkout on port 3000 served the updated dashboard. The project API used the free IPv4 port 8000.
- **Connectivity:** `localhost` resolved to `::1` and `127.0.0.1`. Docker published `127.0.0.1:8000`. Curl and Node Fetch returned `200` against `localhost` and IPv4. Direct IPv6 was refused. PowerShell timed out against `localhost` both with its default proxy behavior and `-NoProxy`, and worked at `127.0.0.1` with `-NoProxy`. The checks establish a reliable IPv4 URL. The earlier PowerShell failure may have other contributing factors.
- **Integration:** The browser at `http://localhost:3000/dashboard` uses native Fetch against `http://127.0.0.1:8000`. Each request has a five-second timeout. Checks run at mount and on manual refresh and are cancelled when the dashboard unmounts. The frontend validates the live API response shapes, distinguishes HTTP, network, timeout and payload errors, and shows any backend request ID.
- **Live browser:** Chrome returned `200` from `/`, `/health`, `/ready` and `/api/v1/system/info` on initial load and after restart. Refresh while FastAPI was stopped showed Unavailable and preserved the last successful check. The page remained usable and recovery restored Connected. No unhandled browser exceptions occurred. The allowed preflight returned `200` and the browser read `X-Request-ID`. A request from `http://127.0.0.1:3000` was blocked by CORS. The smoke container was removed.
- **Checks:** Frontend lint, `tsc --noEmit`, 12 Node tests and the production build exited `0`. Backend Ruff lint and formatting passed, and all 23 pytest tests passed. PostgreSQL has no readiness check yet. See the [frontend guide](../frontend/README.md) for startup and test commands.
- **Integrity:** `docs/UI_UX_DESIGN.md` retained its pre-existing unstaged content. `PROJECT_SPEC.md` retained SHA-256 `2AE05A3B2949E161B97AD60921139876917625B4708CAF249085B1C543403079`.

## Phase 0.8 verification (2026-12-18)

- **Prerequisites:** The active OneDrive checkout started on `main` at `61a5a41` with frontend and backend ancestry intact. Local Docker reported `linux/x86_64` and Compose v5.5.1. Python 3.12.16 and the PostgreSQL 17.12 image were available. The frontend and backend baseline tests passed (12 and 23). Port 8000 was free and the existing Next.js server at port 3000 served the integration.
- **Database setup and migration:** Both Compose configurations passed `config --quiet`. The local stack published FastAPI at `127.0.0.1:8000` and published no PostgreSQL port. The one-shot migration returned `0001_system_metadata (head)` from `alembic current`. `alembic history` showed `<base> -> 0001_system_metadata (head)`. The six integration tests exercised empty-schema upgrade, downgrade and reapply in a separate tmpfs database. They also verified the runtime role restrictions, CRUD, unique constraint, transaction rollback, session cleanup, and readiness under an exhausted pool.
- **Live verification:** A unique committed metadata row was retrieved after closing its session, restarting FastAPI, restarting PostgreSQL, and recreating PostgreSQL with the same `automl-studio_postgres-data` volume. The row was deleted and verified absent. During the database outage, `/health` returned `200` in 21 ms and `/ready` returned `503 DATABASE_UNAVAILABLE` in 2,014 ms. After PostgreSQL returned, `/ready` responded `200` in 31 ms. The API start time remained unchanged during outage and recovery. Chrome displayed Database ready, Database unavailable with Healthy liveness, and Database ready again after refresh.
- **Resources:** PostgreSQL reached Compose health in 5.727 s and the migration command took 4.095 s including the one-shot container. Normal readiness took 98 ms. A single idle sample showed PostgreSQL at 19.04 MiB and 0.06% CPU, and FastAPI at 59.27 MiB and 0.22% CPU (78.31 MiB combined). The volume used 47 MiB by `du -sm`. These are local observations, not capacity guarantees.
- **Regression:** Both backend Docker images built and `pip check` passed. Ruff lint and format passed (27 Python files), 23 backend unit tests and six PostgreSQL integration tests passed, and all 13 frontend tests passed. Frontend ESLint, TypeScript, and the production build passed. Hash-checked download of the full runtime and test lock for ARM64 passed. Native ARM64 execution remains pending.
- **Cleanup and handoff:** The synthetic rows and disposable test containers were removed. The new local Compose services were stopped and the development volume was retained. Generated development credentials are stored outside OneDrive and were excluded from Git. Both protected documents retained their original hashes. See the [backend guide](../backend/README.md) for startup, migration, and isolation commands.
