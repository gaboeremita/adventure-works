import { readFile } from 'node:fs/promises';
import { connect, setting } from '../../database.ts';

const sqlDirectory = new URL('../../warehouse/', import.meta.url);

async function runFile(
    client: { query(sql: string): Promise<unknown> },
    name: string,
): Promise<void> {
    await client.query(await readFile(new URL(name, sqlDirectory), 'utf8'));
}

/**
 * Rebuilds the warehouse from the operational database as it is now.
 *
 * The new warehouse is built in a separate database and renamed into place once
 * it is complete, so queries keep reading the previous warehouse until then. If
 * the build fails, the previous warehouse is left as it is.
 */
export async function loadWarehouse(): Promise<void> {
    const operationalDatabase = setting('DB_DATABASE');
    const warehouseDatabase = setting('DB_WAREHOUSE_DATABASE');
    const loadingDatabase = `${warehouseDatabase}_loading`;

    const server = await connect('postgres');

    try {
        await server.query(
            `DROP DATABASE IF EXISTS ${server.escapeIdentifier(loadingDatabase)} WITH (FORCE)`,
        );
        await server.query(
            `CREATE DATABASE ${server.escapeIdentifier(loadingDatabase)}`,
        );

        const warehouse = await connect(loadingDatabase);

        try {
            await runFile(warehouse, 'schema.sql');
            await warehouse.query(`
                CREATE EXTENSION postgres_fdw;
                CREATE SERVER operational FOREIGN DATA WRAPPER postgres_fdw
                    OPTIONS (dbname ${warehouse.escapeLiteral(operationalDatabase)});
                CREATE USER MAPPING FOR CURRENT_USER SERVER operational
                    OPTIONS (user ${warehouse.escapeLiteral(setting('DB_USERNAME'))});
            `);
            await runFile(warehouse, 'load.sql');
            await runFile(warehouse, 'comments.sql');
        } finally {
            await warehouse.end();
        }

        await server.query(
            `DROP DATABASE IF EXISTS ${server.escapeIdentifier(warehouseDatabase)} WITH (FORCE)`,
        );
        await server.query(
            `ALTER DATABASE ${server.escapeIdentifier(loadingDatabase)} RENAME TO ${server.escapeIdentifier(warehouseDatabase)}`,
        );
    } catch (error) {
        await server.query(
            `DROP DATABASE IF EXISTS ${server.escapeIdentifier(loadingDatabase)} WITH (FORCE)`,
        );
        throw error;
    } finally {
        await server.end();
    }
}
