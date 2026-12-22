import { connect, setting } from '../../database/connection.ts';

/**
 * `npm run command create-databases`: creates the MCP server database and the
 * one its tests use, when they are missing. Existing ones are left as they are.
 */
export async function createDatabases(): Promise<void> {
    const server = await connect('postgres');

    try {
        for (const name of [
            setting('DB_MCP_DATABASE'),
            setting('DB_MCP_TEST_DATABASE'),
        ]) {
            const existing = await server.query(
                'SELECT 1 FROM pg_database WHERE datname = $1',
                [name],
            );

            if (existing.rows.length === 0) {
                await server.query(
                    `CREATE DATABASE ${server.escapeIdentifier(name)}`,
                );
                console.log(`Created the ${name} database`);
            }
        }
    } finally {
        await server.end();
    }
}
