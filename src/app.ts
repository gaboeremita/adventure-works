import express from 'express';
import type { Express } from 'express';
import type pg from 'pg';
import { createAssistantsHandlers } from './assistants/assistants-handlers.ts';
import { createAssistantsRepository } from './assistants/assistants-repository.ts';
import { createAssistantsRouter } from './assistants/assistants-routes.ts';
import { createAssistantsService } from './assistants/assistants-service.ts';
import { createClientsRepository } from './clients/clients-repository.ts';
import { createClientsService } from './clients/clients-service.ts';
import { createDatabaseRoles } from './database/database-roles.ts';
import { authenticateClient } from './middleware/authenticate-client.ts';
import { authenticateAssistant } from './middleware/authenticate-assistant.ts';
import { handleErrors } from './middleware/handle-errors.ts';
import { createMcpRouter } from './mcp/mcp-routes.ts';
import { createQueriesRepository } from './mcp/queries-repository.ts';
import { createRolesHandlers } from './roles/roles-handlers.ts';
import { createRolesRepository } from './roles/roles-repository.ts';
import { createRolesRouter } from './roles/roles-routes.ts';
import { createRolesService } from './roles/roles-service.ts';

/**
 * Builds the Express app and everything it depends on, without starting it.
 * `pool` connects to the MCP server database.
 */
export function createApp({ pool }: { pool: pg.Pool }): Express {
    const clients = createClientsService({
        clients: createClientsRepository(pool),
    });
    const assistantsRepository = createAssistantsRepository();
    const databaseRoles = createDatabaseRoles();
    const assistants = createAssistantsService({
        pool,
        assistants: assistantsRepository,
        roles: databaseRoles,
    });
    const roles = createRolesService({
        pool,
        roles: createRolesRepository(),
        assistants: assistantsRepository,
        databaseRoles,
    });

    const app = express();
    app.use(express.json());

    app.get('/health', (_request, response) => {
        response.json({ status: 'ok' });
    });

    app.use(
        '/admin',
        authenticateClient(clients),
        createAssistantsRouter(createAssistantsHandlers(assistants)),
        createRolesRouter(createRolesHandlers(roles)),
    );

    app.use(
        '/mcp',
        authenticateAssistant(pool, assistantsRepository),
        createMcpRouter(createQueriesRepository(pool)),
    );

    app.use(handleErrors);

    return app;
}
