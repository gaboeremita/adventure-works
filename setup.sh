#!/usr/bin/env bash
#
# Sets up the project after cloning: creates .env from .env.example if it does
# not exist, starts the database, and runs the setup service, which rebuilds
# the AdventureWorks databases and creates the MCP server database if it is
# missing. An existing .env is left as it is.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

if [ ! -f .env ]; then
    echo "Creating .env from .env.example"
    cp .env.example .env
fi

docker compose up -d --wait db
docker compose run --rm --build setup
