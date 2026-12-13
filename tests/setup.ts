import { connect, setting } from '../src/database/connection.ts';
import { runMigrations } from '../src/database/migrate.ts';

/**
 * Points the tests at the test database, brings its schema up to date and
 * empties its tables, before any test file runs. Roles belong to the whole
 * database server, so the database roles of the test database's assistants
 * and roles are dropped with them.
 */
export async function globalSetup(): Promise<void> {
    process.env.DB_MCP_DATABASE = setting('DB_MCP_TEST_DATABASE');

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
