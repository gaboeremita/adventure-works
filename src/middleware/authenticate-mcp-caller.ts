import type { RequestHandler } from 'express';
import type pg from 'pg';
import type { AssistantsRepository } from '../assistants/assistants-repository.ts';
import type { ClientsService } from '../clients/clients-service.ts';
import { UnauthorizedError } from '../errors.ts';
import { hashToken } from '../tokens.ts';
import { bearerToken } from './bearer-token.ts';

/**
 * Requires an assistant token or a client token as a bearer token. An
 * assistant is made available to the handlers as `response.locals.assistant`,
 * and a client as `response.locals.client`.
 */
export function authenticateMcpCaller(
    pool: pg.Pool,
    assistants: AssistantsRepository,
    clients: ClientsService,
): RequestHandler {
    return async (request, response, next) => {
        const token = bearerToken(request);

        if (!token) {
            throw new UnauthorizedError(
                'An assistant token or a client token is required',
            );
        }

        const assistant = await assistants.findActiveByTokenHash(
            pool,
            hashToken(token),
        );

        if (assistant) {
            response.locals.assistant = assistant;
            next();

            return;
        }

        const client = await clients.authenticate(token);

        if (!client) {
            throw new UnauthorizedError('The token is not valid');
        }

        response.locals.client = client;
        next();
    };
}
