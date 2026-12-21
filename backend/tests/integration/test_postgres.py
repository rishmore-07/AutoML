import asyncio
import hashlib
import json
import os
import re
import time
from secrets import token_hex
from uuid import UUID, uuid4

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import Settings
from app.core.local_identity import issue_token
from app.main import create_app
from app.repositories.system import SystemMetadataRepository

pytestmark = [pytest.mark.postgres, pytest.mark.anyio]
REVISION = "0003_training_engine"


@pytest.fixture
def workspace_settings(migrated_database, tmp_path):
    return Settings(
        _env_file=None,
        app_env="test",
        database_url=migrated_database.database_url,
        auth_mode="local-test",
        local_identity_secret=token_hex(32),
        storage_directory=str(tmp_path),
        upload_requests_per_minute=20,
        profile_requests_per_minute=20,
    )


def identity_headers(settings, who="alice"):
    return {"Authorization": "Bearer " + issue_token(settings, who)}


@pytest.mark.parametrize("task", ["classification", "regression"])
async def test_persistent_training_workflow(
    task, workspace_settings, make_client, tmp_path, monkeypatch
):
    alice = identity_headers(workspace_settings)
    bob = identity_headers(workspace_settings, "bob")
    async with make_client(create_app(workspace_settings)) as client:
        project = (
            await client.post("/api/v1/projects", headers=alice, json={"name": "Training fixture"})
        ).json()["id"]
        base = f"/api/v1/projects/{project}"
        rows = ["feature,category,target"]
        for index in range(120):
            target = (
                ("yes" if index % 10 > 4 else "no") if task == "classification" else index * 2 + 4
            )
            rows.append(
                f"{index % 10 if task == 'classification' else index},group-{index % 5},{target}"
            )
        uploaded = await client.post(
            base + "/datasets/upload?filename=training.csv",
            headers=alice,
            content="\n".join(rows).encode(),
        )
        assert uploaded.status_code == 201, uploaded.text
        dataset_id = uploaded.json()["id"]
        dataset = f"{base}/datasets/{dataset_id}"
        assert (await client.post(dataset + "/profile", headers=alice)).status_code == 200
        assert (
            await client.patch(
                dataset + "/target", headers=alice, json={"column": "target", "task": task}
            )
        ).status_code == 200
        config = {
            "name": "Verified training",
            "dataset_id": dataset_id,
            "dataset_version": 1,
            "target": "target",
            "task": task,
            "metric": "f1" if task == "classification" else "rmse",
            "features": ["feature", "category"],
            "algorithms": ["logistic", "classification_tree"]
            if task == "classification"
            else ["ridge", "regression_tree"],
        }
        experiments = base + "/experiments"
        assert (
            await client.post(
                experiments + "/admission", headers=alice, json=config | {"profile": "large"}
            )
        ).json()["decision"] == "rejected"
        assert (
            await client.post(experiments, headers=alice, json=config | {"features": ["target"]})
        ).status_code == 422
        assert (await client.post(experiments, headers=bob, json=config)).status_code == 404
        admission = await client.post(experiments + "/admission", headers=alice, json=config)
        assert admission.json()["decision"].startswith("accepted"), admission.text
        created = await client.post(experiments, headers=alice, json=config)
        assert created.status_code == 201, created.text
        detail = experiments + "/" + created.json()["id"]
        assert (await client.get(detail, headers=bob)).status_code == 404
        assert (await client.post(detail + "/start", headers=bob)).status_code == 404
        second = await client.post(
            experiments, headers=alice, json=config | {"name": "Second experiment"}
        )
        assert second.status_code == 201
        second_id = second.json()["id"]
        second_detail = experiments + "/" + second_id
        running = asyncio.create_task(client.post(detail + "/start", headers=alice))
        for _ in range(50):
            polled = (await client.get(detail, headers=alice)).json()
            if polled["job"] and polled["job"]["status"] == "running":
                break
            await asyncio.sleep(0.05)
        assert polled["job"]["status"] == "running"
        duplicate = await client.post(detail + "/start", headers=alice)
        assert duplicate.status_code in (409, 429)
        # A separate API instance has a separate in-process semaphore.
        async with make_client(create_app(workspace_settings)) as second_client:
            concurrent = await second_client.post(second_detail + "/start", headers=alice)
            assert concurrent.status_code == 409, concurrent.text
        finished = await running
        assert finished.status_code == 200, finished.text
        result = finished.json()
        assert result["job"]["status"] == "completed", result
        assert len(result["job"]["result"]["candidates"]) == 3
        assert result["model"]["reload_verified"] is True
        assert str(tmp_path) not in finished.text
        job_id = result["job"]["id"]
        pipeline_path = tmp_path / UUID(job_id).hex / "pipeline.joblib"
        assert pipeline_path.stat().st_size == result["model"]["artifact_bytes"]
        with pipeline_path.open("rb") as stream:
            assert hashlib.file_digest(stream, "sha256").hexdigest() == result["model"]["sha256"]
        replay = await client.post(detail + "/start", headers=alice)
        assert replay.json()["job"]["id"] == job_id
        assert (await client.get(base + f"/jobs/{job_id}", headers=bob)).status_code == 404
        assert (await client.get(detail + "/models", headers=bob)).status_code == 404
        assert (await client.delete(dataset, headers=alice)).status_code == 409
        if task == "classification":
            from app.storage import LocalStorage

            def unavailable_storage(*args):
                raise OSError("simulated storage failure")

            with monkeypatch.context() as patch:
                patch.setattr(LocalStorage, "create", unavailable_storage)
                failed = await client.post(second_detail + "/start", headers=alice)
            assert failed.status_code == 200, failed.text
            assert failed.json()["job"]["status"] == "failed"
            assert failed.json()["model"] is None
        else:
            engine = create_engine(
                workspace_settings.database_url.get_secret_value(), hide_parameters=True
            )
            try:
                with engine.begin() as connection:
                    connection.execute(
                        text(
                            "INSERT INTO studio.jobs(id,experiment_id,status,slot,deadline_at,stage,logs) "
                            "VALUES (:id,:experiment,'running',1,now()-interval '1 second','Interrupted',CAST('[]' AS jsonb))"
                        ),
                        {"id": uuid4(), "experiment": UUID(second_id)},
                    )
            finally:
                engine.dispose()
            interrupted = (await client.get(second_detail, headers=alice)).json()
            assert interrupted["job"]["status"] == "interrupted"
            assert interrupted["model"] is None
        assert (await client.delete(second_detail, headers=alice)).status_code == 200
    async with make_client(create_app(workspace_settings)) as client:
        persisted = (await client.get(detail, headers=alice)).json()
        assert persisted["model"]["sha256"] == result["model"]["sha256"]
        assert (
            persisted["job"]["result"]["final"]["evaluation"]["metrics"]
            == result["job"]["result"]["final"]["evaluation"]["metrics"]
        )
        assert (await client.delete(detail, headers=alice)).status_code == 200
        assert (await client.delete(base, headers=alice)).status_code == 200
        assert not list(tmp_path.iterdir())


