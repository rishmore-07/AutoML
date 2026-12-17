# Infrastructure design

## Target topology

OCI Always Free Ampere A1 Flex on Ubuntu Linux ARM64 is the approved preference. Target 2 OCPUs and 12 GB RAM subject to eligibility, home-region capacity and provisioning. Run Docker Compose with Caddy or Nginx for HTTPS, separate API and training worker containers, and optional MLflow after resource measurements. Only the reverse proxy needs a public application listener. Give the API and worker independent CPU and memory limits, and reserve host and inference headroom.

Vercel is a Next.js candidate subject to plan eligibility. Use Supabase PostgreSQL for the authoritative state and queue and Supabase Auth for identity and OAuth. Use a private OCI Object Storage or Supabase Storage adapter. Place necessary persistent local state on persistent OCI block volumes and limit scratch use. Database and object storage hold authoritative state outside disposable containers. [Deployment evidence](DEPLOYMENT.md)

## Portability and verification

Local Compose runs PostgreSQL 17 on an internal network with an engine-managed named data volume and publishes only the API on `127.0.0.1:8000`. Credentials are stored outside OneDrive. A one-shot migration service uses its own role. Future managed PostgreSQL requires verified TLS, provider-specific connection settings and separately provisioned privileges. [Local database setup](../backend/README.md)

- Build `linux/amd64` and `linux/arm64` images with Docker Buildx and publish a multi-platform manifest through GitHub Actions. Pin runtime image and dependency versions after checking availability on both architectures. Verify core and optional extras separately on real ARM64 before the cloud checkpoint passes. Emulation can check image smoke paths. Measure training on native ARM64. [Docker multi-platform builds](https://docs.docker.com/build/building/multi-platform/)
- Verify binary wheels or tested builds for NumPy, SciPy, Pandas, scikit-learn, DuckDB, database driver, SHAP and its dependencies, and optional XGBoost and Parquet tooling. Confirm the base-image libc, OpenMP/BLAS behaviour, and Python ABI. Check Node and Playwright artifacts per architecture where they run. Version pins and the complete dependency resolution are pending.
- Configure database URLs, TLS, pool bounds, auth issuer and keys, object storage endpoint and bucket, proxy origins, and resource limits via environment and secrets. Verify a bounded PostgreSQL connection path from the host, including IPv4/session-pooler compatibility if direct connectivity is unavailable. Keep OCI calls in adapters or deployment configuration. [Supabase PostgreSQL connectivity](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Record model checksum, serialization format, schema, Python and library versions, image digest, platform and build provenance. Verify compatibility and perform a reload and prediction parity check before deployment or migration. Retrain under the destination runtime when compatibility cannot be demonstrated. Treat serialized Python model files as trusted executable artifacts.
- Back up PostgreSQL using approved logical exports and test restore. Preserve a consistent private artifact inventory with checksums, block-volume data and proxy state as required. Plan migrations with schema ordering, checksummed object transfer, a restore drill and rollback to the prior application image when compatible. Keep backups within verified quotas and retention. Use idempotent staging and publish model/deployment references after validation.

## Published ARM64 package evidence

Package indexes show example Linux ARM64 wheels for CPython 3.12 in [scikit-learn](https://pypi.org/project/scikit-learn/#files), [DuckDB](https://pypi.org/project/duckdb/2.0.0/#files), and [SHAP](https://pypi.org/project/shap/#files), and a Linux ARM64 Python wheel for [XGBoost](https://pypi.org/project/xgboost/#files). These are upstream availability checks. A complete compatible set of pinned wheels, the transitive dependencies, native image execution, and artifact portability remain to be verified.
