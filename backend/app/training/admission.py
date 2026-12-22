from app.training.contracts import Admission, ExperimentConfig

WORKER_RSS_MB = 340
ARTIFACT_BYTES = 20_000_000


def assess(
    config: ExperimentConfig, columns: list[dict], rows: int, raw: int, processed: int
) -> Admission:
    by_name = {column["name"]: column for column in columns}
    target = by_name.get(config.target)
    selected = [by_name[name] for name in config.features if name in by_name]
    reasons, warnings, changes = [], [], []
    if config.profile != "lightweight":
        reasons.append("Standard and Large profiles are disabled pending independent benchmarks.")
    if config.split_strategy != "random":
        reasons.append("Temporal and group-aware splits are not supported in this phase.")
    if not 20 <= rows <= 25_000 or raw > 10_000_000 or len(columns) > 50 or processed > 40_000_000:
        reasons.append("Dataset is outside Lightweight training limits.")
    if target is None or target["distinct"] < 2 or target["missing"]:
        reasons.append("Select a nonconstant target with no missing values.")
    elif config.task == "regression" and target["type"] != "numerical":
        reasons.append("Regression requires a numerical target.")
    elif config.task == "classification" and target["distinct"] > 20:
        reasons.append("Classification supports at most 20 classes.")
    if len(selected) != len(config.features):
        reasons.append("One or more input features do not exist.")
    if any(column["type"] not in {"numerical", "categorical", "boolean"} for column in selected):
        changes.append("Exclude datetime and unsupported columns. Use temporal splits if required.")
    if any(column["identifier"] for column in selected):
        changes.append("Exclude potential identifier columns.")
    if any(column["type"] == "datetime" for column in columns):
        warnings.append(
            "Datetime detected. Confirm random evaluation is appropriate for your use case."
        )
    numeric = sum(column["type"] == "numerical" for column in selected)
    categorical = len(selected) - numeric
    width = numeric + sum(
        config.max_categories for column in selected if column["type"] != "numerical"
    )
    dense = rows * width * 8
    sparse = rows * (numeric + categorical) * 12 + (rows + 1) * 4
    matrix = sparse if config.sparse else dense
    if any(
        column["distinct"] > config.max_categories
        for column in selected
        if column["type"] != "numerical"
    ):
        warnings.append("Infrequent categories will be grouped using the approved encoding bound.")
    # Conservative allowance for imports, frame/string storage, copies, and estimator workspace.
    estimate = 210 * 1024**2 + max(raw * 5, processed * 3) + matrix * 4 + 16 * 1024**2
    if any("forest" in algorithm for algorithm in config.algorithms):
        estimate += 24 * 1024**2
    if config.strategy == "optimised":
        estimate += 24 * 1024**2
        warnings.append(
            "Cross-validation uses development rows only; trials share the time and trial budgets."
        )
        if config.trial_budget < len(config.algorithms):
            warnings.append(
                "The trial budget cannot cover every selected algorithm; selection order determines initial coverage."
            )
        if config.budget_seconds < 40:
            changes.append("Allow at least 40 seconds for cross-validation and final refitting.")
        if config.sampler == "tpe":
            warnings.append("Small trial budgets limit the evidence available to TPE.")
    if estimate > WORKER_RSS_MB * 1024**2:
        changes.append(
            "Reduce feature count or encoding width, enable sparse output, or select a smaller dataset."
        )
    return Admission(
        decision="rejected"
        if reasons
        else "modification_recommended"
        if changes
        else "accepted_with_warnings"
        if warnings
        else "accepted",
        warnings=warnings,
        reasons=reasons + changes,
        estimates={
            "rows": rows,
            "numeric_features": numeric,
            "categorical_features": categorical,
            "raw_bytes": raw,
            "processed_bytes": processed,
            "transformed_width_upper_bound": width,
            "dense_bytes": dense,
            "sparse_bytes": sparse,
            "estimated_peak_bytes": estimate,
            "worker_memory_limit_bytes": WORKER_RSS_MB * 1024**2,
            "container_memory_bytes": 512 * 1024**2,
            "container_cpu_millicores": 1500,
            "threads": 1,
            "concurrent_training": 1,
            "budget_seconds": config.budget_seconds,
        },
    )
