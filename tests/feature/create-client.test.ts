import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClientsRepository } from '../../src/clients/clients-repository.ts';
import { createClientsService } from '../../src/clients/clients-service.ts';
import { createPool, setting } from '../../src/database/connection.ts';
import { hashToken } from '../../src/tokens.ts';

await test('clients', async (t) => {
    const pool = createPool(setting('DB_MCP_DATABASE'));
    t.after(() => pool.end());
    const clients = createClientsService({
        clients: createClientsRepository(pool),
    });

    await t.test(
        'registering a client stores the hash of its token, never the token',
        async () => {
            const { id, token } = await clients.register('VERA');

            const result = await pool.query(
                'SELECT name, token_hash, revoked_at FROM clients WHERE id = $1',
                [id],
            );

            assert.deepEqual(result.rows, [
                {
                    name: 'VERA',
                    token_hash: hashToken(token),
                    revoked_at: null,
                },
            ]);
            assert.notEqual(result.rows[0]?.token_hash, token);
        },
    );

    await t.test('every client gets a different token', async () => {
        const first = await clients.register('First');
        const second = await clients.register('Second');

        assert.notEqual(first.token, second.token);
    });

    await t.test(
        'a token authenticates its client until the client is revoked',
        async () => {
            const { id, token } = await clients.register('Revoked later');

            assert.equal((await clients.authenticate(token))?.id, id);

            await pool.query(
                'UPDATE clients SET revoked_at = now() WHERE id = $1',
                [id],
            );

            assert.equal(await clients.authenticate(token), undefined);
        },
    );
});
