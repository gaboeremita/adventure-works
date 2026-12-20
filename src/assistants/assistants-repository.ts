import type { Queryable } from '../database/connection.ts';

export interface Assistant {
    id: string;
    name: string;
    databaseRole: string | null;
    createdAt: Date;
}

/**
 * An assistant with its database login. The password is encrypted.
 */
export interface AssistantLogin extends Assistant {
    databasePassword: string | null;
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
         * The assistant a token hash belongs to, unless it is unknown or revoked,
         * with its database login.
         */
        async findActiveByTokenHash(
            database: Queryable,
            tokenHash: string,
        ): Promise<AssistantLogin | undefined> {
            const result = await database.query<AssistantLogin>(
                `SELECT id, name, database_role AS "databaseRole", database_password AS "databasePassword",
                        created_at AS "createdAt"
                 FROM assistants
                 WHERE token_hash = $1 AND revoked_at IS NULL`,
                [tokenHash],
            );

            return result.rows[0];
        },

        /**
         * One of a client's assistants that is not revoked, with its database
         * login, or nothing.
         */
        async findActive(
            database: Queryable,
            clientId: string,
            assistantId: string,
        ): Promise<AssistantLogin | undefined> {
            const result = await database.query<AssistantLogin>(
                `SELECT id, name, database_role AS "databaseRole", database_password AS "databasePassword",
                        created_at AS "createdAt"
                 FROM assistants
                 WHERE id = $1 AND client_id = $2 AND revoked_at IS NULL`,
                [assistantId, clientId],
            );

            return result.rows[0];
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
