import { connect, setting } from '../src/database/connection.ts';
import { runMigrations } from '../src/database/migrate.ts';

/**
 * A small company database for the tests, which both company databases point
 * to, so no test reads or changes the real ones.
 */
async function createCompanyDatabase(name: string): Promise<void> {
    const server = await connect('postgres');

    try {
        await server.query(
            `DROP DATABASE IF EXISTS ${server.escapeIdentifier(name)} WITH (FORCE)`,
        );
        await server.query(`CREATE DATABASE ${server.escapeIdentifier(name)}`);
    } finally {
        await server.end();
    }

    const company = await connect(name);

    try {
        await company.query(`
            CREATE SCHEMA sales;
            CREATE TABLE sales.salesorderheader (salesorderid serial PRIMARY KEY);
            CREATE TABLE sales.specialoffer (
                specialofferid serial PRIMARY KEY,
                description text NOT NULL,
                discountpct numeric NOT NULL,
                modifieddate timestamp NOT NULL DEFAULT now()
            );
            CREATE TABLE sales.specialofferproduct (
                specialofferid integer REFERENCES sales.specialoffer ON DELETE CASCADE,
                productid integer,
                PRIMARY KEY (specialofferid, productid)
            );
            CREATE TABLE fact_sales (date date NOT NULL, shop text NOT NULL, amount numeric NOT NULL);
            CREATE INDEX ON fact_sales (date);
            INSERT INTO fact_sales VALUES
                ('2026-01-10', 'North', 10), ('2026-02-05', 'North', 30), ('2026-03-20', 'South', 25);
            CREATE TABLE fact_jobs (finished_on date, due_on date NOT NULL);
            INSERT INTO fact_jobs VALUES ('2026-01-10', '2026-01-12'), ('2026-02-05', '2026-02-01'), (NULL, '2026-03-01');
            CREATE TABLE fact_stock (date date NOT NULL, shop text NOT NULL, units integer NOT NULL);
            INSERT INTO fact_stock VALUES
                ('2026-01-31', 'North', 5), ('2026-01-31', 'South', 7),
                ('2026-03-31', 'North', 4), ('2026-03-31', 'South', 6),
                ('2026-04-30', 'North', 3), ('2026-04-30', 'South', 1);
        `);
    } finally {
        await company.end();
    }
}

/**
 * Points the tests at the test database, brings its schema up to date and
 * empties its tables, before any test file runs. Roles belong to the whole
 * database server, so the database roles of the test database's assistants
 * and roles are dropped with them.
 */
export async function globalSetup(): Promise<void> {
    process.env.DB_MCP_DATABASE = setting('DB_MCP_TEST_DATABASE');
    process.env.DB_DATABASE = `${process.env.DB_MCP_DATABASE}_company`;
    process.env.DB_WAREHOUSE_DATABASE = process.env.DB_DATABASE;

    await createCompanyDatabase(process.env.DB_DATABASE);
    await runMigrations();

    const database = await connect(process.env.DB_MCP_DATABASE);

    try {
        const databaseRoles = await database.query<{ database_role: string }>(
            `SELECT database_role FROM assistants WHERE database_role IS NOT NULL
             UNION ALL
             SELECT database_role FROM roles WHERE database_role IS NOT NULL`,
        );

        for (const { database_role } of databaseRoles.rows) {
            await database.query(
                `DROP ROLE IF EXISTS ${database.escapeIdentifier(database_role)}`,
            );
        }

        await database.query(
            `TRUNCATE clients, assistants, roles, database_permissions, database_permission_role, app_permissions, app_permission_role, assistant_role,
                actions, log_actions, queries RESTART IDENTITY`,
        );
    } finally {
        await database.end();
    }
}