async def test_workspace_real_data_tenant_isolation_and_persistence(
    workspace_settings, make_client, tmp_path
):
    alice, bob = identity_headers(workspace_settings), identity_headers(workspace_settings, "bob")
    async with make_client(create_app(workspace_settings)) as client:
        assert (await client.get("/api/v1/me")).status_code == 401
        a = (await client.get("/api/v1/me", headers=alice)).json()["id"]
        b = (await client.get("/api/v1/me", headers=bob)).json()["id"]
        assert a != b
        assert (
            await client.post("/api/v1/projects", headers=alice, json={"name": " "})
        ).status_code == 422
        assert (
            await client.post(
                "/api/v1/projects", headers=alice, json={"name": "test", "owner_id": b}
            )
        ).status_code == 422
        project = await client.post(
            "/api/v1/projects",
            headers=alice,
            json={"name": "Private data", "description": "fixture"},
        )
        assert project.status_code == 201, project.text
        project_id = project.json()["id"]
        base = f"/api/v1/projects/{project_id}"
        assert (
            await client.patch(base, headers=alice, json={"name": "Edited private data"})
        ).json()["name"] == "Edited private data"
        assert (await client.get("/api/v1/projects?search=Edited&limit=1", headers=alice)).json()[
            "total"
        ] == 1
        assert (await client.get("/api/v1/projects?search=Edited", headers=bob)).json()[
            "total"
        ] == 0
        for method, kwargs in [
            ("GET", {}),
            ("PATCH", {"json": {"name": "denied"}}),
            ("DELETE", {}),
        ]:
            assert (await client.request(method, base, headers=bob, **kwargs)).status_code == 404
        assert (await client.get(base + "/datasets", headers=bob)).status_code == 404
        raw = b"feature,target\n1,yes\n2,no\n2,no\n4,yes\n"
        uploaded = await client.post(
            base + "/datasets/upload?filename=churn.csv", headers=alice, content=raw
        )
        assert uploaded.status_code == 201, uploaded.text
        dataset_id = uploaded.json()["id"]
        dataset = base + f"/datasets/{dataset_id}"
        assert uploaded.json()["status"] == "ready_for_profiling"
        assert uploaded.json()["row_count"] == 4
        assert str(tmp_path) not in uploaded.text and "storage_key" not in uploaded.text
        assert (
            await client.post(
                base + "/datasets/upload?filename=duplicate.csv", headers=alice, content=raw
            )
        ).status_code == 409
        assert (
            await client.post(
                base + "/datasets/upload?filename=bad.csv", headers=alice, content=b"a,b\n1\n"
            )
        ).status_code == 422
        assert (
            await client.post(
                base + "/datasets/upload?filename=../escape.csv", headers=alice, content=raw
            )
        ).status_code == 422
        assert (
            await client.post(
                base + "/datasets/upload?filename=unauthorized.csv", headers=bob, content=raw
            )
        ).status_code == 404
        for method, suffix, kwargs in [
            ("GET", "", {}),
            ("GET", "/preview", {}),
            ("GET", "/profile", {}),
            ("POST", "/profile", {}),
            ("GET", "/download", {}),
            ("GET", "/target?column=target", {}),
            ("PATCH", "/target", {"json": {"column": "target", "task": "classification"}}),
            ("DELETE", "", {}),
        ]:
            assert (
                await client.request(method, dataset + suffix, headers=bob, **kwargs)
            ).status_code == 404
        page = await client.get(dataset + "/preview?offset=1&limit=2", headers=alice)
        assert page.status_code == 200, page.text
        assert page.json()["rows"] == [[2, "no"], [2, "no"]]
        assert (await client.get(dataset + "/preview?limit=1000", headers=alice)).status_code == 422
        profiled = await client.post(dataset + "/profile", headers=alice)
        assert profiled.status_code == 200, profiled.text
        data = profiled.json()
        assert data["statistics"]["duplicate_rows"] == 1
        assert (await client.post(dataset + "/profile", headers=alice)).json()["id"] == data["id"]
        analysis = await client.get(dataset + "/target?column=target", headers=alice)
        assert analysis.json()["recommended_task"] == "classification"
        confirmed = await client.patch(
            dataset + "/target", headers=alice, json={"column": "target", "task": "classification"}
        )
        assert confirmed.json()["task"] == "classification"
        assert (await client.get(dataset + "/download", headers=alice)).content == raw
        assert len(list(tmp_path.iterdir())) == 1
    async with make_client(create_app(workspace_settings)) as client:
        assert (await client.get(dataset, headers=alice)).json()["target_column"] == "target"
        assert (await client.get(dataset + "/profile", headers=alice)).json()["id"] == data["id"]
        assert (await client.get(dataset + "/download", headers=alice)).content == raw
        assert (await client.delete(base, headers=alice)).json()["deleted"]
        assert (await client.get(base, headers=alice)).status_code == 404
        assert not list(tmp_path.iterdir())


