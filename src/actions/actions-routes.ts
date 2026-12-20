import { Router } from 'express';
import type { createActionsHandlers } from './actions-handlers.ts';

/**
 * The actions routes, mounted under /admin.
 */
export function createActionsRouter(
    handlers: ReturnType<typeof createActionsHandlers>,
): Router {
    const router = Router();

    router.get('/assistants/:assistantId/actions', handlers.listActions);
    router.get(
        '/assistants/:assistantId/actions/:id/rows',
        handlers.getActionRows,
    );
    router.post(
        '/assistants/:assistantId/actions/:id/approve',
        handlers.approveAction,
    );
    router.post(
        '/assistants/:assistantId/actions/:id/deny',
        handlers.denyAction,
    );

    return router;
}
