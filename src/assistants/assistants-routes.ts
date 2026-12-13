import { Router } from 'express';
import type { createAssistantsHandlers } from './assistants-handlers.ts';

/**
 * The assistants routes, mounted under /admin.
 */
export function createAssistantsRouter(
    handlers: ReturnType<typeof createAssistantsHandlers>,
): Router {
    const router = Router();

    router.post('/assistants', handlers.createAssistant);
    router.delete('/assistants/:id', handlers.revokeAssistant);

    return router;
}
