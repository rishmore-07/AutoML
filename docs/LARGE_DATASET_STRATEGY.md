# Large dataset strategy

## Implemented Phase 2 intake

Authenticated raw CSV bodies stream into generated UUID directories on a private engine-managed volume. Validation uses Python's strict CSV reader with UTF-8/BOM support, exact case-insensitive header uniqueness, bounded header/field/record lengths and exact dimensions. The accepted original remains intact; a temporary normalized CSV is removed after conversion. DuckDB initially reads strings, converts only columns whose nonempty values consistently satisfy numeric, boolean or ISO datetime checks, and preserves other values as text. Empty fields are treated as missing. The Parquet artifact is compressed and size-capped.

Profiling reads Parquet in a supervised subprocess. Exact row, missing, distinct and duplicate counts, numeric summaries, category counts, bounded histograms, approximate quartiles, numerical correlations and heuristic quality findings are persisted. Category labels and preview cells are bounded. Correlations use at most ten numeric fields by default. Profile sampling metadata records a full scan within the enabled envelope. Target recommendations are derived from the persisted profile and confirmation is explicit. Resource estimates document dense/sparse assumptions and exclude the confirmed target when recalculated.

The enabled intake ceiling is 10 decimal MB, 25,000 rows, 50 total columns, 8,192 characters per field and 65,536 field characters per record. A smaller configured ceiling may apply. The processing request can still be rejected if its duration, Parquet, scratch or memory bounds are exceeded. No Standard/Large enablement is implied.

The [resource profiles](RESOURCE_MANAGEMENT.md) define benchmark envelopes for Lightweight, Standard and Large. Validate provider-specific request, object, transfer, and project storage limits independently from application quotas. Standard and Large require benchmark approval before public exposure.

- Stream and validate CSV by bytes and records, including field widths, malformed rows, encoding, headers and dimensions. Stage at generated private keys, reserve quota as data arrives, verify checksums and expire incomplete uploads.
- Store validated data as Parquet. Use DuckDB projection and bounded chunk processing, configured thread, memory and spill limits, and an outer process budget. Count rows and missingness exactly where practical. Label approximate or sampled cardinalities, quantiles, and duplicate estimates. Model-affecting statistics come only from permitted training data.
- Admission accounts for CPU, RAM, scratch space, categorical cardinality, transformed width, representation and artifact limits. A dataset that can be stored or profiled may still exceed training capacity or the time budget.
- The larger profiles may require direct signed multipart or resumable upload to a capable private adapter. Verify completion size, content and ownership before publication. Supabase Free advertises a 50 MB maximum per file, so the 100 MB and 500 MB benchmarks require an alternate backend or a later verified design. Keep upload paths independent of the frontend host's request body cap. [Supabase file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
- Split before representative training-only sampling. Record seed, policy, actual row counts and evaluation partition coverage. Incremental training requires a compatible estimator and preprocessing path. Persist only bounded artifacts.

Benchmark intake, profiling and training separately on the same deployment profile. Include wide, sparse, imbalanced and high-cardinality fixtures. [Benchmarking](BENCHMARKING_STRATEGY.md)
