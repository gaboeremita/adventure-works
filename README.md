# Company MCP server

Mock companies for AI assistants to work with. One Node app serves a company's databases to assistants over the Model Context Protocol (MCP), at `/mcp`. Each company runs as its own instance of that app, with its own PostgreSQL container.

| Company                                        | What it is                                                                                                                                                                                         | App       | Database  |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------- |
| **Adventure Works Cycles** (`adventure-works`) | A bicycle manufacturer that sells online and through bike shops in North America, Europe and Australia. Built from Microsoft's AdventureWorks sample: 92 tables, with the messy parts of real data | Port 3000 | Port 5433 |
| **Halden Skincare** (`halden-skincare`)        | A small skin care company in the United Kingdom, Norway and Sweden, for quick tests: 27 tables, fixed dates and known answers                                                                      | Port 3003 | Port 5434 |

## How it is organized

`src` is the server. It knows nothing about any company. Each folder in `companies` is one company:

| Path          | What it holds                                                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `company.ts`  | What the server needs from the company, as the `Company` interface of `src/company.ts` describes: its name, its introduction for assistants, its starting roles, its restricted tables and its measures |
| `measures.ts` | The figures assistants can ask for by name, as [Measures](#measures) explains                                                                                                                           |
| `setup`       | A Docker image that creates the operational database and describes its tables                                                                                                                           |
| `warehouse`   | `schema.sql`, `load.sql` and `comments.sql`, which build the data warehouse from the operational database                                                                                               |
| `knowledge`   | The company's documents, in Markdown                                                                                                                                                                    |
| `branding`    | Its logos, and the script that draws them                                                                                                                                                               |

`COMPANY` names the folder an instance runs. To add a company, add its folder and its environment file. The server stays as it is.

## Requirements

- Docker with Docker Compose
- Node 26 or newer, to run the scripts from your machine

## Setup

```bash
npm install
```

Set up Adventure Works, which reads its settings from `.env`:

```bash
npm run setup
```

Set up Halden Skincare, which reads its settings from `.env.halden-skincare`:

```bash
npm run setup halden-skincare
```

Each one does the following:

1. Creates the environment file from its example if it does not exist, with a new random `APP_KEY`, which encrypts the passwords the server logs in to the company databases with. An existing file is left as it is.
2. Starts the PostgreSQL container and waits until it is ready.
3. Creates the company's operational database from scratch. For Adventure Works, it downloads Microsoft's data and checks each download against a fixed SHA-256 checksum. Halden Skincare is calculated, with nothing to download.
4. Creates the `mcp` database, and the `mcp_test` database the tests use, if they do not exist.
5. Loads the warehouse, and adds the company's starting roles.

Running it again rebuilds the company databases from scratch, so any change made to them is lost. The `mcp` and `mcp_test` databases are kept.

Then start the app. It applies any pending migrations to the `mcp` database before it starts listening.

```bash
docker compose up -d
```

```bash
docker compose --env-file .env.halden-skincare up -d
```

Each application that connects to the server needs its own token. Create one with the application's name, for example:

```bash
npm run command create-client VERA
```

`npm run command` runs for the company in `.env`. For Halden Skincare, run the same command inside its app:

```bash
docker compose --env-file .env.halden-skincare exec app npm run command create-client VERA
```

The command prints the token once. Only its hash is stored, so it cannot be shown again.

`http://localhost:3000/health` returns `{"status":"ok"}` once the app is ready.

## The databases

Each company has three databases in its PostgreSQL container: the operational database, the data warehouse and the server's own `mcp` database. These are the ones of Adventure Works:

- **`adventureworks`**, the operational database: live records such as orders, customers, products, stock, purchasing, manufacturing and employees, in the schemas `sales`, `person`, `production`, `purchasing` and `humanresources`. It is the only database meant to be written to.
- **`adventureworksdw`**, the data warehouse: a star schema for totals, trends and comparisons, rebuilt from the operational database every night at 02:00 UTC, and at setup. It adds finance actuals, budgets and forecasts, call centre statistics and customer surveys. Each of its sales lines matches the operational order line it comes from, rounded to four decimal places.
- **`mcp`**, the MCP server's own data: the clients and assistants that connect, the changes assistants ask for and their approval history, and every query they run. Its tables are created by the migrations in `src/database/migrations`, which the app applies when it starts.

The app runs the nightly load while it is running. `npm run command load-warehouse` runs it at any time. The new warehouse is built in a separate database and renamed into place once complete, so queries keep reading the previous one until then, and a failed load leaves it as it was.

Every table and column in both company databases has a description, stored as a PostgreSQL comment. Each database's own comment explains what it is for and how its tables join, and each operational schema's comment gives an overview of its area. Most database tools show these comments.

## Adventure Works

Every date in its data is moved forward so that the latest activity falls in the past week, keeping each date on its original day of the week. The setup also corrects the places where Microsoft's sample contradicts itself, so the operational database and the warehouse agree with each other. The changes are listed at the top of `companies/adventure-works/setup/fix-data.sql`.

`knowledge` holds twelve documents: its organization, strategy, policies, KPI definitions and glossary.

## Halden Skincare

Halden Skincare is for testing assistants quickly: there is less to look through than in Adventure Works, and the right answers are known. Every setup creates exactly the same company, whose records end on 30 April 2026. `halden` is its operational database and `haldendw` its warehouse.

Its figures hide problems with a recorded cause, such as a year close to its budget only because of a refund that won't repeat. `companies/halden-skincare/setup/data.sql` lists them, and `expected/answers.sql` calculates the right figures:

```bash
docker compose --env-file .env.halden-skincare exec -T db psql -U halden -d haldendw < companies/halden-skincare/expected/answers.sql
```

`knowledge` holds six documents: an overview, the strategy and goals, finance rules, definitions, pricing rules and a market study.

## The company documents

The server doesn't serve the documents in `knowledge`. They are for importing into the knowledge base of the application the assistants run in.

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

## Table descriptions

`describe_schema` describes a table from the comments in `comments.sql` and from the data itself: its columns and keys, how many rows it has, the first and last day of each date column, and its indexes. The rows and days are read when an assistant asks. If reading them takes more than 2 seconds, the description gives PostgreSQL's estimate of the rows, and no days. For a whole area, each table has the approximate number of rows from PostgreSQL's statistics.

## Measures

A company's figures are defined once, in its `measures.ts`, from its own documents. `describe_measures` lists them, and `query_measures` calculates them for the period, splits and filters an assistant chooses, such as net sales by month and channel. For anything else there is `run_query`.

A **dataset** is a set of rows of the warehouse, such as sales, sales quotas or the finance accounts. It has:

- `from` and `date`: the rows, and the date they count on. Rows without that date, such as open orders in a dataset of finished ones, are left out.
- `isBalance`: true when each row is an amount on a day, such as the stock counted on it. Only the last day counted in the period is used, or in each month, quarter or year of the split, and the result says so. Every row of a count needs the same day.
- `measures`: aggregates such as net sales. `addsUp` is false when adding the rows of a result gives a wrong total, as with percentages and numbers of customers. The result then says so.
- `splits`: what the measures can be split and filtered by. A split with an `id`, such as customer, keeps those with the same name apart, and is filtered by that number. One with `isPeriod` is a period of the dataset's date, such as the month.
- `joins`: the tables the splits need. Each one matches at most one row, so a join never repeats an amount.

Datasets are asked for separately, so sales and targets are compared by asking for each one with the same splits.

`src/mcp/measures.ts` writes the query and runs it as `run_query` does: with the assistant's own PostgreSQL role, the same limits and the same record. An assistant only sees the datasets and splits whose tables it can read. A filter on a value that no record has is refused. The result comes with the first and last day of the records counted, and with its SQL, which the assistant can extend.

## Queries

`run_query` runs one read-only statement as the assistant's own PostgreSQL role and records it in the `queries` table. It returns 200 rows unless the assistant asks for more with `rows`, and says how many rows there are.

- The server reads at most `QUERY_RESULT_SIZE` megabytes (8) of a result, and then closes the connection, which ends the query. When the rows asked for don't fit in that, the query is refused. The error gives how many rows were read, the columns and the first rows, so the assistant can total the rows in the query. When they do fit, they are returned with a note that says how many rows there are at least.
- A statement is stopped after 60 seconds. The error names the heaviest step of the plan PostgreSQL made for it.

The server reads each result one row at a time and keeps only the rows it returns, so reading a large table takes little memory.

## Changes and approvals

When an assistant connects, the server's instructions list the tables of each database that it can read. Assistants read the company databases with `describe_schema`, `run_query` and the [measures](#measures), and ask for changes to the operational database with `request_change`. A change runs only once the client approves it:

1. The server runs the statement as the assistant's own PostgreSQL role, records every row it affects before and after, and rolls it back. A statement that affects more rows than it shows, in a second part of itself or through a cascade, is refused.
2. The change waits as `pending`. The tool's result names it in `_meta`, under `approval/actionId`, for the client to read and decide on.
3. Once approved, the statement runs again. When it affects exactly the rows that were shown, it is committed and the change is `done`. When the rows have changed since, nothing is committed and the change is `outdated`: it has a new preview and waits for a new decision. When PostgreSQL refuses it, the change is `failed`.

Values made when the statement runs, such as new ids and the current time, are listed as `generated`, since they differ from the ones shown.

A role's permission to insert, update or delete is what lets its assistants ask for that change. Only the owner of the company databases can run `DO` blocks in them, because a `DO` block can turn off the read-only mode that queries run in.

## Connecting from your machine

The settings are in `.env` for Adventure Works and in `.env.halden-skincare` for Halden Skincare.

| Setting   | Value                                                                  |
| --------- | ---------------------------------------------------------------------- |
| Host      | `localhost`                                                            |
| Port      | `DB_FORWARD_PORT` (5433 for Adventure Works, 5434 for Halden Skincare) |
| User      | `DB_USERNAME`                                                          |
| Password  | `DB_PASSWORD`                                                          |
| Databases | `DB_DATABASE`, `DB_WAREHOUSE_DATABASE` and `DB_MCP_DATABASE`           |

## Scripts

| Script                   | What it does                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run setup`          | Sets up a company, as described above                                                                                                                                                                                                                                                                                                                                                                  |
| `npm run migrate up`     | Applies pending migrations to the `mcp` database by hand. `down` undoes the last one, and `create <name>` creates a new SQL migration                                                                                                                                                                                                                                                                  |
| `npm run command <name>` | Runs a console command by name: `create-databases` creates the `mcp` and `mcp_test` databases if they are missing, `migrate` applies pending migrations to the `mcp` database, `load-warehouse` rebuilds the warehouse, `create-client <name>` registers a client, `seed [seeder]` runs `DatabaseSeeder` (the database permissions, the app permissions and the starting roles), or one seeder by name |
| `npm start`              | Runs the app. The app image runs it this way by default                                                                                                                                                                                                                                                                                                                                                |
| `npm run dev`            | Runs the app and restarts it when a file changes. Docker Compose runs the app this way                                                                                                                                                                                                                                                                                                                 |
| `npm run typecheck`      | Checks the TypeScript types                                                                                                                                                                                                                                                                                                                                                                            |
| `npm run lint`           | Lints the code with oxlint, including type-aware rules                                                                                                                                                                                                                                                                                                                                                 |
| `npm run format`         | Formats the code with Prettier                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run format:check`   | Reports files that do not match the formatting                                                                                                                                                                                                                                                                                                                                                         |
| `npm test`               | Runs the unit and feature tests in `tests` against the `mcp_test` database, after applying its migrations and emptying its tables, and against a small company database, `mcp_test_company`, that it creates each time                                                                                                                                                                                 |
| `npm run check`          | Runs the type check, the linter, the formatting check and the tests. CI runs this on every push to `main` and every pull request                                                                                                                                                                                                                                                                       |

## Data sources

Halden Skincare is invented. Adventure Works comes from:

- [Microsoft SQL Server samples](https://github.com/microsoft/sql-server-samples/tree/master/samples/databases/adventure-works): the AdventureWorks and AdventureWorksDW data. MIT License.
- [AdventureWorks for Postgres](https://github.com/lorint/AdventureWorks-for-Postgres) by Lorin Thwaits: the conversion of the operational database to PostgreSQL. MIT License.
