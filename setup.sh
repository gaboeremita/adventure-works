#!/usr/bin/env bash
#
# Sets up one company after cloning: `./setup.sh` sets up the one in .env, and
# `./setup.sh <company>` the one in .env.<company>.
#
# Creates that file from its example with a new APP_KEY if it does not exist,
# starts the company's database, runs its setup service, which rebuilds the
# operational database and saves the warehouse files, creates the MCP server
# databases if they are missing, then migrates the MCP server database, loads the
# warehouse and seeds the MCP server database, which also grants the roles'
# permissions in the rebuilt company databases. An existing file is left as it is.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

env_file=".env${1:+.$1}"
example="${1:+companies/$1/}.env.example"

if [ ! -f "$env_file" ]; then
    echo "Creating ${env_file} from ${example}"
    cp "$example" "$env_file"
    sed -i.bak "s|^APP_KEY=$|APP_KEY=$(openssl rand -base64 32)|" "$env_file" && rm "${env_file}.bak"
fi

compose() {
    docker compose --env-file "$env_file" "$@"
}

compose up -d --wait db
compose run --rm --build setup
compose run --rm --build --no-deps app npm run command create-databases
compose run --rm --no-deps app npm run command migrate
compose run --rm --no-deps app npm run command load-warehouse
compose run --rm --no-deps app npm run command seed
