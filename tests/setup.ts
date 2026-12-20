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
