import type { Queryable } from '../database/connection.ts';

export interface Role {
    id: string;
    name: string;
}

export interface RoleWithPermissions extends Role {
    databasePermissions: {
        database: string;
        schemaName: string;
        tableName: string;
        privilege: string;
    }[];
    appPermissions: { name: string; description: string }[];
}

export type RolesRepository = ReturnType<typeof createRolesRepository>;

/**
 * The SQL for roles and the roles given to assistants. Each function takes the
 * connection to run on, so a service can put several of them in one
 * transaction.
 */
export function createRolesRepository() {
    return {
        /**
         * Every role with its database and app permissions, by name.
         */
        async all(database: Queryable): Promise<RoleWithPermissions[]> {
            const result = await database.query<RoleWithPermissions>(
                `SELECT role.id, role.name,
                        COALESCE((SELECT json_agg(json_build_object(
                                     'database', permission.database, 'schemaName', permission.schema_name,
                                     'tableName', permission.table_name, 'privilege', permission.privilege)
                                   ORDER BY permission.database, permission.schema_name, permission.table_name, permission.privilege)
                                  FROM database_permission_role AS link
                                  JOIN database_permissions AS permission ON permission.id = link.database_permission_id
                                  WHERE link.role_id = role.id), '[]') AS "databasePermissions",
                        COALESCE((SELECT json_agg(json_build_object('name', permission.name, 'description', permission.description)
                                   ORDER BY permission.name)
                                  FROM app_permission_role AS link
                                  JOIN app_permissions AS permission ON permission.id = link.app_permission_id
                                  WHERE link.role_id = role.id), '[]') AS "appPermissions"
                 FROM roles AS role
                 ORDER BY role.name`,
            );

            return result.rows;
        },

        /**
         * The roles with the given ids that exist, with their database roles.
         */
        async find(
            database: Queryable,
            roleIds: string[],
        ): Promise<(Role & { databaseRole: string | null })[]> {
            const result = await database.query<
                Role & { databaseRole: string | null }
            >(
                `SELECT id, name, database_role AS "databaseRole" FROM roles WHERE id = ANY($1::bigint[])`,
                [roleIds],
            );

            return result.rows;
        },

        /**
         * The roles given to an assistant, with their database roles, by name.
         */
        async forAssistant(
            database: Queryable,
            assistantId: string,
        ): Promise<(Role & { databaseRole: string | null })[]> {
            const result = await database.query<
                Role & { databaseRole: string | null }
            >(
                `SELECT role.id, role.name, role.database_role AS "databaseRole"
                 FROM assistant_role
                 JOIN roles AS role ON role.id = assistant_role.role_id
                 WHERE assistant_role.assistant_id = $1
                 ORDER BY role.name`,
                [assistantId],
            );

            return result.rows;
        },

        /**
         * Gives an assistant exactly the given roles.
         */
        async replaceForAssistant(
            database: Queryable,
            assistantId: string,
            roleIds: string[],
        ): Promise<void> {
            await database.query(
                'DELETE FROM assistant_role WHERE assistant_id = $1 AND role_id <> ALL($2::bigint[])',
                [assistantId, roleIds],
            );
            await database.query(
                `INSERT INTO assistant_role (assistant_id, role_id)
                 SELECT $1, unnest($2::bigint[])
                 ON CONFLICT DO NOTHING`,
                [assistantId, roleIds],
            );
        },
    };
}
