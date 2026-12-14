import type { RequestHandler } from 'express';
import type pg from 'pg';
import type { AssistantsRepository } from '../assistants/assistants-repository.ts';
import { UnauthorizedError } from '../errors.ts';
import { hashToken } from '../tokens.ts';

/**
 * Requires an assistant token as a bearer token and makes the assistant
 * available to the handlers as `response.locals.assistant`.
 */
export function authenticateAssistant(
    pool: pg.Pool,
    assistants: AssistantsRepository,
): RequestHandler {
    return async (request, response, next) => {
        const [scheme, token] = request.get('Authorization')?.split(' ') ?? [];

        if (scheme?.toLowerCase() !== 'bearer' || !token) {
            throw new UnauthorizedError('An assistant token is required');
        }

        const assistant = await assistants.findActiveByTokenHash(
            pool,
            hashToken(token),
        );

        if (!assistant) {
            throw new UnauthorizedError('The assistant token is not valid');
        }

        response.locals.assistant = assistant;
        next();
    };
}
