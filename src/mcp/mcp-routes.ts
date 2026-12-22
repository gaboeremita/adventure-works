import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { isInitializeRequest } from '@modelcontextprotocol/server';
import { Router } from 'express';
import type { ActionsService } from '../actions/actions-service.ts';
import type { Company } from '../company.ts';
import type { QueriesRepository } from './queries-repository.ts';
import { createMcpServer, instructionsFor } from './mcp-server.ts';

/**
 * The MCP endpoint, mounted at /mcp behind assistant or client
 * authentication. It keeps no sessions: each request gets a server for the
 * authenticated assistant, or for a client one whose tools it can only see.
 */
export function createMcpRouter(
    company: Company,
    queries: QueriesRepository,
    actions: ActionsService,
): Router {
    const router = Router();

    router.post('/', async (request, response) => {
        const assistant =
            'assistant' in response.locals ? response.locals.assistant : null;
        // Clients read the instructions only when they connect.
        const instructions = isInitializeRequest(request.body)
            ? await instructionsFor(company, assistant)
            : '';
        const server = createMcpServer(
            company,
            instructions,
            assistant,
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
