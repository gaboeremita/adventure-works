import express from 'express';
import type { Express } from 'express';

/**
 * Builds the Express app with its routes, without starting it.
 */
export function createApp(): Express {
    const app = express();

    app.get('/health', (_request, response) => {
        response.json({ status: 'ok' });
    });

    return app;
}