async def test_bounded_upload_and_interruption_cleanup(workspace_settings, make_client, tmp_path):
    settings = workspace_settings.model_copy(
        update={"upload_max_bytes": 40, "user_storage_bytes": 100_000_000}
    )
    headers = identity_headers(settings)
    async with make_client(create_app(settings)) as client:
        assert (
            await client.post("/api/v1/projects", headers=headers, content=b"x" * 32_769)
        ).status_code == 413
        project = (
            await client.post("/api/v1/projects", headers=headers, json={"name": "Resource tests"})
        ).json()["id"]
        base = f"/api/v1/projects/{project}"
        assert (
            await client.post(
                base + "/datasets/upload?filename=too-big.csv",
                headers=headers,
                content=b"x\n" + b"1\n" * 50,
            )
        ).status_code == 413

        async def oversized_stream():
            yield b"a\n"
            yield b"1\n" * 50

        assert (
            await client.post(
                base + "/datasets/upload?filename=stream.csv",
                headers=headers,
                content=oversized_stream(),
            )
        ).status_code == 413

        async def interrupted_stream():
            yield b"a\n1\n"
            raise RuntimeError("synthetic client interrupt")

        response = await client.post(
            base + "/datasets/upload?filename=interrupted.csv",
            headers=headers,
            content=interrupted_stream(),
        )
        assert response.status_code == 500
        assert not list(tmp_path.iterdir())
        assert (await client.delete(base, headers=headers)).status_code == 200


