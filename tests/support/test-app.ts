import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type pg from 'pg';
import { createApp } from '../../src/app.ts';
import type { Company } from '../../src/company.ts';
import { createPool, setting } from '../../src/database/connection.ts';

const testCompany: Company = {
    name: 'test-company',
    introduction: 'A small company for the tests.',
    roles: {},
    restrictedTables: [],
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
