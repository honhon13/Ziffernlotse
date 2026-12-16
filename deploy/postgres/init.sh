#!/bin/sh
# Läuft nur beim allerersten Start von Postgres (leeres Datenverzeichnis).
# Legt je Umgebung einen Benutzer und eine Datenbank an, die nur ihm gehört.
# Staging kann so die Daten von Prod weder lesen noch ändern.
set -eu

: "${PROD_DB_PASSWORT:?PROD_DB_PASSWORT fehlt}"
: "${STAGING_DB_PASSWORT:?STAGING_DB_PASSWORT fehlt}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v prod_pw="$PROD_DB_PASSWORT" -v staging_pw="$STAGING_DB_PASSWORT" <<'SQL'
CREATE ROLE ziffernlotse_prod LOGIN PASSWORD :'prod_pw';
CREATE ROLE ziffernlotse_staging LOGIN PASSWORD :'staging_pw';
CREATE DATABASE ziffernlotse_prod OWNER ziffernlotse_prod;
CREATE DATABASE ziffernlotse_staging OWNER ziffernlotse_staging;
REVOKE ALL ON DATABASE ziffernlotse_prod FROM PUBLIC;
REVOKE ALL ON DATABASE ziffernlotse_staging FROM PUBLIC;
SQL