async def test_tenant_quota_and_rate_limits(workspace_settings, make_client):
    settings = workspace_settings.model_copy(
        update={"user_project_limit": 1, "user_dataset_limit": 1, "upload_requests_per_minute": 1}
    )
    headers = identity_headers(settings, "bob")
    async with make_client(create_app(settings)) as client:
        project = await client.post(
            "/api/v1/projects", headers=headers, json={"name": "Quota verification"}
        )
        assert project.status_code == 201
        assert (
            await client.post("/api/v1/projects", headers=headers, json={"name": "Excess project"})
        ).status_code == 429
        base = f"/api/v1/projects/{project.json()['id']}"
        first = await client.post(
            base + "/datasets/upload?filename=one.csv",
            headers=headers,
            content=b"feature,target\n1,yes\n2,no\n",
        )
        assert first.status_code == 201, first.text
        second = await client.post(
            base + "/datasets/upload?filename=two.csv", headers=headers, content=b"x,y\n1,2\n"
        )
        assert second.status_code == 429 and second.json()["error"]["code"] == "DATASET_QUOTA"
        assert (
            await client.delete(base + f"/datasets/{first.json()['id']}", headers=headers)
        ).status_code == 200
        limited = await client.post(
            base + "/datasets/upload?filename=two.csv", headers=headers, content=b"x,y\n1,2\n"
        )
        assert limited.status_code == 429 and limited.json()["error"]["code"] == "RATE_LIMITED"
        assert (await client.delete(base, headers=headers)).status_code == 200


