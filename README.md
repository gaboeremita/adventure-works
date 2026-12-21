# Adventure Works

A mock company for AI assistants to work with: Adventure Works Cycles, a fictional bicycle manufacturer that sells online and through bike shops in North America, Europe and Australia.

The project builds the company's databases in PostgreSQL from Microsoft's AdventureWorks sample, and holds a Node app that serves them to assistants over the Model Context Protocol (MCP), at `/mcp`. It also has the company's policies and reference documents, in `knowledge`.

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

1. Creates `.env` from `.env.example` if `.env` does not exist, with a new random `APP_KEY`, which encrypts the passwords the server logs in to the company databases with. An existing `.env` is left as it is.
2. Starts the PostgreSQL container and waits until it is ready.
3. Downloads Microsoft's AdventureWorks data and checks each download against a fixed SHA-256 checksum. It rebuilds the operational database from that data, and saves the warehouse files in a Docker volume that the database server reads.
4. Creates the `mcp` database, and the `mcp_test` database the tests use, if they do not exist.
5. Loads the warehouse from the operational database.

Running it again rebuilds the company databases from scratch, so any change made to them is lost. The `mcp` and `mcp_test` databases are kept.

Then start the app. It applies any pending migrations to the `mcp` database before it starts listening.

```bash
docker compose up -d
```

Each application that connects to the server needs its own token. Create one with the application's name, for example:

```bash
npm run command create-client VERA
```

The command prints the token once. Only its hash is stored, so it cannot be shown again.

The app listens on port 3000. `http://localhost:3000/health` returns `{"status":"ok"}`.

## The databases

All three databases live in the same PostgreSQL container.

- **`adventureworks`**, the operational database: live records such as orders, customers, products, stock, purchasing, manufacturing and employees, in the schemas `sales`, `person`, `production`, `purchasing` and `humanresources`. It is the only database meant to be written to.
- **`adventureworksdw`**, the data warehouse: a star schema for totals, trends and comparisons, rebuilt from the operational database every night at 02:00 UTC, and at setup. It adds finance actuals, budgets and forecasts, call centre statistics and customer surveys. Each of its sales lines matches the operational order line it comes from, rounded to four decimal places.
- **`mcp`**, the MCP server's own data: the clients and assistants that connect, the changes assistants ask for and their approval history, and every query they run. Its tables are created by the migrations in `src/database/migrations`, which the app applies when it starts.

The app runs the nightly load while it is running. `npm run command load-warehouse` runs it at any time. The new warehouse is built in a separate database and renamed into place once complete, so queries keep reading the previous one until then, and a failed load leaves it as it was.

Every date in the company data is moved forward so that the latest activity falls in the past week, keeping each date on its original day of the week. The setup also corrects the places where Microsoft's sample contradicts itself, so the operational database and the warehouse agree with each other. The changes are listed at the top of `setup/fix-data.sql`.

Every table and column in both company databases has a description, stored as a PostgreSQL comment. Each database's own comment explains what it is for and how its tables join, and each operational schema's comment gives an overview of its area. Most database tools show these comments.

## The company documents

`knowledge` holds twelve Markdown documents about the company: its organization, strategy, policies, KPI definitions and glossary. The server doesn't serve them. They are for importing into the knowledge base of the application the assistants run in.

## The MCP endpoint

`/mcp` answers with an assistant's token or a client's token, as a bearer token.

- **With an assistant's token**, it serves the tools that read the company databases as that assistant, and the tool that asks for changes.
- **With a client's token**, it lists the same tools, but refuses every call to them, since only assistants can use them. A client connects this way to learn what the server offers.

Either way, the server declares the extension `vera/assistant-administration` in its capabilities, with `{"path": "/admin"}`. It tells a client that this server creates its assistants, gives them roles and waits for the user's approval of their changes, through the admin API at that path.

## Admin API

Client applications manage their assistants through the routes under `/admin`. Every request needs the client's token as a bearer token (`Authorization: Bearer <token>`), and a client can only reach its own assistants.

