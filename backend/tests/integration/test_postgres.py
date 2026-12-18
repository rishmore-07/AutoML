import os
import re
import time
from uuid import uuid4

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import Settings
from app.main import create_app
from app.repositories.system import SystemMetadataRepository

pytestmark = [pytest.mark.postgres, pytest.mark.anyio]
REVISION = "0001_system_metadata"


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
