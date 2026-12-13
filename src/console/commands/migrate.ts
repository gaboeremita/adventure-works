import { runMigrations } from '../../database/migrate.ts';

/**
 * `npm run command migrate`: applies every pending migration to the MCP server
 * database and lists the ones it applied.
 */
export async function migrateCommand(): Promise<void> {
    const applied = await runMigrations();

    if (applied.length === 0) {
        console.log('Nothing to migrate');
        return;
    }

    for (const name of applied) {
        console.log(`Migrated ${name}`);
    }
}
