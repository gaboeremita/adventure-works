import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type pg from 'pg';
import { createApp } from '../../src/app.ts';
import type { Company, Privilege } from '../../src/company.ts';
import type { CompanyDatabase } from '../../src/database/company-databases.ts';
import { createPool, setting } from '../../src/database/connection.ts';
import { createDatabaseRoles } from '../../src/database/database-roles.ts';
import { calendarSplits } from '../../src/mcp/measures.ts';
import { applyRoleGrants } from '../../src/roles/role-grants.ts';

const testCompany: Company = {
    name: 'test-company',
    introduction: 'A small company for the tests.',
    roles: {},
    restrictedTables: [],
    datasets: {
        sales: {
            description: 'Sales of the shops.',
            from: 'fact_sales AS s',
            date: 's.date',
            joins: {},
            measures: {
                sales: {
                    description: 'Amount sold.',
                    sql: 'sum(s.amount)',
                    addsUp: true,
                },
                average_sale: {
                    description: 'Average amount of a sale.',
                    sql: 'round(avg(s.amount), 2)',
                    addsUp: false,
                },
            },
            splits: { shop: { description: 'North or South', sql: 's.shop' } },
        },
        jobs: {
            description: 'Finished jobs.',
            from: 'fact_jobs AS s',
            date: 's.finished_on',
            joins: {},
            measures: {
                jobs: {
                    description: 'Jobs that finished.',
                    sql: 'count(*)',
                    addsUp: true,
                },
                on_time_rate: {
                    description: 'Percentage that finished by its due date.',
                    sql: 'round(100.0 * count(*) FILTER (WHERE s.finished_on <= s.due_on) / count(*))',
                    addsUp: false,
                },
            },
            splits: calendarSplits('s.finished_on'),
        },
        stock: {
            description: 'Stock of the shops, counted each month.',
            from: 'fact_stock AS s',
            date: 's.date',
            isBalance: true,
            joins: {},
            measures: {
                units: {
                    description: 'Units in stock.',
                    sql: 'sum(s.units)',
                    addsUp: true,
                },
            },
            splits: {
                ...calendarSplits('s.date'),
                shop: { description: 'North or South', sql: 's.shop' },
            },
        },
    },
};

export interface ToolResult {
    isError?: boolean;
    content: { text: string }[];
    _meta?: Record<string, unknown>;
}

export interface TestApp {
    pool: pg.Pool;
    url: (path: string) => string;
    /** Sends a request with a bearer token, or with none when it is undefined. */
    request: (
        method: string,
        path: string,
        token: string | undefined,
        body?: unknown,
        headers?: Record<string, string>,
    ) => Promise<Response>;
    /** Calls an MCP tool as the assistant the token belongs to. */
    callTool: (
        token: string,
        name: string,
        args: Record<string, unknown>,
    ) => Promise<ToolResult>;
    close: () => Promise<void>;
}

/**
 * Creates a role with the same privileges on some tables of one schema, and
 * returns its id.
 */
export async function createRole(
    pool: pg.Pool,
    name: string,
    database: CompanyDatabase,
    schema: string,
    tables: string[],
    privileges: Privilege[],
): Promise<string> {
    const databaseRoles = createDatabaseRoles();
    const databaseRole = databaseRoles.newName('role');
    await databaseRoles.create(pool, databaseRole);
    const role = await pool.query<{ id: string }>(
        'INSERT INTO roles (name, database_role) VALUES ($1, $2) RETURNING id',
        [name, databaseRole],
    );
    const roleId = role.rows[0]!.id;
    await pool.query(
        `WITH created AS (
             INSERT INTO database_permissions (database, schema_name, table_name, privilege)
             SELECT $2, $3, table_name, privilege::table_privilege
             FROM unnest($4::text[]) AS table_name, unnest($5::text[]) AS privilege
             RETURNING id
         )
         INSERT INTO database_permission_role (role_id, database_permission_id)
         SELECT $1, id FROM created`,
        [roleId, database, schema, tables, privileges],
    );
    await applyRoleGrants(pool, { database, roleId });

    return roleId;
}

/**
 * Starts the app on a free port against the test database.
 */
export async function startTestApp(): Promise<TestApp> {
    const pool = createPool(setting('DB_MCP_DATABASE'));
    const server: Server = createApp({ pool, company: testCompany }).listen(
        0,
        '127.0.0.1',
    );
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    const url = (path: string) => `http://127.0.0.1:${port}${path}`;
    const request: TestApp['request'] = (method, path, token, body, headers) =>
        fetch(url(path), {
            method,
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...headers,
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });

    return {
        pool,
        url,
        request,
        callTool: async (token, name, args) => {
            const response = await request(
                'POST',
                '/mcp',
                token,
                {
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'tools/call',
                    params: { name, arguments: args },
                },
                { Accept: 'application/json, text/event-stream' },
            );
            const body = (await response.json()) as { result?: ToolResult };
            assert.ok(body.result, JSON.stringify(body));

            return body.result;
        },
        close: async () => {
            await new Promise((resolve) => server.close(resolve));
            await pool.end();
        },
    };
}
