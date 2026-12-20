import type pg from 'pg';
import type { ActionsRepository } from '../actions/actions-repository.ts';
import { withTransaction } from '../database/connection.ts';
import { NotFoundError } from '../errors.ts';
import { encrypt } from '../encryption.ts';
import { generateToken, hashToken } from '../tokens.ts';
import type {
    Assistant,
    AssistantsRepository,
} from './assistants-repository.ts';
import type { DatabaseRoles } from '../database/database-roles.ts';

export type AssistantsService = ReturnType<typeof createAssistantsService>;

/**
 * Creates and revokes the assistants that a client manages.
 */
export function createAssistantsService({
    pool,
    assistants,
    actions,
    roles,
}: {
    pool: pg.Pool;
    assistants: AssistantsRepository;
    actions: ActionsRepository;
    roles: DatabaseRoles;
}) {
    return {
        /**
         * Creates an assistant with its own database role, which can log in with
         * a random password stored encrypted, and returns it with its token. The
         * row and the role are created together or not at all. Only the token's
         * hash is stored, so the token cannot be shown again.
         */
        async create(
            clientId: string,
            name: string,
        ): Promise<Assistant & { token: string }> {
            const token = generateToken();
            const databaseRole = roles.newName('assistant');
            const databasePassword = generateToken();

            const assistant = await withTransaction(
                pool,
                async (connection) => {
                    await roles.create(
                        connection,
                        databaseRole,
                        databasePassword,
                    );

                    return assistants.create(connection, {
                        clientId,
                        name,
                        databaseRole,
                        databasePassword: encrypt(databasePassword),
                        tokenHash: hashToken(token),
                    });
                },
            );

            return { ...assistant, token };
        },

        /**
         * Revokes one of the client's assistants: its token stops working, its
         * role is dropped and the changes it is waiting for are canceled. An assistant of another client, an unknown one and one
         * already revoked are all reported as not found.
         */
        async revoke(clientId: string, assistantId: string): Promise<void> {
            await withTransaction(pool, async (connection) => {
                const assistant = await assistants.revoke(
                    connection,
                    clientId,
                    assistantId,
                );

                if (!assistant) {
                    throw new NotFoundError('Assistant not found');
                }

                await actions.cancelWaiting(connection, assistantId);

                if (assistant.databaseRole) {
                    await roles.drop(connection, assistant.databaseRole);
                }
            });
        },
    };
}
