import express from 'express';
import type { Express } from 'express';
import type pg from 'pg';
import { createActionsHandlers } from './actions/actions-handlers.ts';
import { createActionsRepository } from './actions/actions-repository.ts';
import { createActionsRouter } from './actions/actions-routes.ts';
import { createActionsService } from './actions/actions-service.ts';
import { sqlRunner } from './actions/sql-runner.ts';
import { createAssistantsHandlers } from './assistants/assistants-handlers.ts';
import { createAssistantsRepository } from './assistants/assistants-repository.ts';
import { createAssistantsRouter } from './assistants/assistants-routes.ts';
import { createAssistantsService } from './assistants/assistants-service.ts';
import { createClientsRepository } from './clients/clients-repository.ts';
import { createClientsService } from './clients/clients-service.ts';
import type { Company } from './company.ts';
import { createDatabaseRoles } from './database/database-roles.ts';
import { authenticateClient } from './middleware/authenticate-client.ts';
import { authenticateMcpCaller } from './middleware/authenticate-mcp-caller.ts';
import { handleErrors } from './middleware/handle-errors.ts';
import { ADMIN_PATH } from './mcp/assistant-administration.ts';
import { createMcpRouter } from './mcp/mcp-routes.ts';
import { createQueriesRepository } from './mcp/queries-repository.ts';
import { createRolePermissionsRepository } from './roles/role-permissions-repository.ts';
import { createRolePermissionsService } from './roles/role-permissions-service.ts';
import { createRolesHandlers } from './roles/roles-handlers.ts';
import { createRolesRepository } from './roles/roles-repository.ts';
import { createRolesRouter } from './roles/roles-routes.ts';
import { createRolesService } from './roles/roles-service.ts';

/**
 * Builds the Express app and everything it depends on, without starting it.
 * `pool` connects to the MCP server database, and `company` is the one served.
 */
export function createApp({
    pool,
    company,
}: {
    pool: pg.Pool;
    company: Company;
}): Express {
    const clients = createClientsService({
        clients: createClientsRepository(pool),
    });
    const assistantsRepository = createAssistantsRepository();
    const actionsRepository = createActionsRepository();
    const rolesRepository = createRolesRepository();
    const databaseRoles = createDatabaseRoles();
    const assistants = createAssistantsService({
        pool,
        assistants: assistantsRepository,
        actions: actionsRepository,
        roles: databaseRoles,
    });
    const actions = createActionsService({
        pool,
        actions: actionsRepository,
        assistants: assistantsRepository,
        runners: { sql: sqlRunner },
    });
    const roles = createRolesService({
        pool,
        roles: rolesRepository,
        assistants: assistantsRepository,
        databaseRoles,
    });
    const rolePermissions = createRolePermissionsService({
        pool,
        roles: rolesRepository,
        rolePermissions: createRolePermissionsRepository(),
    });

    const app = express();
    app.use(express.json());

    app.get('/health', (_request, response) => {
        response.json({ status: 'ok' });
    });

    app.use(
        ADMIN_PATH,
        authenticateClient(clients),
        createAssistantsRouter(createAssistantsHandlers(assistants)),
        createRolesRouter(createRolesHandlers(roles, rolePermissions)),
        createActionsRouter(createActionsHandlers(actions)),
    );

    app.use(
        '/mcp',
        authenticateMcpCaller(pool, assistantsRepository, clients),
        createMcpRouter(company, createQueriesRepository(pool), actions),
    );

    app.use(handleErrors);

    return app;
}
