import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClientsRepository } from '../../src/clients/clients-repository.ts';
import { createClientsService } from '../../src/clients/clients-service.ts';
import { createRole, startTestApp } from '../support/test-app.ts';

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

    const salesRole = await createRole(
        app.pool,
        'Test shops',
        'warehouse',
        'public',
        ['fact_sales', 'fact_stock', 'fact_jobs'],
        ['select'],
    );
    const giveSalesRole = () =>
        app.request(
            'PUT',
            `/admin/assistants/${assistant.id}/roles`,
            clientToken,
            { roleIds: [salesRole] },
        );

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
                [
                    'describe_schema',
                    'describe_measures',
                    'query_measures',
                    'run_query',
                    'request_change',
                ],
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

    await t.test(
        'a result that is too large is refused with how to ask for less, and fewer of its rows are returned',
        async () => {
            const large = {
                database: 'operational',
                sql: "SELECT number, repeat('x', 1000) AS note FROM generate_series(1, 20000) AS number",
            };
            const refused = await app.callTool(assistant.token, 'run_query', {
                ...large,
                rows: 20000,
            });

            assert.equal(refused.isError, true);
            assert.match(
                refused.content[0]!.text,
                /too large to return: it has at least [\d,]+ rows of 2 columns.*Its columns: number, note\n/s,
            );
            assert.match((await lastLoggedError()) ?? '', /too large/);

            const some = await app.callTool(
                assistant.token,
                'run_query',
                large,
            );
            const { rows, truncated, rowCount, note } = JSON.parse(
                some.content[0]!.text,
            ) as Record<string, unknown> & { rows: unknown[] };

            assert.deepEqual(
                [rows.length, truncated, rowCount],
                [200, true, undefined],
            );
            assert.match(String(note), /at least [\d,]+ rows/);

            const oneHugeRow = await app.callTool(
                assistant.token,
                'run_query',
                {
                    database: 'operational',
                    sql: "SELECT repeat('x', 9000000) AS note",
                },
            );

            assert.equal(oneHugeRow.isError, true);
            assert.ok(oneHugeRow.content[0]!.text.length < 3000);
        },
    );

    await t.test(
        'measures are calculated for the assistants who can read their tables',
        async () => {
            const refused = await app.callTool(
                assistant.token,
                'query_measures',
                { dataset: 'sales', measures: ['sales'] },
            );
            const hidden = await app.callTool(
                assistant.token,
                'describe_measures',
                {},
            );

            assert.equal(refused.isError, true);
            assert.match(refused.content[0]!.text, /permission denied/);
            assert.match(hidden.content[0]!.text, /cannot read the tables/);

            await giveSalesRole();
            const described = await app.callTool(
                assistant.token,
                'describe_measures',
                {},
            );
            const result = await app.callTool(
                assistant.token,
                'query_measures',
                {
                    dataset: 'sales',
                    measures: ['sales', 'average_sale'],
                    splits: ['shop'],
                },
            );
            const { sql, note, ...answer } = JSON.parse(
                result.content[0]!.text,
            ) as Record<string, string>;

            assert.match(
                described.content[0]!.text,
                /average_sale \(its rows do not add up\)/,
            );
            assert.deepEqual(answer, {
                columns: ['shop', 'sales', 'average_sale'],
                rows: [
                    { shop: 'North', sales: '40', average_sale: '20.00' },
                    { shop: 'South', sales: '25', average_sale: '25.00' },
                ],
                rowCount: 2,
                truncated: false,
                recordsFrom: '2026-01-10',
                recordsTo: '2026-03-20',
            });
            assert.match(note!, /^Each row of average_sale /);
            assert.match(sql!, /^SELECT s\.shop AS shop/);

            const misspelled = await app.callTool(
                assistant.token,
                'query_measures',
                {
                    dataset: 'sales',
                    measures: ['sales'],
                    filters: [{ split: 'shop', values: ['North', 'Nort'] }],
                },
            );

            assert.equal(misspelled.isError, true);
            assert.match(
                misspelled.content[0]!.text,
                /^No record has the shop "Nort"\./,
            );
        },
    );

    await t.test(
        'a job that is still open is not counted as finished',
        async () => {
            await giveSalesRole();

            for (const splits of [[], ['calendar_year']]) {
                const result = await app.callTool(
                    assistant.token,
                    'query_measures',
                    {
                        dataset: 'jobs',
                        measures: ['jobs', 'on_time_rate'],
                        splits,
                    },
                );
                const { rows } = JSON.parse(result.content[0]!.text) as {
                    rows: Record<string, string>[];
                };

                assert.deepEqual(
                    rows.map(({ jobs, on_time_rate }) => [jobs, on_time_rate]),
                    [['2', '50']],
                );
            }
        },
    );

    await t.test('amounts on a day are never added across days', async () => {
        await giveSalesRole();
        const ask = async (request: Record<string, unknown>) => {
            const result = await app.callTool(
                assistant.token,
                'query_measures',
                { dataset: 'stock', measures: ['units'], ...request },
            );

            return JSON.parse(result.content[0]!.text) as Record<
                string,
                unknown
            >;
        };

        const whole = await ask({ to: '2026-04-15' });
        assert.deepEqual(
            [whole.rows, whole.recordsTo],
            [[{ units: '10' }], '2026-03-31'],
        );
        assert.match(String(whole.note), /last day counted/);

        const uncounted = await ask({ to: '2025-12-31' });
        assert.equal(uncounted.recordsTo, null);
        assert.match(String(uncounted.note), /Nothing was counted/);

        const quarters = await ask({ splits: ['calendar_quarter'] });
        assert.deepEqual(quarters.rows, [
            { calendar_quarter: '2026-Q1', units: '10' },
            { calendar_quarter: '2026-Q2', units: '4' },
        ]);
        assert.match(String(quarters.note), /never add them/);
    });

    await t.test(
        'the description of a table has its rows, the days it covers and its indexes',
        async () => {
            await giveSalesRole();
            const result = await app.callTool(
                assistant.token,
                'describe_schema',
                { database: 'warehouse', tables: ['fact_sales'] },
            );

            assert.equal(
                result.content[0]!.text,
                `public.fact_sales, 3 rows

Columns:
- date date not null, 2026-01-10 to 2026-03-20
- shop text not null
- amount numeric not null

Indexes, besides the primary key:
- (date)`,
            );
        },
    );
});
