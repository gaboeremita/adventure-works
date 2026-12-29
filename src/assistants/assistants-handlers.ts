import type { RequestHandler } from 'express';
import { idOrNotFound, validate } from '../errors.ts';
import {
    assistantIdSchema,
    createAssistantSchema,
} from './assistant-schemas.ts';
import type { AssistantsService } from './assistants-service.ts';

/**
 * The HTTP handlers for the client's assistants.
 */
export function createAssistantsHandlers(assistants: AssistantsService) {
    const createAssistant: RequestHandler = async (request, response) => {
        const { name } = validate(createAssistantSchema, request.body);
        const assistant = await assistants.create(
            response.locals.client.id,
            name,
        );

        response.status(201).json({
            id: assistant.id,
            name: assistant.name,
            token: assistant.token,
            createdAt: assistant.createdAt,
        });
    };

    const revokeAssistant: RequestHandler = async (request, response) => {
        await assistants.revoke(
            response.locals.client.id,
            idOrNotFound(
                assistantIdSchema,
                request.params.id,
                'Assistant not found',
            ),
        );

        response.status(204).end();
    };

    return { createAssistant, revokeAssistant };
}
