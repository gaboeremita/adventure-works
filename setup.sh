#!/usr/bin/env bash
#
# Sets up the project after cloning: creates .env from .env.example with a new
# APP_KEY if it does not exist, starts the database, runs the setup service,
# which rebuilds the operational database, saves the warehouse files and
# creates the MCP server database if it is missing, then loads the warehouse,
# migrates the MCP server database and seeds it, which also grants the roles'
# permissions in the rebuilt company databases. An existing .env is left as it
# is.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

if [ ! -f .env ]; then
    echo "Creating .env from .env.example"
    cp .env.example .env
    sed -i.bak "s|^APP_KEY=$|APP_KEY=$(openssl rand -base64 32)|" .env && rm .env.bak
fi

docker compose up -d --wait db
docker compose run --rm --build setup
docker compose run --rm --build --no-deps app npm run command load-warehouse
docker compose run --rm --no-deps app npm run command migrate
docker compose run --rm --no-deps app npm run command seed
