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
import { handleErrors } from './middleware/handle-errors.ts';

/**
 * Builds the Express app and everything it depends on, without starting it.
 * `pool` connects to the MCP server database.
 */
export function createApp({ pool }: { pool: pg.Pool }): Express {
    const clients = createClientsService({
        clients: createClientsRepository(pool),
    });
    const assistants = createAssistantsService({
        pool,
        assistants: createAssistantsRepository(),
        roles: createDatabaseRoles(),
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
    );

    app.use(handleErrors);

    return app;
}
