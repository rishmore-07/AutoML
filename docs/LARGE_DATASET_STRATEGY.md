# Large dataset strategy

The [resource profiles](RESOURCE_MANAGEMENT.md) define benchmark envelopes for Lightweight, Standard and Large. Validate provider-specific request, object, transfer, and project storage limits independently from application quotas. Standard and Large require benchmark approval before public exposure.

- Stream and validate CSV by bytes and records, including field widths, malformed rows, encoding, headers and dimensions. Stage at generated private keys, reserve quota as data arrives, verify checksums and expire incomplete uploads.
- Store validated data as Parquet. Use DuckDB projection and bounded chunk processing, configured thread, memory and spill limits, and an outer process budget. Count rows and missingness exactly where practical. Label approximate or sampled cardinalities, quantiles, and duplicate estimates. Model-affecting statistics come only from permitted training data.
- Admission accounts for CPU, RAM, scratch space, categorical cardinality, transformed width, representation and artifact limits. A dataset that can be stored or profiled may still exceed training capacity or the time budget.
- The larger profiles may require direct signed multipart or resumable upload to a capable private adapter. Verify completion size, content and ownership before publication. Supabase Free advertises a 50 MB maximum per file, so the 100 MB and 500 MB benchmarks require an alternate backend or a later verified design. Keep upload paths independent of the frontend host's request body cap. [Supabase file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
- Split before representative training-only sampling. Record seed, policy, actual row counts and evaluation partition coverage. Incremental training requires a compatible estimator and preprocessing path. Persist only bounded artifacts.

Benchmark intake, profiling and training separately on the same deployment profile. Include wide, sparse, imbalanced and high-cardinality fixtures. [Benchmarking](BENCHMARKING_STRATEGY.md)