| Route                                                  | What it does                                                                                                                                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /admin/assistants`                               | Creates an assistant from `{"name": "..."}` and returns it with its token, shown only this once. Each assistant gets its own PostgreSQL role, which the server logs in as to run its queries |
| `DELETE /admin/assistants/:id`                         | Revokes an assistant: its token stops working, its role is dropped and the changes it is waiting for are canceled                                                                            |
| `GET /admin/assistants/:id/roles`                      | Lists an assistant's roles                                                                                                                                                                   |
| `PUT /admin/assistants/:id/roles`                      | Gives an assistant exactly the roles in `{"roleIds": ["..."]}`, at least one                                                                                                                 |
| `GET /admin/roles`                                     | Lists the roles by id and name                                                                                                                                                               |
| `GET /admin/roles/:id/permissions`                     | Lists a role's outermost groups of permissions. A group with a `key` is read with `?group=<key>`; any other comes with its contents                                                          |
| `GET /admin/assistants/:id/actions?ids=1,2`            | Lists those of the given changes the assistant asked for: the reason, the statement, the table, how many rows it inserts, updates and deletes, its status and its `version`                  |
| `GET /admin/assistants/:id/actions/:actionId/rows`     | Lists the rows a change affects, before and after, 50 at a time from `?offset=`                                                                                                              |
| `POST /admin/assistants/:id/actions/:actionId/approve` | Approves a change and runs it, with the `{"version": "..."}` that was read. Answers 409 when the change has another version by now                                                           |
| `POST /admin/assistants/:id/actions/:actionId/deny`    | Denies a change, with the `{"version": "..."}` that was read                                                                                                                                 |

## Changes and approvals

Assistants read the company databases with `describe_schema` and `run_query`, and ask for changes to the operational database with `request_change`. A change runs only once the client approves it:

1. The server runs the statement as the assistant's own PostgreSQL role, records every row it affects before and after, and rolls it back. A statement that affects more rows than it shows, in a second part of itself or through a cascade, is refused.
2. The change waits as `pending`. The tool's result names it in `_meta`, under `approval/actionId`, for the client to read and decide on.
3. Once approved, the statement runs again. When it affects exactly the rows that were shown, it is committed and the change is `done`. When the rows have changed since, nothing is committed and the change is `outdated`: it has a new preview and waits for a new decision. When PostgreSQL refuses it, the change is `failed`.

Values made when the statement runs, such as new ids and the current time, are listed as `generated`, since they differ from the ones shown.

A role's permission to insert, update or delete is what lets its assistants ask for that change. Only the owner of the company databases can run `DO` blocks in them, because a `DO` block can turn off the read-only mode that queries run in.

## Connecting from your machine

| Setting   | Value                                         |
| --------- | --------------------------------------------- |
| Host      | `localhost`                                   |
| Port      | `DB_FORWARD_PORT` in `.env` (5433 by default) |
| User      | `DB_USERNAME` in `.env`                       |
| Password  | `DB_PASSWORD` in `.env`                       |
| Databases | `adventureworks`, `adventureworksdw`, `mcp`   |

## Scripts

| Script                   | What it does                                                                                                                                                                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run setup`          | Sets up the project, as described above                                                                                                                                                                                                                                                                             |
| `npm run migrate up`     | Applies pending migrations to the `mcp` database by hand. `down` undoes the last one, and `create <name>` creates a new SQL migration                                                                                                                                                                               |
| `npm run command <name>` | Runs a console command by name: `migrate` applies pending migrations to the `mcp` database, `load-warehouse` rebuilds the warehouse, `create-client <name>` registers a client, `seed [seeder]` runs `DatabaseSeeder` (the database permissions, the app permissions and the starting roles), or one seeder by name |
| `npm start`              | Runs the app. The app image runs it this way by default                                                                                                                                                                                                                                                             |
| `npm run dev`            | Runs the app and restarts it when a file changes. Docker Compose runs the app this way                                                                                                                                                                                                                              |
| `npm run typecheck`      | Checks the TypeScript types                                                                                                                                                                                                                                                                                         |
| `npm run lint`           | Lints the code with oxlint, including type-aware rules                                                                                                                                                                                                                                                              |
| `npm run format`         | Formats the code with Prettier                                                                                                                                                                                                                                                                                      |
| `npm run format:check`   | Reports files that do not match the formatting                                                                                                                                                                                                                                                                      |
| `npm test`               | Runs the unit and feature tests in `tests` against the `mcp_test` database, after applying its migrations and emptying its tables, and against a small company database, `mcp_test_company`, that it creates each time                                                                                              |
| `npm run check`          | Runs the type check, the linter, the formatting check and the tests. CI runs this on every push to `main` and every pull request                                                                                                                                                                                    |

## Data sources

- [Microsoft SQL Server samples](https://github.com/microsoft/sql-server-samples/tree/master/samples/databases/adventure-works): the AdventureWorks and AdventureWorksDW data. MIT License.
- [AdventureWorks for Postgres](https://github.com/lorint/AdventureWorks-for-Postgres) by Lorin Thwaits: the conversion of the operational database to PostgreSQL. MIT License.
