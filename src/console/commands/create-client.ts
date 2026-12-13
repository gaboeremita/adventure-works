import { createClientsRepository } from '../../clients/clients-repository.ts';
import { createClientsService } from '../../clients/clients-service.ts';
import { createPool, setting } from '../../database/connection.ts';

/**
 * `npm run command create-client <name>`: registers a client and prints its
 * token once.
 */
export async function createClientCommand(args: string[]): Promise<void> {
    const name = args.join(' ').trim();

    if (!name) {
        throw new Error('Usage: npm run command create-client <name>');
    }

    const pool = createPool(setting('DB_MCP_DATABASE'));

    try {
        const clients = createClientsService({
            clients: createClientsRepository(pool),
        });
        const { id, token } = await clients.register(name);

        console.log(`Created client ${id}: ${name}`);
        console.log(`Token, shown only this once: ${token}`);
    } finally {
        await pool.end();
    }
}
