import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActionSummary } from '../../src/actions/actions-repository.ts';
import { createClientsRepository } from '../../src/clients/clients-repository.ts';
import { createClientsService } from '../../src/clients/clients-service.ts';
import { createPool, setting } from '../../src/database/connection.ts';
import { createDatabaseRoles } from '../../src/database/database-roles.ts';
import { applyRoleGrants } from '../../src/roles/role-grants.ts';
import { startTestApp } from '../support/test-app.ts';

await test('actions', async (t) => {
    const app = await startTestApp();
    const company = createPool(setting('DB_DATABASE'));
    t.after(async () => {
        await company.end();
        await app.close();
    });
    const clients = createClientsService({
        clients: createClientsRepository(app.pool),
    });
    const clientToken = (await clients.register('VERA')).token;
    const otherClientToken = (await clients.register('Another app')).token;

    const databaseRoles = createDatabaseRoles();
    const databaseRole = databaseRoles.newName('role');
    await databaseRoles.create(app.pool, databaseRole);
    const role = await app.pool.query<{ id: string }>(
        `INSERT INTO roles (name, database_role) VALUES ('Test marketing', $1) RETURNING id`,
        [databaseRole],
    );
    const roleId = role.rows[0]!.id;
    await app.pool.query(
        `WITH created AS (
             INSERT INTO database_permissions (database, schema_name, table_name, privilege)
             SELECT 'operational', 'sales', table_name, privilege::table_privilege
             FROM unnest(ARRAY['specialoffer', 'specialofferproduct']) AS table_name,
                  unnest(ARRAY['select', 'insert', 'update', 'delete']) AS privilege
             RETURNING id
         )
         INSERT INTO database_permission_role (role_id, database_permission_id)
         SELECT $1, id FROM created`,
        [roleId],
    );
    await applyRoleGrants(app.pool, { database: 'operational', roleId });

    async function createAssistant(): Promise<{ id: string; token: string }> {
        const created = await app.request(
            'POST',
            '/admin/assistants',
            clientToken,
            { name: 'Clara' },
        );
        const assistant = (await created.json()) as {
            id: string;
            token: string;
        };
        await app.request(
            'PUT',
            `/admin/assistants/${assistant.id}/roles`,
            clientToken,
            { roleIds: [roleId] },
        );

        return assistant;
    }

    const assistant = await createAssistant();

    async function createOffer(discount: number): Promise<number> {
        const result = await company.query<{ id: number }>(
            `INSERT INTO sales.specialoffer (description, discountpct) VALUES ('Offer', $1) RETURNING specialofferid AS id`,
            [discount],
        );

        return result.rows[0]!.id;
    }

    async function discountOf(offer: number): Promise<number | undefined> {
        const result = await company.query<{ discount: number }>(
            'SELECT discountpct::float AS discount FROM sales.specialoffer WHERE specialofferid = $1',
            [offer],
        );

        return result.rows[0]?.discount;
    }

    const requestChange = (sql: string, token = assistant.token) =>
        app.callTool(token, 'request_change', { sql, reason: 'A test' });

    async function requestedAction(
        sql: string,
        token?: string,
    ): Promise<string> {
        const result = await requestChange(sql, token);
        assert.notEqual(result.isError, true, result.content[0]!.text);

        return result._meta!['approval/actionId'] as string;
    }

    async function read(
        id: string,
        token = clientToken,
        owner = assistant,
    ): Promise<ActionSummary | undefined> {
        const response = await app.request(
            'GET',
            `/admin/assistants/${owner.id}/actions?ids=${id}`,
            token,
        );

        return ((await response.json()) as ActionSummary[])[0];
    }

    async function decide(
        id: string,
        decision: 'approve' | 'deny',
        version: string,
        token = clientToken,
        owner = assistant,
    ): Promise<{ status: number; action: ActionSummary }> {
        const response = await app.request(
            'POST',
            `/admin/assistants/${owner.id}/actions/${id}/${decision}`,
            token,
            { version },
        );

        return {
            status: response.status,
            action: (await response.json()) as ActionSummary,
        };
    }

    const versionOf = async (id: string) => (await read(id))!.version;

    await t.test(
        'the map of a database lists the tables the assistant can read',
        async () => {
            const result = await app.callTool(
                assistant.token,
                'describe_schema',
                { database: 'operational' },
            );
            const map = result.content[0]!.text;

            assert.match(map, /^- sales: specialoffer, specialofferproduct$/m);
            assert.doesNotMatch(map, /humanresources/);
        },
    );

    await t.test(
        'the description of a table says which columns the database fills in',
        async () => {
            const result = await app.callTool(
                assistant.token,
                'describe_schema',
                { database: 'operational', tables: ['sales.specialoffer'] },
            );
            const description = result.content[0]!.text;

            assert.match(
                description,
                /- specialofferid integer not null, numbered by the database$/m,
            );
            assert.match(description, /- modifieddate .*, default now\(\)$/m);
            assert.match(description, /- discountpct numeric not null$/m);
        },
    );

    await t.test(
        'a change runs only once approved, and only once',
        async () => {
            const offer = await createOffer(0.1);
            const id = await requestedAction(
                `UPDATE sales.specialoffer SET discountpct = 0.2, modifieddate = now() WHERE specialofferid = ${offer}`,
            );

            assert.equal(await discountOf(offer), 0.1);
            const action = (await read(id))!;
            assert.equal(action.status, 'pending');
            assert.equal(action.reason, 'A test');
            assert.equal(action.table, 'sales.specialoffer');
            assert.equal(action.updated, 1);
            assert.deepEqual(action.generated, ['modifieddate']);
            const rows = (await (
                await app.request(
                    'GET',
                    `/admin/assistants/${assistant.id}/actions/${id}/rows`,
                    clientToken,
                )
            ).json()) as {
                before: { discountpct: number };
                after: { discountpct: number };
            }[];
            assert.deepEqual(
                rows.map(({ before, after }) => [
                    before.discountpct,
                    after.discountpct,
                ]),
                [[0.1, 0.2]],
            );

            const approved = await decide(id, 'approve', action.version);
            assert.equal(approved.action.status, 'done');
            assert.equal(await discountOf(offer), 0.2);
            assert.equal(
                (await decide(id, 'approve', action.version)).status,
                409,
            );
            assert.equal(
                (await decide(id, 'approve', await versionOf(id))).status,
                409,
            );
        },
    );

    await t.test('an approved insert gets its id when it runs', async () => {
        const id = await requestedAction(
            `INSERT INTO sales.specialoffer (description, discountpct) VALUES ('Inserted', 0.3)`,
        );

        assert.deepEqual((await read(id))!.generated, [
            'modifieddate',
            'specialofferid',
        ]);
        assert.equal(
            (await decide(id, 'approve', await versionOf(id))).action.status,
            'done',
        );
        const inserted = await company.query(
            `SELECT 1 FROM sales.specialoffer WHERE description = 'Inserted'`,
        );
        assert.equal(inserted.rowCount, 1);
    });

    await t.test('a denied change never runs', async () => {
        const offer = await createOffer(0.1);
        const id = await requestedAction(
            `DELETE FROM sales.specialoffer WHERE specialofferid = ${offer}`,
        );
        const version = await versionOf(id);

        assert.equal(
            (await decide(id, 'deny', version)).action.status,
            'denied',
        );
        assert.equal((await decide(id, 'approve', version)).status, 409);
        assert.equal(await discountOf(offer), 0.1);
    });

    await t.test(
        'a change whose rows are no longer the ones shown needs a new decision',
        async () => {
            const offer = await createOffer(0.1);
            const id = await requestedAction(
                `UPDATE sales.specialoffer SET discountpct = discountpct * 2 WHERE specialofferid = ${offer}`,
            );
            const seen = await versionOf(id);
            await company.query(
                'UPDATE sales.specialoffer SET discountpct = 0.4 WHERE specialofferid = $1',
                [offer],
            );

            const first = await decide(id, 'approve', seen);
            assert.equal(first.action.status, 'outdated');
            assert.equal(await discountOf(offer), 0.4);
            assert.equal((await decide(id, 'approve', seen)).status, 409);

            const second = await decide(id, 'approve', first.action.version);
            assert.equal(second.action.status, 'done');
            assert.equal(await discountOf(offer), 0.8);
        },
    );

    await t.test(
        'a change that does more than its preview shows is refused',
        async () => {
            const offer = await createOffer(0.1);
            const other = await createOffer(0.1);
            await company.query(
                'INSERT INTO sales.specialofferproduct VALUES ($1, 1)',
                [offer],
            );
            const refused = [
                `WITH hidden AS (DELETE FROM sales.specialofferproduct WHERE specialofferid = ${offer}) UPDATE sales.specialoffer SET discountpct = 0 WHERE specialofferid = ${other}`,
                `WITH hidden AS (UPDATE sales.specialoffer SET discountpct = 0 WHERE specialofferid = ${offer}) UPDATE sales.specialoffer SET discountpct = 0 WHERE specialofferid = ${other}`,
                `DELETE FROM sales.specialoffer WHERE specialofferid = ${offer}`,
                `EXPLAIN ANALYZE UPDATE sales.specialoffer SET discountpct = 0 WHERE specialofferid = ${offer}`,
                `UPDATE sales.specialoffer SET discountpct = 0 WHERE specialofferid = ${offer}; DELETE FROM sales.specialofferproduct`,
            ];

            for (const sql of refused) {
                assert.equal((await requestChange(sql)).isError, true, sql);
            }

            const shown = await requestChange(
                `UPDATE sales.specialoffer AS old SET discountpct = 0.5 WHERE specialofferid = ${offer}`,
            );
            const [row] = (
                JSON.parse(shown.content[0]!.text) as {
                    rows: { before: { discountpct: number } }[];
                }
            ).rows;
            assert.equal(row!.before.discountpct, 0.1);
            assert.equal(await discountOf(offer), 0.1);
            assert.equal(await discountOf(other), 0.1);
        },
    );

    await t.test(
        'a DO block cannot turn off the read-only connection of a query',
        async () => {
            const offer = await createOffer(0.1);
            const result = await app.callTool(assistant.token, 'run_query', {
                database: 'operational',
                sql: `DO $$ BEGIN PERFORM set_config('default_transaction_read_only', 'off', false); COMMIT; UPDATE sales.specialoffer SET discountpct = 0 WHERE specialofferid = ${offer}; END $$`,
            });

            assert.equal(result.isError, true);
            assert.match(
                result.content[0]!.text,
                /permission denied for language plpgsql/,
            );
            assert.equal(await discountOf(offer), 0.1);
        },
    );

    await t.test(
        "an action is reached only through its own assistant and that assistant's client",
        async () => {
            const offer = await createOffer(0.1);
            const id = await requestedAction(
                `DELETE FROM sales.specialoffer WHERE specialofferid = ${offer}`,
            );
            const version = await versionOf(id);
            const rows = await app.request(
                'GET',
                `/admin/assistants/${assistant.id}/actions/${id}/rows`,
                otherClientToken,
            );

            assert.equal(await read(id, otherClientToken), undefined);
            assert.equal(rows.status, 404);
            const sibling = await createAssistant();
            assert.equal(await read(id, clientToken, sibling), undefined);
            assert.equal(
                (await decide(id, 'approve', version, clientToken, sibling))
                    .status,
                404,
            );
            assert.equal(
                (await decide(id, 'approve', version, otherClientToken)).status,
                404,
            );
            assert.equal(
                (await decide(id, 'approve', version, assistant.token)).status,
                401,
            );
            assert.equal(await discountOf(offer), 0.1);
        },
    );

    await t.test(
        'revoking an assistant cancels the changes it is waiting for',
        async () => {
            const offer = await createOffer(0.1);
            const revoked = await createAssistant();
            const id = await requestedAction(
                `DELETE FROM sales.specialoffer WHERE specialofferid = ${offer}`,
                revoked.token,
            );
            await app.request(
                'DELETE',
                `/admin/assistants/${revoked.id}`,
                clientToken,
            );

            const action = (await read(id, clientToken, revoked))!;
            assert.equal(action.status, 'canceled');
            assert.equal(
                (
                    await decide(
                        id,
                        'approve',
                        action.version,
                        clientToken,
                        revoked,
                    )
                ).status,
                409,
            );
            assert.equal(await discountOf(offer), 0.1);
        },
    );
});
