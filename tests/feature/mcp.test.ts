import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClientsRepository } from '../../src/clients/clients-repository.ts';
import { createClientsService } from '../../src/clients/clients-service.ts';
import { startTestApp } from '../support/test-app.ts';

await test('mcp', async (t) => {
    const app = await startTestApp();
    t.after(() => app.close());
    const clients = createClientsService({
        clients: createClientsRepository(app.pool),
    });
    const clientToken = (await clients.register('VERA')).token;
    const created = await fetch(app.url('/admin/assistants'), {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${clientToken}`,
        },
        body: JSON.stringify({ name: 'Clara' }),
    });
    const assistant = (await created.json()) as { id: string; token: string };

    async function callTool(
        name: string,
        args: Record<string, unknown>,
    ): Promise<{ isError?: boolean; content: { text: string }[] }> {
        const response = await fetch(app.url('/mcp'), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/event-stream',
                Authorization: `Bearer ${assistant.token}`,
            },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'tools/call',
                params: { name, arguments: args },
            }),
        });
        const body = (await response.json()) as {
            result?: { isError?: boolean; content: { text: string }[] };
            error?: unknown;
        };
        assert.ok(body.result, JSON.stringify(body));

        return body.result;
    }

    async function lastLoggedError(): Promise<string | null> {
        const result = await app.pool.query<{ error: string | null }>(
            'SELECT error FROM queries WHERE assistant_id = $1 ORDER BY id DESC LIMIT 1',
            [assistant.id],
        );

        return result.rows[0]?.error ?? null;
    }

    await t.test(
        "a query on a table outside the assistant's roles is refused and logged",
        async () => {
            const result = await callTool('run_query', {
                database: 'operational',
                sql: 'SELECT count(*) FROM sales.salesorderheader',
            });

            assert.equal(result.isError, true);
            assert.match(result.content[0]!.text, /permission denied/);
            assert.match((await lastLoggedError()) ?? '', /permission denied/);
        },
    );

    await t.test('queries cannot write', async () => {
        const result = await callTool('run_query', {
            database: 'operational',
            sql: 'CREATE TEMPORARY TABLE scratch (id integer)',
        });

        assert.equal(result.isError, true);
        assert.match(result.content[0]!.text, /read-only transaction/);
    });
});
