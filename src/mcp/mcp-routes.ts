import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { Router } from 'express';
import type { QueriesRepository } from './queries-repository.ts';
import { createMcpServer } from './mcp-server.ts';

/**
 * The MCP endpoint, mounted at /mcp behind assistant authentication. It keeps
 * no sessions: each request gets a server for the authenticated assistant.
 */
export function createMcpRouter(queries: QueriesRepository): Router {
    const router = Router();

    router.post('/', async (request, response) => {
        const server = createMcpServer(response.locals.assistant, queries);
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
