import type { RequestHandler } from 'express';
import type { ClientsService } from '../clients/clients-service.ts';
import { UnauthorizedError } from '../errors.ts';

/**
 * Requires a client token as a bearer token and makes the client available to
 * the handlers as `response.locals.client`.
 */
export function authenticateClient(clients: ClientsService): RequestHandler {
    return async (request, response, next) => {
        const [scheme, token] = request.get('Authorization')?.split(' ') ?? [];

        if (scheme?.toLowerCase() !== 'bearer' || !token) {
            throw new UnauthorizedError('A client token is required');
        }

        const client = await clients.authenticate(token);

        if (!client) {
            throw new UnauthorizedError('The client token is not valid');
        }

        response.locals.client = client;
        next();
    };
}
