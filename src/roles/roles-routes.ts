import { Router } from 'express';
import type { createRolesHandlers } from './roles-handlers.ts';

/**
 * The roles routes, mounted under /admin.
 */
export function createRolesRouter(
    handlers: ReturnType<typeof createRolesHandlers>,
): Router {
    const router = Router();

    router.get('/roles', handlers.listRoles);
    router.get('/roles/:id/permissions', handlers.getRolePermissions);
    router.get('/assistants/:id/roles', handlers.getAssistantRoles);
    router.put('/assistants/:id/roles', handlers.replaceAssistantRoles);

    return router;
}
