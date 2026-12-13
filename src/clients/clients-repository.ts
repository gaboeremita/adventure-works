import type { Queryable } from '../database/connection.ts';

export interface Client {
    id: string;
    name: string;
}

export type ClientsRepository = ReturnType<typeof createClientsRepository>;

/**
 * The SQL for the clients table.
 */
export function createClientsRepository(database: Queryable) {
    return {
        async create(name: string, tokenHash: string): Promise<Client> {
            const result = await database.query<Client>(
                'INSERT INTO clients (name, token_hash) VALUES ($1, $2) RETURNING id, name',
                [name, tokenHash],
            );

            return result.rows[0]!;
        },

        async findActiveByTokenHash(
            tokenHash: string,
        ): Promise<Client | undefined> {
            const result = await database.query<Client>(
                'SELECT id, name FROM clients WHERE token_hash = $1 AND revoked_at IS NULL',
                [tokenHash],
            );

            return result.rows[0];
        },
    };
}
