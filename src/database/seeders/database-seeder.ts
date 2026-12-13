import { AppPermissionsSeeder } from './app-permissions-seeder.ts';
import { DatabasePermissionsSeeder } from './database-permissions-seeder.ts';
import { RolesSeeder } from './roles-seeder.ts';
import { Seeder } from './seeder.ts';

/**
 * Runs every seeder, in order. `npm run command seed` runs this one.
 */
export class DatabaseSeeder extends Seeder {
    async run(): Promise<void> {
        await this.call([
            DatabasePermissionsSeeder,
            AppPermissionsSeeder,
            RolesSeeder,
        ]);
    }
}
