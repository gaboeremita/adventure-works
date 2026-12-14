import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClientsRepository } from '../../src/clients/clients-repository.ts';
import { createClientsService } from '../../src/clients/clients-service.ts';
import pg from 'pg';
import { connectionConfig, setting } from '../../src/database/connection.ts';
import { decrypt } from '../../src/encryption.ts';
import { hashToken } from '../../src/tokens.ts';
import { startTestApp } from '../support/test-app.ts';

await test('assistants', async (t) => {
    const app = await startTestApp();
    t.after(() => app.close());
    const clients = createClientsService({
        clients: createClientsRepository(app.pool),
    });
    const clientToken = (await clients.register('VERA')).token;
    const otherClientToken = (await clients.register('Another app')).token;

    function request(
        method: string,
        path: string,
        token: string | undefined,
        body?: unknown,
    ): Promise<Response> {
        return fetch(app.url(path), {
            method,
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    }

    async function roleExists(name: string): Promise<boolean> {
        const result = await app.pool.query(
            'SELECT 1 FROM pg_roles WHERE rolname = $1',
            [name],
        );

        return result.rowCount === 1;
    }

    async function createAssistant(
        token: string,
        name: string,
    ): Promise<{ id: string; token: string }> {
        const response = await request('POST', '/admin/assistants', token, {
            name,
        });
        assert.equal(response.status, 201);

        return (await response.json()) as { id: string; token: string };
    }

    await t.test('the admin routes require a client token', async () => {
        const missing = await request('POST', '/admin/assistants', undefined, {
            name: 'Clara',
        });
        const unknown = await request(
            'POST',
            '/admin/assistants',
            'not-a-token',
            {
                name: 'Clara',
            },
        );

        assert.equal(missing.status, 401);
        assert.equal(missing.headers.get('WWW-Authenticate'), 'Bearer');
        assert.equal(unknown.status, 401);
    });

    await t.test('a revoked client token is refused', async () => {
        const clients = createClientsService({
            clients: createClientsRepository(app.pool),
        });
        const { id, token } = await clients.register('Revoked app');
        await app.pool.query(
            'UPDATE clients SET revoked_at = now() WHERE id = $1',
            [id],
        );

        const response = await request('POST', '/admin/assistants', token, {
            name: 'Clara',
        });

        assert.equal(response.status, 401);
    });

    await t.test(
        'creating an assistant returns its token once and gives it a role that logs in with its stored password',
        async () => {
            const response = await request(
                'POST',
                '/admin/assistants',
                clientToken,
                {
                    name: '  Clara  ',
                },
            );
            const body = (await response.json()) as {
                id: string;
                name: string;
                token: string;
            };

            assert.equal(response.status, 201);
            assert.equal(body.name, 'Clara');

            const stored = await app.pool.query(
                'SELECT token_hash, database_role, database_password FROM assistants WHERE id = $1',
                [body.id],
            );
            assert.equal(stored.rows[0]?.token_hash, hashToken(body.token));

            const login = {
                ...connectionConfig('postgres'),
                user: stored.rows[0]?.database_role,
                password: decrypt(stored.rows[0]?.database_password),
            };
            const asAssistant = new pg.Client(login);
            await asAssistant.connect();
            const session = await asAssistant.query(
                'SELECT current_user, rolsuper FROM pg_roles WHERE rolname = current_user',
            );
            await asAssistant.end();
            assert.deepEqual(session.rows, [
                {
                    current_user: stored.rows[0]?.database_role,
                    rolsuper: false,
                },
            ]);

            await assert.rejects(
                new pg.Client({
                    ...login,
                    database: setting('DB_MCP_DATABASE'),
                }).connect(),
                /permission denied for database/,
            );
        },
    );

    await t.test('an assistant needs a name', async () => {
        const empty = await request('POST', '/admin/assistants', clientToken, {
            name: '   ',
        });
        const missing = await request(
            'POST',
            '/admin/assistants',
            clientToken,
            {},
        );

        assert.equal(empty.status, 422);
        assert.equal(missing.status, 422);
    });

    await t.test(
        'revoking an assistant marks it revoked and drops its role',
        async () => {
            const assistant = await createAssistant(clientToken, 'To revoke');
            const { rows } = await app.pool.query(
                'SELECT database_role FROM assistants WHERE id = $1',
                [assistant.id],
            );

            const response = await request(
                'DELETE',
                `/admin/assistants/${assistant.id}`,
                clientToken,
            );

            assert.equal(response.status, 204);
            const revoked = await app.pool.query(
                'SELECT revoked_at FROM assistants WHERE id = $1',
                [assistant.id],
            );
            assert.notEqual(revoked.rows[0]?.revoked_at, null);
            assert.equal(await roleExists(rows[0]?.database_role), false);
        },
    );

    await t.test(
        "a client cannot revoke another client's assistant",
        async () => {
            const assistant = await createAssistant(clientToken, 'Not yours');
            const { rows } = await app.pool.query(
                'SELECT database_role FROM assistants WHERE id = $1',
                [assistant.id],
            );

            const response = await request(
                'DELETE',
                `/admin/assistants/${assistant.id}`,
                otherClientToken,
            );

            assert.equal(response.status, 404);
            assert.equal(await roleExists(rows[0]?.database_role), true);
        },
    );

    await t.test(
        'revoking an unknown or already revoked assistant is not found',
        async () => {
            const assistant = await createAssistant(
                clientToken,
                'Revoked twice',
            );
            await request(
                'DELETE',
                `/admin/assistants/${assistant.id}`,
                clientToken,
            );

            const again = await request(
                'DELETE',
                `/admin/assistants/${assistant.id}`,
                clientToken,
            );
            const unknown = await request(
                'DELETE',
                '/admin/assistants/999999',
                clientToken,
            );
            const malformed = await request(
                'DELETE',
                '/admin/assistants/clara',
                clientToken,
            );

            assert.equal(again.status, 404);
            assert.equal(unknown.status, 404);
            assert.equal(malformed.status, 404);
        },
    );
});
