import { loadCompany } from '../../company.ts';
import { withTransaction } from '../connection.ts';
import { createDatabaseRoles } from '../database-roles.ts';
import { applyRoleGrants } from '../../roles/role-grants.ts';
import { appPermissions } from './app-permissions-seeder.ts';
import { Seeder } from './seeder.ts';

/**
 * The app permissions of each role. The Administrator and Executive assistant
 * roles have every one; the others can read email, the calendar and Slack.
 */
const everyAppPermission = Object.keys(appPermissions);
const readAppPermissions = ['email.read', 'calendar.read', 'slack.read'];

const roleAppPermissions: Record<string, string[]> = {
    Administrator: everyAppPermission,
    'Executive assistant': everyAppPermission,
};

/**
 * Adds the company's starting roles, each with its own database role, its database
 * permissions and its app permissions, then grants the database permissions in
 * the company databases. Needs DatabasePermissionsSeeder and
 * AppPermissionsSeeder to have run. Roles that already exist keep their
 * database role, and gain any permission listed here that they lack.
 */
export class RolesSeeder extends Seeder {
    async run(): Promise<void> {
        const databaseRoles = createDatabaseRoles();
        const { roles, restrictedTables } = await loadCompany();

        await withTransaction(this.pool, async (connection) => {
            for (const [name, rules] of Object.entries(roles)) {
                const existing = await connection.query<{ id: string }>(
                    'SELECT id FROM roles WHERE name = $1',
                    [name],
                );
                let roleId = existing.rows[0]?.id;

                if (!roleId) {
                    const databaseRole = databaseRoles.newName('role');
                    await databaseRoles.create(connection, databaseRole);
                    const created = await connection.query<{ id: string }>(
                        'INSERT INTO roles (name, database_role) VALUES ($1, $2) RETURNING id',
                        [name, databaseRole],
                    );
                    roleId = created.rows[0]!.id;
                }

                for (const rule of rules) {
                    await connection.query(
                        `INSERT INTO database_permission_role (database_permission_id, role_id)
                         SELECT id, $1 FROM database_permissions
                         WHERE database = $2
                           AND ($3::text IS NULL OR schema_name = $3)
                           AND ($4::text[] IS NULL OR table_name = ANY ($4))
                           AND privilege::text = ANY ($5)
                           AND ($6 OR schema_name || '.' || table_name <> ALL ($7))
                         ON CONFLICT DO NOTHING`,
                        [
                            roleId,
                            rule.database,
                            rule.schema ?? null,
                            rule.tables ?? null,
                            rule.privileges,
                            name === 'Administrator',
                            restrictedTables,
                        ],
                    );

                    const missing = await connection.query<{ name: string }>(
                        `SELECT wanted AS name
                         FROM unnest(coalesce($3::text[], ARRAY[coalesce($2, '*')])) AS wanted
                         WHERE NOT EXISTS (
                             SELECT 1 FROM database_permissions
                             WHERE database = $1
                               AND ($2::text IS NULL OR schema_name = $2)
                               AND ($3::text[] IS NULL OR table_name = wanted))`,
                        [
                            rule.database,
                            rule.schema ?? null,
                            rule.tables ?? null,
                        ],
                    );

                    if (missing.rows.length > 0) {
                        throw new Error(
                            `${name}: no permissions in the ${rule.database} database for ${missing.rows
                                .map((row) => row.name)
                                .join(
                                    ', ',
                                )}. Run DatabasePermissionsSeeder first.`,
                        );
                    }
                }

                await connection.query(
                    `INSERT INTO app_permission_role (app_permission_id, role_id)
                     SELECT id, $1 FROM app_permissions WHERE name = ANY ($2)
                     ON CONFLICT DO NOTHING`,
                    [roleId, roleAppPermissions[name] ?? readAppPermissions],
                );
            }
        });

        await applyRoleGrants(this.pool);
    }
}
