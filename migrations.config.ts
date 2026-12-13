/**
 * Connection used by `npm run migrate` to reach the MCP server database. On the
 * host, DB_HOST and the port Docker forwards come from .env; inside the app
 * container, Docker Compose sets DB_HOST and DB_PORT to the database container.
 */
export default {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? process.env.DB_FORWARD_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_MCP_DATABASE,
};
