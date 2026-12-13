import pg from 'pg';

/**
 * Opens a connection to one of the project's databases with the DB_* settings:
 * from .env on the host, where the port is the one Docker forwards, or from
 * Docker Compose inside the app container.
 */
export async function connect(database: string): Promise<pg.Client> {
    const client = new pg.Client({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT ?? process.env.DB_FORWARD_PORT),
        user: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        database,
    });

    await client.connect();

    return client;
}

/**
 * Reads a required setting, failing with its name when it is missing.
 */
export function setting(name: string): string {
    const value = process.env[name];

    if (!value) {
        throw new Error(`${name} is not set`);
    }

    return value;
}
