import { generateToken, hashToken } from '../tokens.ts';
import type { Client, ClientsRepository } from './clients-repository.ts';

export type ClientsService = ReturnType<typeof createClientsService>;

/**
 * Registers client applications and recognises them by their tokens.
 */
export function createClientsService({
    clients,
}: {
    clients: ClientsRepository;
}) {
    return {
        /**
         * Registers a client and returns it with its token. Only the token's hash
         * is stored, so the token cannot be shown again.
         */
        async register(name: string): Promise<Client & { token: string }> {
            const token = generateToken();
            const client = await clients.create(name, hashToken(token));

            return { ...client, token };
        },

        /**
         * The client a token belongs to, unless it is unknown or revoked.
         */
        async authenticate(token: string): Promise<Client | undefined> {
            return clients.findActiveByTokenHash(hashToken(token));
        },
    };
}
