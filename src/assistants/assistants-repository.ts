import type { Queryable } from '../database/connection.ts';

export interface Assistant {
    id: string;
    name: string;
    databaseRole: string | null;
    createdAt: Date;
}

export type AssistantsRepository = ReturnType<
    typeof createAssistantsRepository
>;

/**
 * The SQL for the assistants table. Each function takes the connection to run
 * on, so a service can put several of them in one transaction.
 */
export function createAssistantsRepository() {
    return {
        async create(
            database: Queryable,
            assistant: {
                clientId: string;
                name: string;
                databaseRole: string | null;
                databasePassword: string | null;
                tokenHash: string;
            },
        ): Promise<Assistant> {
            const result = await database.query<Assistant>(
                `INSERT INTO assistants (client_id, name, database_role, database_password, token_hash)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id, name, database_role AS "databaseRole", created_at AS "createdAt"`,
                [
                    assistant.clientId,
                    assistant.name,
                    assistant.databaseRole,
                    assistant.databasePassword,
                    assistant.tokenHash,
                ],
            );

            return result.rows[0]!;
        },

        /**
         * Marks a client's active assistant as revoked and returns it, or nothing
         * when the client has no such active assistant.
         */
        async revoke(
            database: Queryable,
            clientId: string,
            assistantId: string,
        ): Promise<Assistant | undefined> {
            const result = await database.query<Assistant>(
                `UPDATE assistants SET revoked_at = now()
                 WHERE id = $1 AND client_id = $2 AND revoked_at IS NULL
                 RETURNING id, name, database_role AS "databaseRole", created_at AS "createdAt"`,
                [assistantId, clientId],
            );

            return result.rows[0];
        },
    };
}
