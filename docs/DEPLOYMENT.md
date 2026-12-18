# Deployment and feasibility

## Current CI and deployment boundary

Phase 0.9 supplies a [verification workflow](../.github/workflows/ci.yml) with lint, build, unit, and PostgreSQL checks. It uses standard Ubuntu runners and contains no deployment job or cloud credentials. After an approved push, verify hosted execution, account allowances, and repository billing limits before relying on CI. Private-repository usage depends on the plan. [GitHub Actions billing and usage](https://docs.github.com/en/actions/concepts/billing-and-usage)

For a later deployment, set the frontend’s public HTTPS API origin at build time, inject `APP_ENV=production` and an explicit CORS list in the API, and supply the runtime role’s verified-TLS database URL through the secret store. Run Alembic separately with the migration role and confirm the revision before starting a new API version. The [backend configuration](../backend/README.md#roles-and-settings) documents these guards. Cloud endpoints and native ARM64 execution still require hands-on verification.

## Candidate order

| Order | Target | Conditions |
|---|---|---|
| Primary | OCI Always Free Ampere A1 Flex, Ubuntu ARM64, target 2 OCPUs and 12 GB RAM, persistent OCI block storage, Docker Compose API and worker behind Caddy or Nginx HTTPS | Home-region capacity, signup/card verification, quota and billing review, native images and measured worker feasibility |
| Fallback 1 | AWS EC2 using eligible promotional credits | Eligibility, credits and expiry unconfirmed. Verify cost controls and a transition before credits expire |
| Fallback 2 | Render reduced-capacity public deployment | Free web service has constrained resources, sleeps and excludes free dedicated workers. Verify permitted topology and recovery at a smaller measured envelope |
| Development and testing | Local Docker Compose | Reproducibility and integration testing. Public release still requires an eligible hosted target |

Vercel is the frontend candidate subject to use eligibility. Hobby is personal and non-commercial. Keep large uploads off frontend functions. Use Supabase PostgreSQL and Auth. Use private OCI Object Storage or Supabase Storage depending on file size and verified quotas. Free LLM API and MLflow remain optional. [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Vercel function limits](https://vercel.com/docs/functions/limitations), [Supabase plans](https://supabase.com/pricing), [Render Free](https://render.com/docs/free), [AWS Free Tier](https://aws.amazon.com/free/)

## Published OCI terms and pending account checks

Oracle documentation reviewed 17 December 2026 lists 1,500 OCPU-hours and 9,000 GB-hours monthly for A1 Flex, equivalent to 2 OCPUs and 12 GB on an Always Free tenancy. It lists 200 GB of block volume storage including boot volumes and an object-storage allowance of 20 GB combined for an Always Free-only account, with 50,000 API requests monthly. Trial or paid configurations use different storage terms. Oracle documents home-region and idle reclamation constraints, and credit/debit card identity verification with possible temporary authorisation holds. Confirm the display and limits in the intended account, home-region capacity, image selection, real provisioning, and that every proposed resource remains eligible without paid billing. Account eligibility, actual card verification, provisioning and capacity remain unverified. [OCI Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [OCI signup FAQ](https://www.oracle.com/cloud/free/faq/)

## Early Oracle feasibility checkpoint 4.1

Run after the first working classification and regression pipelines and durable worker, before Phase 5. Use synthetic or eligible public fixtures. Obtain cloud authorisation separately. Capture actual output, date, region and billing plan, image digests and architectures, limits, stage timings and failure evidence.

1. Build and smoke-test both platform images, deploy the native ARM64 build and record resolved dependencies and CPU/memory limits. Confirm HTTPS and a successful sign-in by a new external user, including tenant boundaries.
2. Run real classification and regression jobs with browser-independent job state. Poll the API and exercise predictions during training. Record API responsiveness, training duration, peak process-tree RAM, container memory, CPU utilisation, and persistent disk and scratch usage.
3. Publish a private model, restart the worker and API, reload the exact version, and verify authenticated prediction. Kill an in-flight attempt and check recovery, fencing, cancellation, and one final artifact reference. Check durable result and files after container replacement. Test restore before public release.
4. Verify all resources are within confirmed free allowances, record billing configuration and headroom, and select a measured public envelope. Exercise higher profiles only as private benchmarks. If OCI cannot be provisioned or fails the gate, record the failure and evaluate the listed fallbacks.

Use migrations and health checks, a bounded connection pool, image rollback, private object retention and restore procedures. Public release requires a passing gate, security verification and an independent complete user journey. [Infrastructure](INFRASTRUCTURE_DESIGN.md), [roadmap](DEVELOPMENT_ROADMAP.md)
