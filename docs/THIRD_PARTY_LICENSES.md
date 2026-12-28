# Third-party licenses

This register records reviewed upstream license declarations. Links identify upstream repositories or official license text. Exact shipped versions, transitive licenses, and release notices are pending.

| Scope | Reviewed license and upstream |
|---|---|
| Reference and benchmark projects | MIT for [FLAML](https://github.com/microsoft/FLAML/blob/main/LICENSE), [PyCaret](https://github.com/pycaret/pycaret/blob/master/LICENSE), and [MLJAR Supervised](https://github.com/mljar/mljar-supervised/blob/master/LICENSE). BSD-3-Clause for [auto-sklearn](https://github.com/automl/auto-sklearn/blob/master/LICENSE.txt). Apache-2.0 for [AutoGluon](https://github.com/autogluon/autogluon/blob/master/LICENSE) with [NOTICE](https://github.com/autogluon/autogluon/blob/master/NOTICE), and [H2O-3](https://github.com/h2oai/h2o-3/blob/master/LICENSE) |
| Frontend and browser tests | MIT for [Next.js](https://github.com/vercel/next.js/blob/canary/license.md), [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss/blob/main/LICENSE), [shadcn/ui](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md) and [Recharts](https://github.com/recharts/recharts/blob/main/LICENSE). Apache-2.0 for [TypeScript](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt) and [Playwright](https://github.com/microsoft/playwright/blob/main/LICENSE). [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) has an ISC project license and notices for portions with other terms |
| API, database and testing | MIT for [FastAPI](https://github.com/fastapi/fastapi/blob/master/LICENSE), [Pydantic](https://github.com/pydantic/pydantic/blob/main/LICENSE), [SQLAlchemy](https://github.com/sqlalchemy/sqlalchemy/blob/main/LICENSE), [Alembic](https://github.com/sqlalchemy/alembic/blob/main/LICENSE) and [Pytest](https://github.com/pytest-dev/pytest/blob/main/LICENSE). [PostgreSQL License](https://www.postgresql.org/about/licence/) for PostgreSQL |
| Data, ML and optional integrations | MIT for [DuckDB](https://github.com/duckdb/duckdb/blob/main/LICENSE), [Optuna](https://github.com/optuna/optuna/blob/master/LICENSE), [SHAP](https://github.com/shap/shap/blob/master/LICENSE) and [LangGraph](https://github.com/langchain-ai/langgraph/blob/main/LICENSE). BSD-3-Clause for [scikit-learn](https://github.com/scikit-learn/scikit-learn/blob/main/COPYING), [Pandas](https://github.com/pandas-dev/pandas/blob/main/LICENSE) and [NumPy](https://github.com/numpy/numpy/blob/main/LICENSE.txt). Apache-2.0 for [MLflow](https://github.com/mlflow/mlflow/blob/master/LICENSE.txt), [Evidently](https://github.com/evidentlyai/evidently/blob/main/LICENSE) and optional [XGBoost](https://github.com/dmlc/xgboost/blob/master/LICENSE) |

For distribution, keep applicable license and copyright notices. Preserve BSD conditions and disclaimers, including its endorsement condition. For Apache-2.0 distributions include the license, retain required notices, identify modified files, and include applicable `NOTICE` content. Check copied component and icon provenance and include any additional notices in the shipping package. Keep competitor packages out of production dependencies.

Phase 0.9 locks Playwright `1.66.0` as a frontend development dependency. The smoke test launches an installed browser and the repository does not distribute the browser.

Phase 2 pins `@supabase/supabase-js 2.120.1` (MIT), `duckdb 2.0.1` (MIT), `numpy 2.5.5` (BSD-3-Clause with additional bundled 0BSD, MIT, Zlib and CC0-1.0 declarations), `pandas 3.1.2` (BSD-3-Clause), `PyJWT 2.15.1` (MIT), and `cryptography 51.0.1` (Apache-2.0 OR BSD-3-Clause). These declarations were checked against installed package metadata. DuckDB reads and writes Parquet natively, so a separate PyArrow runtime is unnecessary. Transitive locked additions include CFFI (MIT-0), pycparser (BSD-3-Clause), python-dateutil (BSD-3-Clause) and tzdata. Package-specific license files and bundled notices must be retained for release. [Supabase SDK](https://github.com/supabase/supabase-js/blob/master/LICENSE), [PyJWT](https://github.com/jpadilla/pyjwt/blob/master/LICENSE), [cryptography](https://github.com/pyca/cryptography/blob/main/LICENSE)

Pending verification covers locked dependencies and the final SBOM, native wheels and bundled libraries, solver and database driver, any separate Parquet package, Auth/Storage and LLM SDKs if selected, reverse proxy and base images, benchmark datasets, and provider service terms. Docker Desktop entitlement and hosted service terms are distinct from project package licenses.

## Phase 3 ML runtime

Installed wheel metadata confirms scikit-learn 1.10.0, Joblib 1.6.0, Threadpoolctl 3.8.0 and Cloudpickle 3.1.3 (BSD-3-Clause), Narwhals 2.31.0 (MIT) and SciPy 1.18.1 (BSD-3-Clause with bundled OpenBLAS, LAPACK, GCC runtime exception and libquadmath notices). Preserve the shipped wheel notices for distribution. The benchmark accesses the Iris and Diabetes examples already supplied by scikit-learn; no independently sourced or copied dataset files are checked in. See [scikit-learn bundled datasets](https://scikit-learn.org/stable/datasets/toy_dataset.html) and [SciPy licensing](https://github.com/scipy/scipy/blob/main/LICENSE.txt).

Phase 4 reuses all pinned Python and frontend packages. PostgreSQL, Linux process management and the standard library implement the scheduler and supervisor. The optional hosted proxy template refers to Caddy (Apache-2.0). Its selected image digest and distribution notices remain part of authorized hosted verification. [Caddy license](https://github.com/caddyserver/caddy/blob/master/LICENSE)

## Phase 5 locked additions

Optuna 5.1.0 and SHAP 0.54.1 declare MIT licenses, as do Colorlog 6.12.0, PyYAML 6.0.5 and Slicer 0.0.8. Packaging 26.4 declares Apache-2.0 OR BSD-2-Clause. tqdm 4.70.2 declares MPL-2.0 AND MIT. The isolated benchmark image uses FLAML 2.8.0 and LightGBM 4.7.0 (MIT), XGBoost CPU 2.1.4 (Apache-2.0) and Debian libgomp1 14.2.0-19. Retain wheel and operating-system distribution notices, applicable source obligations and the final release SBOM. [Slicer](https://pypi.org/project/slicer/0.0.8/), [LightGBM](https://github.com/lightgbm-org/LightGBM/blob/main/LICENSE), [FLAML notices](https://github.com/microsoft/FLAML/blob/main/NOTICE.md).

The installer lock pins pip 26.3.1 (MIT with bundled dependency notices), addressing advisory findings for the base image's previous installer.

## Phase 6 locked additions

The backend agent lock includes the following wheel metadata. Preserve applicable notices for distribution. Gemini is an optional external service reached through HTTPX.

| Package | Version | Declared licence |
|---|---|---|
| langgraph | 1.3.6 | MIT |
| langchain-core | 1.9.7 | MIT |
| langgraph-checkpoint | 4.4.2 | MIT |
| langgraph-prebuilt | 1.2.0 | MIT |
| langgraph-sdk | 0.4.17 | MIT |
| langsmith | 0.18.3 | MIT |
| distro | 1.9.0 | Apache License, Version 2.0 |
| httpx2 | 2.18.2 | BSD-3-Clause |
| httpcore2 | 2.18.2 | BSD-3-Clause |
| uuid_utils | 1.3.0 | BSD-3-Clause |
| certifi | 2026.11.20 | MPL-2.0 |
| httpx | 0.29.0 | BSD-3-Clause |
| httpcore | 1.0.9 | BSD-3-Clause |
| jsonpatch | 1.49 | BSD-3-Clause |
| jsonpointer | 3.13 | BSD-3-Clause |
| langchain-protocol | 0.0.22 | MIT |
| meteorjson | 3.13.0 | MPL-2.0 AND (Apache-2.0 OR MIT) |
| ormsgpack | 1.13.1 | Apache-2.0 OR MIT |
| requests | 2.34.2 | Apache-2.0 |
| charset-normalizer | 3.5.3 | MIT |
| urllib3 | 2.8.1 | MIT |
| requests-toolbelt | 1.0.0 | Apache 2.0 |
| tenacity | 9.2.1 | Apache-2.0 |
| truststore | 0.10.5 | MIT |
| websockets | 17.4 | BSD-3-Clause |
| xxhash | 4.1.0 | BSD-2-Clause |
| zstandard | 0.26.0 | BSD-3-Clause |
| sniffio | 1.3.1 | MIT OR Apache-2.0 |
