import type { Queryable } from '../database/connection.ts';

export type RolePermissionsRepository = ReturnType<
    typeof createRolePermissionsRepository
>;

/**
 * The SQL for reading what a role allows, one part at a time.
 */
export function createRolePermissionsRepository() {
    return {
        /**
         * The schemas the role has permissions in, by database and name.
         */
        async schemas(
            database: Queryable,
            roleId: string,
        ): Promise<{ database: string; schemaName: string }[]> {
            const result = await database.query<{
                database: string;
                schemaName: string;
            }>(
                `SELECT DISTINCT permission.database, permission.schema_name AS "schemaName"
                 FROM database_permission_role AS link
                 JOIN database_permissions AS permission ON permission.id = link.database_permission_id
                 WHERE link.role_id = $1
                 ORDER BY permission.database, permission.schema_name`,
                [roleId],
            );

            return result.rows;
        },

        /**
         * The tables of one schema the role has permissions on, by name, each
         * with its privileges.
         */
        async tables(
            database: Queryable,
            roleId: string,
            companyDatabase: string,
            schemaName: string,
        ): Promise<{ tableName: string; privileges: string[] }[]> {
            const result = await database.query<{
                tableName: string;
                privileges: string[];
            }>(
                `SELECT permission.table_name AS "tableName",
                        array_agg(permission.privilege::text ORDER BY permission.privilege) AS privileges
                 FROM database_permission_role AS link
                 JOIN database_permissions AS permission ON permission.id = link.database_permission_id
                 WHERE link.role_id = $1 AND permission.database::text = $2 AND permission.schema_name = $3
                 GROUP BY permission.table_name
                 ORDER BY permission.table_name`,
                [roleId, companyDatabase, schemaName],
            );

            return result.rows;
        },

        /**
         * The apps the role has permissions in, by name. An app permission is
         * named `<app>.<action>`.
         */
        async apps(database: Queryable, roleId: string): Promise<string[]> {
            const result = await database.query<{ app: string }>(
                `SELECT DISTINCT split_part(permission.name, '.', 1) AS app
                 FROM app_permission_role AS link
                 JOIN app_permissions AS permission ON permission.id = link.app_permission_id
                 WHERE link.role_id = $1
                 ORDER BY app`,
                [roleId],
            );

            return result.rows.map(({ app }) => app);
        },

        /**
         * What the role may do in one app, by action.
         */
        async appActions(
            database: Queryable,
            roleId: string,
            app: string,
        ): Promise<{ name: string; description: string }[]> {
            const result = await database.query<{
                name: string;
                description: string;
            }>(
                `SELECT split_part(permission.name, '.', 2) AS name, permission.description
                 FROM app_permission_role AS link
                 JOIN app_permissions AS permission ON permission.id = link.app_permission_id
                 WHERE link.role_id = $1 AND split_part(permission.name, '.', 1) = $2
                 ORDER BY permission.name`,
                [roleId, app],
            );

            return result.rows;
        },
    };
}