async def test_lightweight_benchmarks(workspace_settings, make_client, capsys):
    """Measured generated CSVs at three bounded dimensions; no training."""
    headers = identity_headers(workspace_settings)
    async with make_client(create_app(workspace_settings)) as client:
        created = await client.post(
            "/api/v1/projects", headers=headers, json={"name": "Generated resource benchmarks"}
        )
        base = f"/api/v1/projects/{created.json()['id']}"
        for rows, width in [(1000, 8), (10_000, 16), (25_000, 50)]:
            header = ["category", "target", *[f"feature_{i}" for i in range(width - 2)]]
            records = [",".join(header)]
            for row in range(rows):
                records.append(
                    ",".join(
                        [
                            f"subject-{row}" + ("z" * 190 if width == 50 else ""),
                            "yes" if row % 12 == 0 else "no",
                            *[
                                "" if (row + i) % 97 == 0 else str((row * (i + 1)) % 1000)
                                for i in range(width - 2)
                            ],
                        ]
                    )
                )
            raw = "\n".join(records).encode()
            assert len(raw) <= workspace_settings.upload_max_bytes
            start = time.perf_counter()
            uploaded = await client.post(
                base + f"/datasets/upload?filename=benchmark-{rows}.csv",
                headers=headers,
                content=raw,
            )
            elapsed = time.perf_counter() - start
            assert uploaded.status_code == 201, uploaded.text
            data = uploaded.json()
            assert (data["row_count"], data["column_count"]) == (rows, width)
            endpoint = base + f"/datasets/{data['id']}"
            profiling = asyncio.create_task(client.post(endpoint + "/profile", headers=headers))
            await asyncio.sleep(0.03)
            start = time.perf_counter()
            health = await client.get("/health")
            health_seconds = time.perf_counter() - start
            assert health.status_code == 200
            response = await profiling
            assert response.status_code == 200, response.text
            profile = response.json()["statistics"]
            assert profile["rows"] == rows and profile["column_count"] == width
            with capsys.disabled():
                print(
                    "PHASE2_BENCHMARK "
                    + json.dumps(
                        {
                            "rows": rows,
                            "columns": width,
                            "raw_bytes": len(raw),
                            "parquet_bytes": data["processed_bytes"],
                            "upload_request_seconds": round(elapsed, 4),
                            **data["intake_metrics"],
                            "profile_seconds": profile["profile_seconds"],
                            "profile_peak_rss_kib": profile["peak_rss_kib"],
                            "health_during_profile_seconds": round(health_seconds, 4),
                        }
                    )
                )
            assert (await client.delete(endpoint, headers=headers)).status_code == 200
        assert (await client.delete(base, headers=headers)).status_code == 200


@pytest.fixture(scope="module")
def migrated_database():
    runtime = os.environ.get("TEST_DATABASE_URL")
    migration = os.environ.get("TEST_MIGRATION_DATABASE_URL")
    if not runtime or not migration:
        pytest.fail("Use the isolated Compose test stack with both test URLs.")
    runtime_url = make_url(runtime)
    migration_url = make_url(migration)
    assert runtime_url.host == migration_url.host == "postgres"
    assert runtime_url.port == migration_url.port
    assert runtime_url.database == migration_url.database
    assert re.fullmatch(r"automl_studio_test_[a-z0-9]+", runtime_url.database or "")
    assert runtime_url.username == "studio_runtime"
    assert migration_url.username == "studio_migrator"

    with pytest.MonkeyPatch.context() as env:
        env.setenv("DATABASE_URL", migration)
        config = Config("alembic.ini")
        assert ScriptDirectory.from_config(config).get_heads() == [REVISION]
        engine = create_engine(migration_url, poolclass=NullPool, hide_parameters=True)
        try:
            with engine.connect() as connection:
                assert not inspect(connection).has_table("system_metadata", schema="studio")
                assert not inspect(connection).has_table("alembic_version", schema="public")

            command.upgrade(config, "head")
            with engine.connect() as connection:
                assert inspect(connection).has_table("system_metadata", schema="studio")
                checks = inspect(connection).get_check_constraints(
                    "system_metadata", schema="studio"
                )
                assert [check["name"] for check in checks] == ["system_metadata_key_nonempty"]
                assert (
                    connection.scalar(text("SELECT version_num FROM public.alembic_version"))
                    == REVISION
                )

            command.downgrade(config, "base")
            with engine.connect() as connection:
                assert not inspect(connection).has_table("system_metadata", schema="studio")
                assert (
                    connection.scalar(text("SELECT version_num FROM public.alembic_version"))
                    is None
                )

            command.upgrade(config, "head")
            command.check(config)
            with engine.connect() as connection:
                assert inspect(connection).has_table("system_metadata", schema="studio")
                assert (
                    connection.scalar(text("SELECT version_num FROM public.alembic_version"))
                    == REVISION
                )
        finally:
            engine.dispose()
    return Settings(_env_file=None, app_env="test", database_url=runtime)


@pytest.fixture
async def postgres_app(migrated_database, make_client):
    app = create_app(migrated_database)
    async with make_client(app) as client:
        yield app, client
    assert app.state.session_factory is None
    assert app.state.database_readiness is None


