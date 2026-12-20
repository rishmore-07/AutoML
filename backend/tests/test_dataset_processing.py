from pathlib import Path

import pytest

from app.core.config import Settings
from app.dataset_processing import (
    DatasetError,
    ingest,
    preview,
    profile,
    recommend_target,
    validate_csv,
)
from app.dataset_service import processing_limits


@pytest.fixture
def limits():
    return processing_limits(Settings(_env_file=None, app_env="test"))


@pytest.mark.parametrize(
    "content",
    [b"", b"a,b\n", b"a,A\n1,2\n", b"a,b\n1\n", b'a,b\n",1\n', b"a,b\n1,\xff\n", b"a,b\n1,\x00\n"],
)
def test_rejects_invalid_csv(tmp_path, limits, content):
    raw = tmp_path / "raw.csv"
    raw.write_bytes(content)
    with pytest.raises(DatasetError):
        validate_csv(raw, tmp_path / "normalized.csv", limits)


@pytest.mark.parametrize(
    ("override", "content"),
    [
        ("columns", "a,b,c\n1,2,3\n"),
        ("rows", "a\n1\n2\n3\n"),
        ("field_chars", "a\nlongfield\n"),
        ("row_chars", "a,b\nxx,xx\n"),
    ],
)
def test_bounds_dimensions_and_field_size(tmp_path, limits, override, content):
    raw = tmp_path / "raw.csv"
    raw.write_text(content, encoding="utf-8")
    with pytest.raises(DatasetError):
        validate_csv(raw, tmp_path / "normalized.csv", {**limits, override: 2})


def test_real_profile_and_preview(tmp_path: Path, limits):
    source = b"x,constant,target,flag,date\n1,k,yes,true,2025-01-01\n2,k,no,false,2025-01-02\n2,k,no,false,2025-01-02\n4,k,yes,true,2025-01-04\n,k,yes,false,2025-01-05\n"
    (tmp_path / "raw.csv").write_bytes(source)
    metadata = ingest(tmp_path, limits)
    assert metadata["row_count"] == 5 and metadata["column_count"] == 5
    assert not (tmp_path / "normalized.csv").exists()
    assert {column["name"]: column["type"] for column in metadata["columns"]} == {
        "x": "numerical",
        "constant": "categorical",
        "target": "categorical",
        "flag": "boolean",
        "date": "datetime",
    }
    result = profile(
        tmp_path,
        limits,
        {
            "rows": 5,
            "columns": metadata["columns"],
            "size_bytes": len(source),
            "processed_bytes": metadata["processed_bytes"],
        },
    )
    assert result["duplicate_rows"] == 1 and result["missing_cells"] == 1
    columns = {c["name"]: c for c in result["columns"]}
    assert columns["constant"]["constant"]
    assert columns["x"]["numerical"]["mean"] == 2.25
    assert columns["x"]["numerical"]["quantiles_kind"] == "approximate"
    assert recommend_target(columns["target"], 5)["recommended_task"] == "classification"
    sample = preview(tmp_path, limits, 1, 2)
    assert sample["rows"][0][0] == 2 and len(sample["rows"]) == 2


def test_regression_and_high_cardinality(tmp_path, limits):
    lines = ["feature,target,category"] + [f"{i * 2},{i * 5.2 + 1},item-{i}" for i in range(150)]
    source = "\n".join(lines).encode()
    (tmp_path / "raw.csv").write_bytes(source)
    data = ingest(tmp_path, limits)
    result = profile(
        tmp_path,
        limits,
        {
            "rows": 150,
            "columns": data["columns"],
            "size_bytes": len(source),
            "processed_bytes": data["processed_bytes"],
        },
    )
    columns = {c["name"]: c for c in result["columns"]}
    assert recommend_target(columns["target"], 150)["recommended_task"] == "regression"
    assert (
        columns["category"]["distinct"] == 150
        and len(columns["category"]["categories"]) <= limits["categories"]
    )
    assert any("cardinality" in warning["message"] for warning in result["warnings"])
    assert len(result["correlations"]["features"]) <= limits["correlation_width"]
