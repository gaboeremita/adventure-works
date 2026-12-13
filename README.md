# Adventure Works

A mock company for AI assistants to work with: Adventure Works Cycles, a fictional bicycle manufacturer that sells online and through bike shops in North America, Europe and Australia.

The project builds the company's databases in PostgreSQL from Microsoft's AdventureWorks sample, and holds a Node app that will serve them to assistants over the Model Context Protocol (MCP). The MCP server is not built yet: the app currently answers only a health check.

## Requirements

- Docker with Docker Compose
- Node 26 or newer, to run the scripts from your machine

## Setup

```bash
npm install
```

```bash
npm run setup
```

`npm run setup` does the following:

1. Creates `.env` from `.env.example` if `.env` does not exist. An existing `.env` is left as it is.
2. Starts the PostgreSQL container and waits until it is ready.
3. Downloads Microsoft's AdventureWorks data and checks each download against a fixed SHA-256 checksum. It rebuilds the operational database from that data, and saves the warehouse files in a Docker volume that the database server reads.
4. Creates the `mcp` database if it does not exist.
5. Loads the warehouse from the operational database.

Running it again rebuilds the company databases from scratch, so any change made to them is lost. The `mcp` database is kept.

Then create the `mcp` database's tables and start the app:

```bash
npm run migrate up
```

```bash
docker compose up -d
```

The app listens on port 3000. `http://localhost:3000/health` returns `{"status":"ok"}`.

## The databases

All three databases live in the same PostgreSQL container.

- **`adventureworks`**, the operational database: live records such as orders, customers, products, stock, purchasing, manufacturing and employees, in the schemas `sales`, `person`, `production`, `purchasing` and `humanresources`. It is the only database meant to be written to.
- **`adventureworksdw`**, the data warehouse: a star schema for totals, trends and comparisons, rebuilt from the operational database every night at 02:00 UTC, and at setup. It adds finance actuals, budgets and forecasts, call centre statistics and customer surveys. Each of its sales lines matches the operational order line it comes from, rounded to four decimal places.
- **`mcp`**, the MCP server's own data: the clients and assistants that connect, the changes assistants ask for and their approval history, and every query they run. Its tables are created by the migrations in `migrations`.

The app runs the nightly load while it is running. `npm run command load-warehouse` runs it at any time. The new warehouse is built in a separate database and renamed into place once complete, so queries keep reading the previous one until then, and a failed load leaves it as it was.

Every date in the company data is moved forward so that the latest activity falls in the past week, keeping each date on its original day of the week. The setup also corrects the places where Microsoft's sample contradicts itself, so the operational database and the warehouse agree with each other. The changes are listed at the top of `setup/fix-data.sql`.

Every table and column in both company databases has a description, stored as a PostgreSQL comment. Each database's own comment explains what it is for and how its tables join, and each operational schema's comment gives an overview of its area. Most database tools show these comments.

## Connecting from your machine

| Setting   | Value                                         |
| --------- | --------------------------------------------- |
| Host      | `localhost`                                   |
| Port      | `DB_FORWARD_PORT` in `.env` (5433 by default) |
| User      | `DB_USERNAME` in `.env`                       |
| Password  | `DB_PASSWORD` in `.env`                       |
| Databases | `adventureworks`, `adventureworksdw`, `mcp`   |

## Scripts

| Script                   | What it does                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `npm run setup`          | Sets up the project, as described above                                                                                          |
| `npm run migrate up`     | Applies pending migrations to the `mcp` database. `down` undoes the last one, and `create <name>` creates a new SQL migration    |
| `npm run command <name>` | Runs a console command by name, such as `load-warehouse`                                                                         |
| `npm start`              | Runs the app. The app image runs it this way by default                                                                          |
| `npm run dev`            | Runs the app and restarts it when a file changes. Docker Compose runs the app this way                                           |
| `npm run typecheck`      | Checks the TypeScript types                                                                                                      |
| `npm run lint`           | Lints the code with oxlint, including type-aware rules                                                                           |
| `npm run format`         | Formats the code with Prettier                                                                                                   |
| `npm run format:check`   | Reports files that do not match the formatting                                                                                   |
| `npm test`               | Runs the unit and feature tests in `tests`                                                                                       |
| `npm run check`          | Runs the type check, the linter, the formatting check and the tests. CI runs this on every push to `main` and every pull request |

## Data sources

- [Microsoft SQL Server samples](https://github.com/microsoft/sql-server-samples/tree/master/samples/databases/adventure-works): the AdventureWorks and AdventureWorksDW data. MIT License.
- [AdventureWorks for Postgres](https://github.com/lorint/AdventureWorks-for-Postgres) by Lorin Thwaits: the conversion of the operational database to PostgreSQL. MIT License.
