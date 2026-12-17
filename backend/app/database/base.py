from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

APP_SCHEMA = "studio"


class Base(DeclarativeBase):
    metadata = MetaData(schema=APP_SCHEMA)
