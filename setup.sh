#!/usr/bin/env bash
#
# Sets up the project after cloning: creates .env from .env.example if it does
# not exist, starts the database, runs the setup service, which rebuilds the
# operational database, saves the warehouse files and creates the MCP server
# database if it is missing, then loads the warehouse. An existing .env is left
# as it is.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

if [ ! -f .env ]; then
    echo "Creating .env from .env.example"
    cp .env.example .env
fi

docker compose up -d --wait db
docker compose run --rm --build setup
docker compose run --rm --build --no-deps app npm run command load-warehouse
