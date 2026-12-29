import { readFile } from 'node:fs/promises';
import { companyDirectory } from '../../company.ts';
import { connect, createPool, setting } from '../../database/connection.ts';
import { applyRoleGrants } from '../../roles/role-grants.ts';

async function runFile(
    client: { query(sql: string): Promise<unknown> },
    name: string,
): Promise<void> {
    await client.query(
        await readFile(
            new URL(`warehouse/${name}`, companyDirectory()),
            'utf8',
        ),
    );
}

/**
 * Rebuilds the warehouse from the operational database as it is now, with the
 * company's schema.sql, load.sql and comments.sql.
 *
 * The new warehouse is built in a separate database and renamed into place once
 * it is complete, so queries keep reading the previous warehouse until then. If
 * the build fails, the previous warehouse is left as it is. The new warehouse
 * starts without grants, so the roles' warehouse permissions are granted again.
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

        const mcp = createPool(setting('DB_MCP_DATABASE'));

        try {
            await applyRoleGrants(mcp, { database: 'warehouse' });
        } finally {
            await mcp.end();
        }
    } catch (error) {
        await server.query(
            `DROP DATABASE IF EXISTS ${server.escapeIdentifier(loadingDatabase)} WITH (FORCE)`,
        );
        throw error;
    } finally {
        await server.end();
    }
}
