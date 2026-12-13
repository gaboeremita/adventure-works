import pg from 'pg';

/**
 * Opens a connection to one of the project's databases with the DB_* settings:
 * from .env on the host, where the port is the one Docker forwards, or from
 * Docker Compose inside the app container.
 */
export async function connect(database: string): Promise<pg.Client> {
    const client = new pg.Client(connectionConfig(database));

    await client.connect();

    return client;
}

/**
 * A pool of connections to one of the project's databases, for the app and the
 * services. An error on an idle connection is logged, so it cannot stop the app.
 */
export function createPool(database: string): pg.Pool {
    const pool = new pg.Pool(connectionConfig(database));

    pool.on('error', (error) =>
        console.error(`Idle connection to ${database} failed:`, error),
    );

    return pool;
}

/**
 * Anything that runs queries: a pool, or one connection inside a transaction.
 */
export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

/**
 * Runs `work` inside one transaction on a connection from the pool, committing
 * when it resolves and rolling back when it throws.
 */
export async function withTransaction<T>(
    pool: pg.Pool,
    work: (connection: pg.PoolClient) => Promise<T>,
): Promise<T> {
    const connection = await pool.connect();

    try {
        await connection.query('BEGIN');
        const result = await work(connection);
        await connection.query('COMMIT');

        return result;
    } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
    } finally {
        connection.release();
    }
}

/**
 * The connection settings for one of the project's databases.
 */
export function connectionConfig(database: string): pg.ClientConfig {
    return {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT ?? process.env.DB_FORWARD_PORT),
        user: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        database,
    };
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
