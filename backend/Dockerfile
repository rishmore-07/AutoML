FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS base

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
RUN groupadd --gid 10001 studio \
    && useradd --no-create-home --no-log-init --shell /usr/sbin/nologin --uid 10001 --gid 10001 studio \
    && install -d -m 0700 -o studio -g studio /var/lib/studio/datasets

FROM base AS test
ENV APP_ENV=test
COPY requirements.txt requirements-dev.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements-dev.txt \
    && python -m pip check
COPY requirements-build.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements-build.txt \
    && python -m pip check
COPY requirements-agent.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements-agent.txt \
    && python -m pip check
COPY app/ ./app/
COPY tests/ ./tests/
COPY alembic.ini ./
COPY alembic/ ./alembic/
COPY pyproject.toml ./
USER 10001:10001
CMD ["python", "-m", "pytest", "-m", "not postgres", "-p", "no:cacheprovider"]

FROM base AS runtime
ENV APP_ENV=production
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements.txt \
    && python -m pip check
COPY requirements-build.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements-build.txt \
    && python -m pip check
COPY requirements-agent.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes -r requirements-agent.txt \
    && python -m pip check
COPY app/ ./app/
COPY alembic.ini ./
COPY alembic/ ./alembic/
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/health', timeout=2).close()"]
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
