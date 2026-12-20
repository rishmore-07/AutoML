"""Bounded, supervised tabular data processing. No fitted ML transformations."""

import csv
import json
import math
import re
import sys
from pathlib import Path
from time import perf_counter


class DatasetError(Exception):
    pass


def identifier(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def literal(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def validate_csv(raw: Path, normalized: Path, limits: dict) -> tuple[list[str], int]:
    csv.field_size_limit(limits["field_chars"])
    with raw.open("rb") as source:
        prefix = source.read(8)
    if prefix.startswith(
        (
            b"PK\x03\x04",
            b"\x1f\x8b",
            b"BZh",
            b"\xfd7zXZ\x00",
            b"7z\xbc\xaf\x27\x1c",
            b"\x7fELF",
            b"%PDF-",
        )
    ):
        raise DatasetError("Compressed archives and non-CSV binary formats are unsupported.")
    try:
        with (
            raw.open(encoding="utf-8-sig", newline="") as source,
            normalized.open("w", encoding="utf-8", newline="") as destination,
        ):
            reader = csv.reader(source, strict=True)
            writer = csv.writer(destination, lineterminator="\r\n")
            header = next(reader, None)
            if not header:
                raise DatasetError("The CSV is empty or lacks a header.")
            if len(header) > limits["columns"]:
                raise DatasetError("The CSV exceeds the configured column limit.")
            if any(
                not name.strip() or len(name) > 128 or re.search(r"[\x00-\x1f\x7f]", name)
                for name in header
            ):
                raise DatasetError(
                    "Column names must be nonempty, printable and at most 128 characters."
                )
            if len({name.casefold() for name in header}) != len(header):
                raise DatasetError("The CSV contains duplicate column names.")
            writer.writerow(header)
            rows = 0
            for row in reader:
                rows += 1
                if rows > limits["rows"]:
                    raise DatasetError("The CSV exceeds the configured row limit.")
                if len(row) != len(header):
                    raise DatasetError("A CSV record has an inconsistent number of fields.")
                if sum(map(len, row)) > limits["row_chars"]:
                    raise DatasetError("A CSV record exceeds the configured length limit.")
                if any(re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", field) for field in row):
                    raise DatasetError("Unexpected binary or control characters in CSV data.")
                writer.writerow(row)
            if rows == 0:
                raise DatasetError("The CSV must contain at least one data record.")
            return header, rows
    except UnicodeDecodeError as exc:
        raise DatasetError("Only valid UTF-8 CSV files are supported.") from exc
    except csv.Error as exc:
        raise DatasetError(
            "Malformed CSV quoting or a field exceeds the configured length limit."
        ) from exc


def connect(directory: Path, limits: dict):
    import duckdb

    con = duckdb.connect(
        config={
            "threads": "1",
            "memory_limit": f"{limits['memory_mb']}MB",
            "max_temp_directory_size": f"{limits['scratch_mb']}MB",
            "temp_directory": str(directory / "spill"),
            "preserve_insertion_order": "true",
        }
    )
    return con


def infer_column(con, name: str) -> tuple[str, str]:
    col = identifier(name)
    nonmissing, boolean, numeric, leading_zero, dates = con.execute(f"""
        SELECT count({col}), count(*) FILTER (WHERE lower({col}) IN ('true','false')),
        count(*) FILTER (WHERE try_cast({col} AS DOUBLE) IS NOT NULL AND isfinite(try_cast({col} AS DOUBLE))),
        count(*) FILTER (WHERE regexp_matches({col}, '^[+-]?0[0-9]+$')),
        count(*) FILTER (WHERE regexp_matches({col}, '^\\d{{4}}-\\d{{2}}-\\d{{2}}($|[ T])') AND try_cast({col} AS TIMESTAMP) IS NOT NULL)
        FROM input_data
    """).fetchone()
    if nonmissing and boolean == nonmissing:
        return "boolean", f"CAST({col} AS BOOLEAN)"
    if nonmissing and numeric == nonmissing and not leading_zero:
        return "numerical", f"CAST({col} AS DOUBLE)"
    if nonmissing and dates == nonmissing:
        return "datetime", f"CAST({col} AS TIMESTAMP)"
    return "categorical", col


def ingest(directory: Path, limits: dict) -> dict:
    raw, normalized, parquet = (
        directory / name for name in ("raw.csv", "normalized.csv", "data.parquet")
    )
    started = perf_counter()
    try:
        headers, rows = validate_csv(raw, normalized, limits)
        validation_seconds = perf_counter() - started
        with connect(directory, limits) as con:
            # Explicitly preserve strings until every nonempty value passes type inference.
            con.execute(
                f"CREATE VIEW input_data AS SELECT * FROM read_csv({literal(str(normalized))}, header=true, delim=',', quote='\"', escape='\"', all_varchar=true, nullstr='', strict_mode=true, sample_size=-1)"
            )
            if con.execute("SELECT count(*) FROM input_data").fetchone()[0] != rows:
                raise DatasetError("Analytical CSV parsing produced inconsistent dimensions.")
            actual = [item[0] for item in con.execute("DESCRIBE input_data").fetchall()]
            if actual != headers:
                raise DatasetError("The CSV headers cannot be represented without alteration.")
            columns, expressions = [], []
            for name in headers:
                kind, expression = infer_column(con, name)
                columns.append(
                    {
                        "name": name,
                        "type": kind,
                        "conversion": "all nonempty values validated"
                        if kind != "categorical"
                        else "original text preserved",
                    }
                )
                expressions.append(f"{expression} AS {identifier(name)}")
            con.execute(
                f"COPY (SELECT {', '.join(expressions)} FROM input_data) TO {literal(str(parquet))} (FORMAT PARQUET, COMPRESSION ZSTD)"
            )
        if parquet.stat().st_size > limits["parquet_bytes"]:
            raise DatasetError("The processed artifact exceeds the configured size limit.")
        return {
            "row_count": rows,
            "column_count": len(columns),
            "columns": columns,
            "processed_bytes": parquet.stat().st_size,
            "validation_seconds": round(validation_seconds, 4),
            "conversion_seconds": round(perf_counter() - started - validation_seconds, 4),
            "scratch_bytes": normalized.stat().st_size,
        }
    finally:
        normalized.unlink(missing_ok=True)


def data_view(con, directory: Path) -> None:
    con.execute(
        f"CREATE VIEW data AS SELECT * FROM read_parquet({literal(str(directory / 'data.parquet'))})"
    )


def json_value(value):
    if value is None or isinstance(value, (str, bool, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    return str(value)


def preview(directory: Path, limits: dict, offset: int, count: int) -> dict:
    with connect(directory, limits) as con:
        data_view(con, directory)
        result = con.execute("SELECT * FROM data LIMIT ? OFFSET ?", [count, offset])
        columns = [item[0] for item in result.description]
        return {
            "columns": columns,
            "rows": [[json_value(value) for value in row] for row in result.fetchall()],
            "offset": offset,
            "limit": count,
        }


def numeric_statistics(con, column: str, limits: dict) -> dict:
    values = con.execute(
        f"SELECT min({column}), max({column}), avg({column}), median({column}), stddev_samp({column}), approx_quantile({column}, 0.25), approx_quantile({column}, 0.75) FROM data"
    ).fetchone()
    lo, hi, mean, median, std, q1, q3 = values
    histogram = []
    if lo is not None and hi is not None:
        bins = limits["histogram_bins"]
        if lo == hi:
            histogram = [
                {
                    "label": f"{lo:g}",
                    "value": con.execute(f"SELECT count({column}) FROM data").fetchone()[0],
                }
            ]
        elif math.isfinite(hi - lo):
            counts = dict(
                con.execute(
                    f"SELECT least(?, floor(({column} - ?) / ? * ?)::INTEGER), count(*) FROM data WHERE {column} IS NOT NULL GROUP BY 1",
                    [bins - 1, lo, hi - lo, bins],
                ).fetchall()
            )
            histogram = [
                {
                    "label": f"{lo + (hi - lo) * i / bins:.4g}–{lo + (hi - lo) * (i + 1) / bins:.4g}",
                    "value": counts.get(i, 0),
                }
                for i in range(bins)
            ]
    outliers = 0
    if q1 is not None and q3 is not None and math.isfinite(q3 - q1):
        outliers = con.execute(
            f"SELECT count(*) FROM data WHERE {column} < ? OR {column} > ?",
            [q1 - 1.5 * (q3 - q1), q3 + 1.5 * (q3 - q1)],
        ).fetchone()[0]
    return {
        "min": json_value(lo),
        "max": json_value(hi),
        "mean": json_value(mean),
        "median": json_value(median),
        "std": json_value(std),
        "q1": json_value(q1),
        "q3": json_value(q3),
        "histogram": histogram,
        "potential_outliers": outliers,
        "quantiles_kind": "approximate",
        "summary_kind": "exact",
    }


def recommend_target(column: dict, rows: int) -> dict:
    distinct, missing, kind = column["distinct"], column["missing"], column["type"]
    warnings = []
    if missing:
        warnings.append("Target has missing values; review eligible rows before training.")
    task = None
    if distinct < 2:
        warnings.append("Constant or empty targets are unsupported.")
    elif column["identifier"] or kind == "datetime":
        warnings.append("Identifier-like or datetime target is ambiguous or unsuitable.")
    elif kind in {"categorical", "boolean"} and distinct <= 20:
        task = "classification"
    elif kind == "numerical":
        if distinct <= 20:
            warnings.append("Low-cardinality numeric target is ambiguous; confirm its meaning.")
        else:
            task = "regression"
    else:
        warnings.append("High-cardinality categorical target needs review.")
    distribution = (
        column.get("categories", [])
        if task == "classification" or distinct <= 20
        else column.get("numerical", {}).get("histogram", [])
    )
    if distribution and distinct <= 20 and len(distribution) == distinct:
        smallest = min(point["value"] for point in distribution)
        if smallest / max(1, rows - missing) < 0.1:
            warnings.append(
                "Potential class imbalance: smallest listed class is under 10% of observed targets."
            )
    elif distinct <= 20 and distribution and len(distribution) < distinct:
        warnings.append(
            "Only the most frequent categories are shown; the chart does not cover every target class."
        )
    return {
        "recommended_task": task,
        "missing": missing,
        "distinct": distinct,
        "type": kind,
        "distribution": distribution,
        "warnings": warnings,
        "supported": distinct >= 2
        and kind != "datetime"
        and not column["identifier"]
        and (kind == "numerical" or distinct <= 20),
    }


def resource_estimate(columns: list[dict], rows: int, raw_size: int) -> dict:
    numeric = sum(c["type"] == "numerical" for c in columns)
    width = sum(
        c["distinct"] if c["type"] == "categorical" else 1 for c in columns if not c["identifier"]
    )
    dense_bytes = rows * width * 8
    sparse_bytes = rows * (len(columns) * 12 + 4)
    warnings = []
    missing_cells = sum(c["missing"] for c in columns)
    if missing_cells:
        warnings.append(
            "Missing feature values require a preprocessing strategy and may add memory overhead."
        )
    if dense_bytes > 64_000_000:
        warnings.append(
            "Potential one-hot expansion exceeds the provisional 64 MB dense matrix envelope."
        )
    if any(c["distinct"] > 100 for c in columns if c["type"] == "categorical"):
        warnings.append(
            "High categorical cardinality may require bounded encoding or sparse representation."
        )
    return {
        "profile": "lightweight",
        "raw_bytes": raw_size,
        "estimated_width": width,
        "missing_cells": missing_cells,
        "numeric_columns": numeric,
        "categorical_columns": sum(c["type"] == "categorical" for c in columns),
        "dense_bytes": dense_bytes,
        "sparse_bytes": sparse_bytes,
        "warnings": warnings,
        "kind": "approximate",
        "assumptions": "One-hot categories plus one value for other columns, identifiers excluded, 8-byte dense values. Sparse estimate assumes at most one nonzero per original field. Model fitting, splits, copies and overhead require additional memory.",
    }


def profile(directory: Path, limits: dict, metadata: dict) -> dict:
    started = perf_counter()
    rows, raw_size = metadata["rows"], metadata["size_bytes"]
    columns, warnings = [], []
    with connect(directory, limits) as con:
        data_view(con, directory)
        duplicates = (
            rows - con.execute("SELECT count(*) FROM (SELECT DISTINCT * FROM data)").fetchone()[0]
        )
        for item in metadata["columns"]:
            name, kind = item["name"], item["type"]
            col = identifier(name)
            nonmissing, distinct = con.execute(
                f"SELECT count({col}), count(DISTINCT {col}) FROM data"
            ).fetchone()
            missing = rows - nonmissing
            is_identifier = bool(
                distinct
                and distinct == nonmissing
                and nonmissing >= 10
                and (kind == "categorical" or re.search(r"(^id$|_id$|^id_)", name, re.I))
            )
            result = {
                **item,
                "missing": missing,
                "missing_percentage": round(missing * 100 / rows, 4),
                "distinct": distinct,
                "kind": "exact",
                "constant": distinct <= 1,
                "identifier": is_identifier,
            }
            # Categories and representative values are bounded; long labels are truncated in displayed profile only.
            if kind != "numerical" or distinct <= 20:
                groups = con.execute(
                    f"SELECT {col}, count(*) AS n FROM data WHERE {col} IS NOT NULL GROUP BY {col} ORDER BY n DESC, {col} LIMIT ?",
                    [limits["categories"]],
                ).fetchall()
                result["categories"] = [
                    {
                        "label": str(json_value(value))[:160],
                        "value": count,
                        "proportion": count / max(1, nonmissing),
                    }
                    for value, count in groups
                ]
                result["rare_categories"] = con.execute(
                    f"SELECT count(*) FROM (SELECT {col}, count(*) n FROM data WHERE {col} IS NOT NULL GROUP BY {col} HAVING count(*) <= 2)"
                ).fetchone()[0]
            if kind == "numerical":
                result["numerical"] = numeric_statistics(con, col, limits)
            if result["constant"]:
                warnings.append({"column": name, "message": "Constant or entirely missing column."})
            if is_identifier:
                warnings.append(
                    {
                        "column": name,
                        "message": "Potential identifier; exclude from features unless justified.",
                    }
                )
            if kind == "categorical" and distinct > 100:
                warnings.append(
                    {
                        "column": name,
                        "message": "High categorical cardinality; consider bounded encoding.",
                    }
                )
            if missing:
                warnings.append(
                    {
                        "column": name,
                        "message": "Missing values require an explicit preprocessing decision.",
                    }
                )
            columns.append(result)
        names = [c["name"] for c in columns if c["type"] == "numerical"][
            : limits["correlation_width"]
        ]
        matrix = []
        for first in names:
            values = con.execute(
                "SELECT "
                + ",".join(f"corr({identifier(first)}, {identifier(second)})" for second in names)
                + " FROM data"
            ).fetchone()
            matrix.append([json_value(value) for value in values])
        for i, first in enumerate(names):
            for j, second in enumerate(names[:i]):
                if matrix[i][j] is not None and abs(matrix[i][j]) > 0.9999:
                    warnings.append(
                        {
                            "column": first,
                            "message": f"Near-perfect correlation with {second}; inspect duplicate features or potential leakage.",
                        }
                    )
    if duplicates:
        warnings.append(
            {"column": None, "message": "Duplicate rows detected; review before splitting data."}
        )
    return {
        "rows": rows,
        "column_count": len(columns),
        "raw_bytes": raw_size,
        "processed_bytes": metadata["processed_bytes"],
        "missing_cells": sum(c["missing"] for c in columns),
        "duplicate_rows": duplicates,
        "counts_kind": "exact",
        "columns": columns,
        "type_counts": {
            kind: sum(c["type"] == kind for c in columns)
            for kind in ("numerical", "categorical", "boolean", "datetime")
        },
        "correlations": {
            "features": names,
            "values": matrix,
            "kind": "exact",
            "width_limit": limits["correlation_width"],
        },
        "warnings": warnings,
        "resource_estimates": resource_estimate(columns, rows, raw_size),
        "sampling": {"strategy": "full validated dataset", "rows": rows, "seed": None},
        "profile_seconds": round(perf_counter() - started, 4),
    }


def main() -> None:
    # The OS file limit and subprocess deadline supplement DuckDB's memory/spill settings.
    import resource

    import duckdb

    request = json.load(sys.stdin)
    directory = Path(request["directory"])
    limits = request["limits"]
    cap = max(limits["parquet_bytes"], limits["scratch_mb"] * 1_000_000)
    resource.setrlimit(resource.RLIMIT_FSIZE, (cap, cap))
    try:
        operation = request["operation"]
        if operation == "ingest":
            result = ingest(directory, limits)
        elif operation == "profile":
            result = profile(directory, limits, request["metadata"])
        elif operation == "preview":
            result = preview(directory, limits, request["offset"], request["count"])
        else:
            raise DatasetError("Unsupported operation.")
        result["peak_rss_kib"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        print(json.dumps({"result": result}, allow_nan=False))
    except DatasetError as exc:
        print(json.dumps({"error": str(exc)}))
    except (duckdb.Error, OSError, ValueError, OverflowError):
        print(
            json.dumps(
                {"error": "Dataset processing failed within the current data and resource limits."}
            )
        )
    finally:
        spill = directory / "spill"
        if spill.exists():
            from shutil import rmtree

            rmtree(spill, ignore_errors=True)


if __name__ == "__main__":
    main()
