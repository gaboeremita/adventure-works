import type pg from 'pg';
import { NotFoundError } from '../errors.ts';
import type { RolePermissionsRepository } from './role-permissions-repository.ts';
import type { RolesRepository } from './roles-repository.ts';

/**
 * What is inside a group of permissions: more groups, permissions, or both.
 */
export interface PermissionGroupContents {
    groups: PermissionGroup[];
    permissions: { name: string; description?: string }[];
}

/**
 * A named group. One with a `key` has its contents read separately, by that
 * key; any other comes with them.
 */
export type PermissionGroup =
    | { name: string; key: string }
    | ({ name: string } & PermissionGroupContents);

export type RolePermissionsService = ReturnType<
    typeof createRolePermissionsService
>;

const APPS = 'apps';

/**
 * Reads what a role allows one group at a time, so no answer carries all of a
 * role's permissions.
 */
export function createRolePermissionsService({
    pool,
    roles,
    rolePermissions,
}: {
    pool: pg.Pool;
    roles: RolesRepository;
    rolePermissions: RolePermissionsRepository;
}) {
    async function overview(roleId: string): Promise<PermissionGroupContents> {
        const [schemas, apps] = await Promise.all([
            rolePermissions.schemas(pool, roleId),
            rolePermissions.apps(pool, roleId),
        ]);
        const groups = Object.entries(
            Object.groupBy(schemas, ({ database }) => database),
        ).map(([database, inDatabase = []]) => ({
            name: database,
            groups: inDatabase.map(({ schemaName }) => ({
                name: schemaName,
                key: `${database}/${schemaName}`,
            })),
            permissions: [],
        }));

        if (apps.length > 0) {
            groups.push({
                name: APPS,
                groups: apps.map((app) => ({
                    name: app,
                    key: `${APPS}/${app}`,
                })),
                permissions: [],
            });
        }

        return { groups, permissions: [] };
    }

    async function schemaContents(
        roleId: string,
        database: string,
        schemaName: string,
    ): Promise<PermissionGroupContents> {
        const tables = await rolePermissions.tables(
            pool,
            roleId,
            database,
            schemaName,
        );

        return {
            groups: tables.map(({ tableName, privileges }) => ({
                name: tableName,
                groups: [],
                permissions: privileges.map((privilege) => ({
                    name: privilege === 'select' ? 'read' : privilege,
                })),
            })),
            permissions: [],
        };
    }

    return {
        /**
         * The contents of one of the role's groups, or its outermost groups
         * when no key is given. A group the role has nothing in is reported as
         * not found.
         */
        async contents(
            roleId: string,
            key?: string,
        ): Promise<PermissionGroupContents> {
            if ((await roles.find(pool, [roleId])).length === 0) {
                throw new NotFoundError('Role not found');
            }

            if (key === undefined) {
                return overview(roleId);
            }

            const [parent = '', name = ''] = key.split('/');
            const contents =
                parent === APPS
                    ? {
                          groups: [],
                          permissions: await rolePermissions.appActions(
                              pool,
                              roleId,
                              name,
                          ),
                      }
                    : await schemaContents(roleId, parent, name);

            if (contents.groups.length + contents.permissions.length === 0) {
                throw new NotFoundError('Permission group not found');
            }

            return contents;
        },
    };
}
