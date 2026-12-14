import type pg from 'pg';
import type { AssistantsRepository } from '../assistants/assistants-repository.ts';
import { withTransaction } from '../database/connection.ts';
import type { DatabaseRoles } from '../database/database-roles.ts';
import { NotFoundError, ValidationError } from '../errors.ts';
import type {
    Role,
    RoleWithPermissions,
    RolesRepository,
} from './roles-repository.ts';

export type RolesService = ReturnType<typeof createRolesService>;

/**
 * Lists the roles and gives them to a client's assistants.
 */
export function createRolesService({
    pool,
    roles,
    assistants,
    databaseRoles,
}: {
    pool: pg.Pool;
    roles: RolesRepository;
    assistants: AssistantsRepository;
    databaseRoles: DatabaseRoles;
}) {
    return {
        async list(): Promise<RoleWithPermissions[]> {
            return roles.all(pool);
        },

        /**
         * The roles of one of the client's assistants. An assistant of another
         * client, an unknown one and a revoked one are reported as not found.
         */
        async forAssistant(
            clientId: string,
            assistantId: string,
        ): Promise<Role[]> {
            if (!(await assistants.findActive(pool, clientId, assistantId))) {
                throw new NotFoundError('Assistant not found');
            }

            return (await roles.forAssistant(pool, assistantId)).map(
                ({ id, name }) => ({ id, name }),
            );
        },

        /**
         * Gives one of the client's assistants exactly the given roles, and makes
         * its database role a member of theirs and of no other, so it can do
         * exactly what they allow. Both change together or not at all.
         */
        async replaceForAssistant(
            clientId: string,
            assistantId: string,
            roleIds: string[],
        ): Promise<Role[]> {
            const wanted = [...new Set(roleIds)];

            return withTransaction(pool, async (connection) => {
                const assistant = await assistants.findActive(
                    connection,
                    clientId,
                    assistantId,
                );

                if (!assistant) {
                    throw new NotFoundError('Assistant not found');
                }

                const found = await roles.find(connection, wanted);
                const unknown = wanted.filter(
                    (id) => !found.some((role) => role.id === id),
                );

                if (unknown.length > 0) {
                    throw new ValidationError([
                        {
                            code: 'custom',
                            path: ['roleIds'],
                            message: `Unknown roles: ${unknown.join(', ')}`,
                            input: roleIds,
                        },
                    ]);
                }

                const current = await roles.forAssistant(
                    connection,
                    assistantId,
                );

                if (assistant.databaseRole) {
                    for (const role of current) {
                        if (role.databaseRole && !wanted.includes(role.id)) {
                            await databaseRoles.removeMember(
                                connection,
                                role.databaseRole,
                                assistant.databaseRole,
                            );
                        }
                    }

                    for (const role of found) {
                        if (
                            role.databaseRole &&
                            !current.some(({ id }) => id === role.id)
                        ) {
                            await databaseRoles.addMember(
                                connection,
                                role.databaseRole,
                                assistant.databaseRole,
                            );
                        }
                    }
                }

                await roles.replaceForAssistant(
                    connection,
                    assistantId,
                    wanted,
                );

                return found
                    .map(({ id, name }) => ({ id, name }))
                    .sort((a, b) => a.name.localeCompare(b.name));
            });
        },
    };
}
