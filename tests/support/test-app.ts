import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type pg from 'pg';
import { createApp } from '../../src/app.ts';
import { createPool, setting } from '../../src/database/connection.ts';

export interface TestApp {
    pool: pg.Pool;
    url: (path: string) => string;
    close: () => Promise<void>;
}

/**
 * Starts the app on a free port against the test database.
 */
export async function startTestApp(): Promise<TestApp> {
    const pool = createPool(setting('DB_MCP_DATABASE'));
    const server: Server = createApp({ pool }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    return {
        pool,
        url: (path) => `http://127.0.0.1:${port}${path}`,
        close: async () => {
            await new Promise((resolve) => server.close(resolve));
            await pool.end();
        },
    };
}
