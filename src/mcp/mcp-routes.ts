import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { Router } from 'express';
import type { ActionsService } from '../actions/actions-service.ts';
import type { QueriesRepository } from './queries-repository.ts';
import { createMcpServer } from './mcp-server.ts';

/**
 * The MCP endpoint, mounted at /mcp behind assistant or client
 * authentication. It keeps no sessions: each request gets a server for the
 * authenticated assistant, or for a client one whose tools it can only see.
 */
export function createMcpRouter(
    queries: QueriesRepository,
    actions: ActionsService,
): Router {
    const router = Router();

    router.post('/', async (request, response) => {
        const server = createMcpServer(
            'assistant' in response.locals ? response.locals.assistant : null,
            queries,
            actions,
        );
        const transport = new NodeStreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
            enableJsonResponse: true,
        });

        response.on('close', () => {
            void transport.close();
            void server.close();
        });

        await server.connect(transport);
        await transport.handleRequest(request, response, request.body);
    });

    router.all('/', (_request, response) => {
        response.status(405).set('Allow', 'POST').json({ message: 'Use POST' });
    });

    return router;
}
