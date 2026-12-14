import type { RequestHandler } from 'express';
import { assistantIdSchema } from '../assistants/assistant-schemas.ts';
import { NotFoundError, validate } from '../errors.ts';
import { replaceAssistantRolesSchema } from './role-schemas.ts';
import type { RolesService } from './roles-service.ts';

/**
 * The HTTP handlers for roles and the roles of the client's assistants.
 */
export function createRolesHandlers(roles: RolesService) {
    function assistantId(value: unknown): string {
        const id = assistantIdSchema.safeParse(value);

        if (!id.success) {
            throw new NotFoundError('Assistant not found');
        }

        return id.data;
    }

    const listRoles: RequestHandler = async (_request, response) => {
        response.json(await roles.list());
    };

    const getAssistantRoles: RequestHandler = async (request, response) => {
        response.json(
            await roles.forAssistant(
                response.locals.client.id,
                assistantId(request.params.id),
            ),
        );
    };

    const replaceAssistantRoles: RequestHandler = async (request, response) => {
        const { roleIds } = validate(replaceAssistantRolesSchema, request.body);

        response.json(
            await roles.replaceForAssistant(
                response.locals.client.id,
                assistantId(request.params.id),
                roleIds,
            ),
        );
    };

    return { listRoles, getAssistantRoles, replaceAssistantRoles };
}
