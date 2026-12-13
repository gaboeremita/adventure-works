import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { connectionConfig, setting } from './database.ts';

/**
 * Applies every pending migration in the migrations folder to the MCP server
 * database named by DB_MCP_DATABASE, and returns the names of those applied.
 */
export async function runMigrations(): Promise<string[]> {
    const applied = await runner({
        databaseUrl: connectionConfig(setting('DB_MCP_DATABASE')),
        dir: fileURLToPath(new URL('../migrations', import.meta.url)),
        direction: 'up',
        migrationsTable: 'pgmigrations',
        log: () => {},
    });

    return applied.map((migration) => migration.name);
}
