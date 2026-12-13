import { createPool, setting } from '../../database/connection.ts';
import { DatabaseSeeder } from '../../database/seeders/database-seeder.ts';
import { AppPermissionsSeeder } from '../../database/seeders/app-permissions-seeder.ts';
import { DatabasePermissionsSeeder } from '../../database/seeders/database-permissions-seeder.ts';
import { RolesSeeder } from '../../database/seeders/roles-seeder.ts';
import type { SeederClass } from '../../database/seeders/seeder.ts';

const seeders: Record<string, SeederClass> = {
    DatabaseSeeder,
    DatabasePermissionsSeeder,
    AppPermissionsSeeder,
    RolesSeeder,
};

/**
 * `npm run command seed [seeder]`: runs DatabaseSeeder, or the seeder named,
 * such as RolesSeeder.
 */
export async function seedCommand(args: string[]): Promise<void> {
    const name = args[0] ?? 'DatabaseSeeder';
    const SeederToRun = seeders[name];

    if (!SeederToRun) {
        throw new Error(
            `Unknown seeder ${name}. Seeders: ${Object.keys(seeders).join(', ')}`,
        );
    }

    const pool = createPool(setting('DB_MCP_DATABASE'));

    try {
        await new SeederToRun(pool).run();
        console.log(`Seeded ${name}`);
    } finally {
        await pool.end();
    }
}
