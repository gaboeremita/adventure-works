#!/usr/bin/env bash
#
# Creates Halden Skincare's operational database (PGDATABASE) from scratch and
# saves its budget and forecast in WAREHOUSE_DATA_DIR, where the app's
# load-warehouse command reads them. Every value is calculated, with no
# downloads, and each run creates exactly the same company.

set -euo pipefail

: "${PGDATABASE:?PGDATABASE must name the operational database to create}"
: "${WAREHOUSE_DATA_DIR:?WAREHOUSE_DATA_DIR must name the folder for the planning files}"

cd "$(dirname "${BASH_SOURCE[0]}")"

echo "Recreating the ${PGDATABASE} database"
psql -d postgres -v ON_ERROR_STOP=1 -q \
    -c "DROP DATABASE IF EXISTS \"${PGDATABASE}\" WITH (FORCE)" \
    -c "CREATE DATABASE \"${PGDATABASE}\""

for file in schema plan data comments; do
    echo "Running ${file}.sql"
    psql -v ON_ERROR_STOP=1 -q -f "${file}.sql"
done

echo "Saving the budget and the forecast in ${WAREHOUSE_DATA_DIR}"
find "$WAREHOUSE_DATA_DIR" -mindepth 1 -delete
for table in finance_plan sales_plan; do
    psql -v ON_ERROR_STOP=1 -q \
        -c "\\copy (SELECT * FROM planning.${table}) TO '${WAREHOUSE_DATA_DIR}/${table}.csv' CSV HEADER"
done
chmod a+r "$WAREHOUSE_DATA_DIR"/*
psql -v ON_ERROR_STOP=1 -q -c "SET client_min_messages = warning" -c "DROP SCHEMA planning CASCADE"

echo "Halden Skincare is installed in ${PGDATABASE}"
