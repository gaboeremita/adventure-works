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
    const created = await app.request(
        'POST',
        '/admin/assistants',
        clientToken,
        {
            name: 'Clara',
        },
    );
    const assistant = (await created.json()) as { id: string; token: string };

    async function initialize(token: string) {
        const response = await app.request(
            'POST',
            '/mcp',
            token,
            {
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                    protocolVersion: '2025-11-25',
                    capabilities: {},
                    clientInfo: { name: 'VERA', version: '1.0.0' },
                },
            },
            { Accept: 'application/json, text/event-stream' },
        );
        const body = (await response.json()) as {
            result: {
                capabilities: Record<string, unknown>;
                instructions: string;
            };
        };

        return body.result;
    }

    await t.test(
        'a client sees the tools assistants are offered, but cannot use them',
        async () => {
            const {
                capabilities: { tools, extensions },
                instructions,
            } = await initialize(clientToken);

            assert.ok(tools);
            assert.doesNotMatch(instructions, /^# warehouse/m);
            assert.deepEqual(extensions, {
                'vera/assistant-administration': { path: '/admin' },
            });

            const response = await app.request(
                'POST',
                '/mcp',
                clientToken,
                { jsonrpc: '2.0', id: 2, method: 'tools/list' },
                { Accept: 'application/json, text/event-stream' },
            );
            const body = (await response.json()) as {
                result: { tools: { name: string }[] };
            };

            assert.deepEqual(
                body.result.tools.map((tool) => tool.name),
                ['describe_schema', 'run_query', 'request_change'],
            );

            const result = await app.callTool(clientToken, 'run_query', {
                database: 'operational',
                sql: 'SELECT 1',
            });

            assert.equal(result.isError, true);
            assert.match(result.content[0]!.text, /Only an assistant/);
        },
    );

    await t.test(
        'an assistant sees the tools and how assistants are managed',
        async () => {
            const { capabilities, instructions } = await initialize(
                assistant.token,
            );

            assert.ok(capabilities.tools);
            assert.match(
                instructions,
                /^# warehouse\n\n[^#]*You cannot read any table or view in this database\./m,
            );
            assert.deepEqual(capabilities.extensions, {
                'vera/assistant-administration': { path: '/admin' },
            });
        },
    );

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
            const result = await app.callTool(assistant.token, 'run_query', {
                database: 'operational',
                sql: 'SELECT count(*) FROM sales.salesorderheader',
            });

            assert.equal(result.isError, true);
            assert.match(result.content[0]!.text, /permission denied/);
            assert.match((await lastLoggedError()) ?? '', /permission denied/);
        },
    );

    await t.test('queries cannot write', async () => {
        const result = await app.callTool(assistant.token, 'run_query', {
            database: 'operational',
            sql: 'CREATE TEMPORARY TABLE scratch (id integer)',
        });

        assert.equal(result.isError, true);
        assert.match(result.content[0]!.text, /read-only transaction/);
    });

    await t.test('a query returns every row when asked for them', async () => {
        const sql = 'SELECT number FROM generate_series(1, 300) AS number';
        const [usual, all] = await Promise.all(
            [{}, { rows: 1000 }].map(async (more) => {
                const result = await app.callTool(
                    assistant.token,
                    'run_query',
                    { database: 'operational', sql, ...more },
                );

                return JSON.parse(result.content[0]!.text) as {
                    rows: unknown[];
                    truncated: boolean;
                };
            }),
        );

        assert.deepEqual([usual!.rows.length, usual!.truncated], [200, true]);
        assert.deepEqual([all!.rows.length, all!.truncated], [300, false]);
    });
});