async def test_migration_reapplied_and_runtime_role_is_limited(postgres_app):
    app, client = postgres_app
    response = await client.get("/ready")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "checks": {"application": "ready", "database": "ready"},
    }
    async with app.state.session_factory() as session:
        assert await session.scalar(select(1)) == 1
        assert await session.scalar(text("SELECT current_user")) == "studio_runtime"
        assert not await session.scalar(
            text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")
        )
        assert not await session.scalar(text("SELECT has_schema_privilege('studio', 'CREATE')"))
        assert not await session.scalar(text("SELECT has_schema_privilege('public', 'CREATE')"))
        for privilege in ("INSERT", "UPDATE", "DELETE", "TRUNCATE"):
            assert not await session.scalar(
                text("SELECT has_table_privilege('public.alembic_version', :privilege)"),
                {"privilege": privilege},
            )


async def test_repository_crud_across_sessions(postgres_app):
    app, _ = postgres_app
    factory = app.state.session_factory
    key = f"test-{uuid4().hex}"
    async with factory.begin() as session:
        record = await SystemMetadataRepository(session).create(key, "original")
        assert record.created_at.utcoffset() is not None

    async with factory.begin() as session:
        repository = SystemMetadataRepository(session)
        record = await repository.get(key)
        assert record is not None and record.value == "original"
        updated = await repository.update(key, "updated")
        assert updated is not None and updated.updated_at >= updated.created_at

    async with factory.begin() as session:
        repository = SystemMetadataRepository(session)
        record = await repository.get(key)
        assert record is not None and record.value == "updated"
        assert await repository.delete(key)

    async with factory() as session:
        assert await SystemMetadataRepository(session).get(key) is None


async def test_unique_keys_and_transaction_rollback(postgres_app):
    app, _ = postgres_app
    factory = app.state.session_factory
    key = f"test-{uuid4().hex}"
    spill = f"test-{uuid4().hex}"
    async with factory.begin() as session:
        await SystemMetadataRepository(session).create(key, "stable")

    with pytest.raises(IntegrityError):
        async with factory.begin() as session:
            repository = SystemMetadataRepository(session)
            await repository.create(spill, "must roll back")
            await repository.create(key, "duplicate")

    async with factory.begin() as session:
        repository = SystemMetadataRepository(session)
        assert await repository.get(spill) is None
        record = await repository.get(key)
        assert record is not None and record.value == "stable"
        assert await repository.delete(key)


async def test_closing_session_releases_pool_and_rolls_back(postgres_app):
    app, _ = postgres_app
    factory = app.state.session_factory
    key = f"test-{uuid4().hex}"
    async with factory() as session:
        engine = session.bind
        await SystemMetadataRepository(session).create(key, "uncommitted")
        assert engine.pool.checkedout() == 1

    assert engine.pool.checkedout() == 0
    async with factory() as session:
        assert await SystemMetadataRepository(session).get(key) is None


async def test_database_failure_preserves_liveness(migrated_database, make_client):
    url = make_url(migrated_database.database_url.get_secret_value()).set(port=1)
    settings = Settings(
        _env_file=None, app_env="test", database_url=url.render_as_string(hide_password=False)
    )
    async with make_client(create_app(settings)) as client:
        start = time.monotonic()
        response = await client.get("/ready")
        duration = time.monotonic() - start
        assert duration < 3
        assert response.status_code == 503
        assert response.json()["error"] == {
            "code": "DATABASE_UNAVAILABLE",
            "message": "Database is unavailable.",
            "request_id": response.headers["X-Request-ID"],
        }
        assert (await client.get("/health")).status_code == 200


async def test_readiness_budget_bounds_pool_wait_and_recovers(migrated_database, make_client):
    settings = migrated_database.model_copy(
        update={"database_pool_size": 1, "database_max_overflow": 0}
    )
    app = create_app(settings)
    async with make_client(app) as client:
        async with app.state.session_factory() as session:
            assert await session.scalar(select(1)) == 1
            start = time.monotonic()
            response = await client.get("/ready")
            assert time.monotonic() - start < 3
            assert response.status_code == 503
            assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
            assert (await client.get("/health")).status_code == 200
        assert (await client.get("/ready")).status_code == 200
