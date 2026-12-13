#!/usr/bin/env bash
#
# Rebuilds the AdventureWorks databases from scratch.
#
# Operational database (PGDATABASE): downloads Microsoft's AdventureWorks OLTP
# data and the PostgreSQL port by Lorin Thwaits
# (https://github.com/lorint/AdventureWorks-for-Postgres, MIT), converts the
# CSV files for PostgreSQL, loads them, and shifts every date so the company's
# latest activity falls within the week before yesterday, brings the parts
# Microsoft left on older timelines in line, and describes every table.
#
# Warehouse (WAREHOUSE_DATABASE): creates the star schema, fills it from the
# operational database, and adds finance, call centre and survey data from
# Microsoft's AdventureWorksDW files, and describes every table.
#
# MCP server database (MCP_DATABASE): created if it does not exist, and
# otherwise left as it is. The server's migrations create its tables.

set -euo pipefail

setup_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

DATA_URL="https://github.com/Microsoft/sql-server-samples/releases/download/adventureworks/AdventureWorks-oltp-install-script.zip"
DATA_SHA256="58962e94ea386ef7cd3d8a08211bfd42a79d9b81bdd68fd4b6b0051de6c5bd42"

PORT_COMMIT="b474991f0df1c4bf55ca4735eb0254ca0709eed2"
PORT_URL="https://raw.githubusercontent.com/lorint/AdventureWorks-for-Postgres/${PORT_COMMIT}"
UPDATE_CSVS_SHA256="f9c2575c21f1fc68ac9af655cb47d59ffbc1a85c1ae1b75312bb29994defa2b2"
INSTALL_SQL_SHA256="27f71c99365aa5f44dba5d3b7ca092a654fcf50e6931c4dbe96ba2a13f8b7e0e"

WAREHOUSE_DATA_URL="https://github.com/Microsoft/sql-server-samples/releases/download/adventureworks/AdventureWorksDW-data-warehouse-install-script.zip"
WAREHOUSE_DATA_SHA256="73c27309d17cd30bf5351665401106abf649d9f9a9ecb0c770682f6be965aba8"

: "${PGDATABASE:?PGDATABASE must name the operational database to rebuild}"
: "${WAREHOUSE_DATABASE:?WAREHOUSE_DATABASE must name the warehouse database to rebuild}"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
mkdir "${work_dir}/operational" "${work_dir}/warehouse"

download() {
    local url="$1" file="$2" sha256="$3"

    echo "Downloading ${file}"
    curl -fsSL -o "$file" "$url"
    echo "${sha256}  ${file}" | sha256sum --check --quiet
}

recreate_database() {
    local database="$1"

    echo "Recreating the ${database} database"
    psql -d postgres -v ON_ERROR_STOP=1 -q \
        -c "DROP DATABASE IF EXISTS \"${database}\" WITH (FORCE)" \
        -c "CREATE DATABASE \"${database}\""
}

cd "${work_dir}/operational"

download "$DATA_URL" oltp.zip "$DATA_SHA256"
download "${PORT_URL}/update_csvs.rb" update_csvs.rb "$UPDATE_CSVS_SHA256"
download "${PORT_URL}/install.sql" install.sql "$INSTALL_SQL_SHA256"

echo "Converting the CSV files for PostgreSQL"
unzip -q oltp.zip
ruby update_csvs.rb

recreate_database "$PGDATABASE"

echo "Loading AdventureWorks into ${PGDATABASE}"
psql -v ON_ERROR_STOP=1 -q -f install.sql

echo "Shifting the dates to the present and fixing the data"
psql -v ON_ERROR_STOP=1 -q -f "${setup_dir}/fix-data.sql"

echo "Describing the tables"
psql -v ON_ERROR_STOP=1 -q -f "${setup_dir}/comments.sql"

cd "${work_dir}/warehouse"

download "$WAREHOUSE_DATA_URL" warehouse.zip "$WAREHOUSE_DATA_SHA256"
unzip -q warehouse.zip \
    DimCurrency.csv DimAccount.csv DimOrganization.csv DimDepartmentGroup.csv DimScenario.csv \
    FactFinance.csv FactCallCenter.csv FactSurveyResponse.csv FactInternetSales.csv
cut -d '|' -f 9,24 FactInternetSales.csv > InternetSalesDates.csv

recreate_database "$WAREHOUSE_DATABASE"

echo "Creating the warehouse tables"
psql -d "$WAREHOUSE_DATABASE" -v ON_ERROR_STOP=1 -q -f "${setup_dir}/warehouse/schema.sql"

echo "Loading the warehouse"
psql -d "$WAREHOUSE_DATABASE" -v ON_ERROR_STOP=1 -q \
    -v operational_database="$PGDATABASE" \
    -f "${setup_dir}/warehouse/load.sql"

echo "Describing the warehouse tables"
psql -d "$WAREHOUSE_DATABASE" -v ON_ERROR_STOP=1 -q -f "${setup_dir}/warehouse/comments.sql"

if [ -z "$(psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '${MCP_DATABASE}'")" ]; then
    echo "Creating the ${MCP_DATABASE} database"
    psql -d postgres -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE \"${MCP_DATABASE}\""
fi

echo "AdventureWorks is installed in ${PGDATABASE} and ${WAREHOUSE_DATABASE}"
