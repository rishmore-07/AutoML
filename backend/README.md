# FastAPI backend

The backend is a Python 3.12 modular monolith. The app factory and lifespan are in `app/main.py`. The system routers and response models are in `app/api/v1/` and `app/schemas/`. Typed settings, request logging and error handling live in `app/core/`. The dashboard uses these routes via browser Fetch. PostgreSQL, authentication and background work are later checkpoints.

## Run locally

Run from the repository root with the Docker Linux engine active. Check port 8000 before starting. If another program is listening, choose a different host port or close that program yourself.

```powershell
Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
docker build --target runtime -t automl-studio-backend:phase06 ./backend
docker run --rm -d --name automl-studio-backend-dev -p 127.0.0.1:8000:8000 -e APP_ENV=development automl-studio-backend:phase06
docker logs -f automl-studio-backend-dev
docker stop automl-studio-backend-dev
```

The Dockerfile defaults to production settings. Set `APP_ENV=development` locally to expose Swagger and OpenAPI. To customise settings, copy `backend/.env.example` to `backend/.env` and replace `-e APP_ENV=development` in the run command with `--env-file backend/.env`. Environment files and generated artifacts are excluded from Git and the Docker build context. Binding to `127.0.0.1` keeps the local API off the network.

For dashboard integration, see the [frontend guide](../frontend/README.md). The browser uses `http://127.0.0.1:8000` for the API and opens the frontend at `http://localhost:3000`. That frontend origin is allowed by the development CORS default.

| Variable | Default in the app | Use |
|---|---|---|
| `APP_NAME` | `AutoML Studio` | Public application name |
| `APP_VERSION` | `0.1.0` | Application release version |
| `APP_ENV` | `development` | `development`, `test`, `staging` or `production` |
| `DEBUG` | `false` | Enables debug-level logging in development or test when `LOG_LEVEL` is unset |
| `LOG_LEVEL` | `INFO` unless debug logging is enabled | `DEBUG`, `INFO`, `WARNING`, `ERROR` or `CRITICAL` |
| `API_V1_PREFIX` | `/api/v1` | Base path for the v1 router |
| `CORS_ALLOWED_ORIGINS` | `["http://localhost:3000"]` in development, otherwise `[]` | JSON list of exact origins with no trailing slash. Staging and production require HTTPS |

HTTP clients receive safe error messages in every environment. Staging and production disable API docs, prohibit debug logging, and use an empty CORS allowlist unless explicit HTTPS origins are supplied. CORS allows `GET` and `X-Request-ID` for the current endpoints. Credentialed CORS is disabled.

## Endpoint examples

| Request | Response |
|---|---|
| `GET /` | `200 {"name":"AutoML Studio","api_version":"v1","documentation_url":"/docs"}`. The URL is `null` when disabled |
| `GET /health` | `200 {"status":"healthy","service":"automl-studio-api"}` |
| `GET /ready` | `200 {"status":"ready","checks":{"application":"ready"}}` after startup, or `503` before startup completes |
| `GET /api/v1/system/info` | `200 {"name":"AutoML Studio","version":"0.1.0","api_version":"v1","environment":"development","capabilities":["health","readiness","system_info"]}` |
| `GET /docs`, `GET /openapi.json` | Swagger UI and the OpenAPI schema in development and test |

Readiness checks the application lifespan. There are no configured external dependencies at this checkpoint. Browser Swagger assets are loaded from an external CDN by the default Swagger page.

The API returns `X-Request-ID` on every response. A single client ID of up to 64 letters, digits, dots, underscores or hyphens is accepted if it starts with a letter or digit. Other values are replaced by a generated ID. An unknown route returns an envelope such as the following.

```json
{"error":{"code":"NOT_FOUND","message":"Not Found","request_id":"local-123"}}
```

Validation errors may include `details` with the source and error type. Unexpected errors return a generic `500`. JSON logs record UTC time, level, request ID, method, registered path, status and duration. Parameterized paths use their route templates, and unmatched paths are masked. Logs exclude query strings, request bodies, exception messages and credentials. CORS preflight responses follow the CORS middleware policy.

## Dependencies and tests

| Runtime | Version | Development | Version |
|---|---:|---|---:|
| Python | 3.12.16 | Pytest | 9.2.0 |
| FastAPI | 0.168.2 | HTTPX | 0.29.0 |
| Uvicorn | 0.58.0 | Ruff | 0.17.8 |
| Pydantic | 2.14.4 | | |
| Pydantic Settings | 2.16.4 | | |

`requirements.txt` pins the runtime dependency graph. `requirements-dev.txt` includes that lock and pins the additional test and lint packages. Both specify PyPI wheel hashes for CPython 3.12 on Linux AMD64 and ARM64. The base image is pinned by its multi-architecture index digest. To update dependencies, resolve runtime pins in the Python 3.12 image using `pip install --dry-run --ignore-installed --only-binary=:all: --report /tmp/runtime.json` with the direct requirements. Resolve the dev graph against those runtime pins and record the SHA-256 of the supported wheels from PyPI. Rebuild both targets and run the following checks. Production images install the runtime lock only.

```powershell
docker build --target test -t automl-studio-backend:phase06-test ./backend
docker run --rm --entrypoint ruff automl-studio-backend:phase06-test check --no-cache app tests
docker run --rm --entrypoint ruff automl-studio-backend:phase06-test format --check --no-cache app tests
docker run --rm automl-studio-backend:phase06-test
```

Tests run the real FastAPI routes through the HTTPX ASGI transport. They require no database or external API. The pinned image and runtime wheel set support both Linux architectures. The local verification runs on AMD64. Native ARM64 execution remains a deployment checkpoint.
