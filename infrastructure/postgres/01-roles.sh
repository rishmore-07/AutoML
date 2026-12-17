#!/bin/sh
(
set -eu

psql -X --quiet --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\set VERBOSITY terse
\getenv db POSTGRES_DB
\getenv migration_password STUDIO_MIGRATION_PASSWORD
\getenv runtime_password STUDIO_RUNTIME_PASSWORD

SET log_min_error_statement = 'panic';
CREATE ROLE studio_migrator LOGIN PASSWORD :'migration_password';
CREATE ROLE studio_runtime LOGIN PASSWORD :'runtime_password';

REVOKE CONNECT, TEMP ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO studio_migrator, studio_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO studio_migrator;
CREATE SCHEMA studio AUTHORIZATION studio_migrator;
GRANT USAGE ON SCHEMA studio TO studio_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE studio_migrator IN SCHEMA studio
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO studio_runtime;
SQL
)
