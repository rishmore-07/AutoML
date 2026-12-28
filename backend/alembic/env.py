from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from alembic import context
from app.core.config import DatabaseSettings
from app.models import agent as agent_models  # noqa: F401
from app.models import training as training_models  # noqa: F401
from app.models import workspace as workspace_models  # noqa: F401
from app.models.system import SystemMetadata

target_metadata = SystemMetadata.metadata


def include_name(name, object_type, parent_names):
    if object_type == "schema":
        return name == "studio"
    return True


if context.is_offline_mode():
    context.configure(
        dialect_name="postgresql",
        target_metadata=target_metadata,
        literal_binds=True,
        version_table_schema="public",
        include_schemas=True,
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    settings = DatabaseSettings()
    if settings.database_url is None:
        raise SystemExit("Set DATABASE_URL to the migration role connection.")
    engine = create_engine(
        settings.database_url.get_secret_value(),
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"connect_timeout": settings.database_connect_timeout},
    )
    try:
        with engine.connect() as connection:
            context.configure(
                connection=connection,
                target_metadata=target_metadata,
                version_table_schema="public",
                include_schemas=True,
                include_name=include_name,
                compare_server_default=True,
            )
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()
