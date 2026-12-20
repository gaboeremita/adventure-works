import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClientsRepository } from '../../src/clients/clients-repository.ts';
import { createClientsService } from '../../src/clients/clients-service.ts';
import { createDatabaseRoles } from '../../src/database/database-roles.ts';
import { startTestApp } from '../support/test-app.ts';

await test('assistant roles', async (t) => {
    const app = await startTestApp();
    t.after(() => app.close());
    const clients = createClientsService({
        clients: createClientsRepository(app.pool),
    });
    const clientToken = (await clients.register('VERA')).token;
    const otherClientToken = (await clients.register('Another app')).token;
    const databaseRoles = createDatabaseRoles();

    const { request } = app;

    async function createRole(name: string): Promise<string> {
        const databaseRole = databaseRoles.newName('role');
        await databaseRoles.create(app.pool, databaseRole);
        const result = await app.pool.query<{ id: string }>(
            'INSERT INTO roles (name, database_role) VALUES ($1, $2) RETURNING id',
            [name, databaseRole],
        );

        return result.rows[0]!.id;
    }

    async function memberOf(assistantId: string): Promise<string[]> {
        const result = await app.pool.query<{ name: string }>(
            `SELECT role.name FROM assistants
             JOIN pg_auth_members AS membership ON membership.member = assistants.database_role::regrole
             JOIN roles AS role ON role.database_role::regrole = membership.roleid
             WHERE assistants.id = $1 ORDER BY role.name`,
            [assistantId],
        );

        return result.rows.map(({ name }) => name);
    }

    const sales = await createRole('Test sales');
    const finance = await createRole('Test finance');
    const created = await request('POST', '/admin/assistants', clientToken, {
        name: 'Clara',
    });
    const assistant = (await created.json()) as { id: string };

    await t.test(
        "replacing an assistant's roles changes what its database role is a member of",
        async () => {
            const first = await request(
                'PUT',
                `/admin/assistants/${assistant.id}/roles`,
                clientToken,
                { roleIds: [sales] },
            );
            assert.equal(first.status, 200);
            assert.deepEqual(await memberOf(assistant.id), ['Test sales']);

            const second = await request(
                'PUT',
                `/admin/assistants/${assistant.id}/roles`,
                clientToken,
                { roleIds: [finance] },
            );
            assert.deepEqual(await second.json(), [
                { id: finance, name: 'Test finance' },
            ]);
            assert.deepEqual(await memberOf(assistant.id), ['Test finance']);

            const read = await request(
                'GET',
                `/admin/assistants/${assistant.id}/roles`,
                clientToken,
            );
            assert.deepEqual(await read.json(), [
                { id: finance, name: 'Test finance' },
            ]);
        },
    );

    await t.test(
        "a client cannot read or change another client's assistant's roles",
        async () => {
            const read = await request(
                'GET',
                `/admin/assistants/${assistant.id}/roles`,
                otherClientToken,
            );
            const replace = await request(
                'PUT',
                `/admin/assistants/${assistant.id}/roles`,
                otherClientToken,
                { roleIds: [sales] },
            );

            assert.equal(read.status, 404);
            assert.equal(replace.status, 404);
            assert.deepEqual(await memberOf(assistant.id), ['Test finance']);
        },
    );

    await t.test(
        "a role's permissions are read one group at a time",
        async () => {
            await app.pool.query(
                `WITH created AS (
                     INSERT INTO database_permissions (database, schema_name, table_name, privilege)
                     VALUES ('operational', 'sales', 'customer', 'update'),
                            ('operational', 'sales', 'customer', 'select')
                     RETURNING id
                 )
                 INSERT INTO database_permission_role (role_id, database_permission_id)
                 SELECT $1, id FROM created`,
                [sales],
            );
            await app.pool.query(
                `WITH created AS (
                     INSERT INTO app_permissions (name, description)
                     VALUES ('calendar.read', 'Read events.') RETURNING id
                 )
                 INSERT INTO app_permission_role (role_id, app_permission_id)
                 SELECT $1, id FROM created`,
                [sales],
            );
            const permissions = (role: string, group = '') =>
                request(
                    'GET',
                    `/admin/roles/${role}/permissions${group}`,
                    clientToken,
                );

            assert.deepEqual(await (await permissions(sales)).json(), {
                groups: [
                    {
                        name: 'operational',
                        groups: [{ name: 'sales', key: 'operational/sales' }],
                        permissions: [],
                    },
                    {
                        name: 'apps',
                        groups: [{ name: 'calendar', key: 'apps/calendar' }],
                        permissions: [],
                    },
                ],
                permissions: [],
            });
            assert.deepEqual(
                await (
                    await permissions(sales, '?group=operational/sales')
                ).json(),
                {
                    groups: [
                        {
                            name: 'customer',
                            groups: [],
                            permissions: [{ name: 'read' }, { name: 'update' }],
                        },
                    ],
                    permissions: [],
                },
            );
            assert.deepEqual(
                await (await permissions(sales, '?group=apps/calendar')).json(),
                {
                    groups: [],
                    permissions: [
                        { name: 'read', description: 'Read events.' },
                    ],
                },
            );
            assert.equal(
                (await permissions(finance, '?group=operational/sales')).status,
                404,
            );
        },
    );
});
