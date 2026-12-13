import type { RequestHandler } from 'express';
import { NotFoundError, validate } from '../errors.ts';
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
        const id = assistantIdSchema.safeParse(request.params.id);

        if (!id.success) {
            throw new NotFoundError('Assistant not found');
        }

        await assistants.revoke(response.locals.client.id, id.data);

        response.status(204).end();
    };

    return { createAssistant, revokeAssistant };
}
