import type { RequestHandler } from 'express';
import { assistantIdSchema } from '../assistants/assistant-schemas.ts';
import { idOrNotFound, validate } from '../errors.ts';
import type { RolePermissionsService } from './role-permissions-service.ts';
import {
    replaceAssistantRolesSchema,
    roleIdSchema,
    rolePermissionsQuerySchema,
} from './role-schemas.ts';
import type { RolesService } from './roles-service.ts';

/**
 * The HTTP handlers for roles, what they allow and the roles of the client's
 * assistants.
 */
export function createRolesHandlers(
    roles: RolesService,
    rolePermissions: RolePermissionsService,
) {
    function assistantId(value: unknown): string {
        return idOrNotFound(assistantIdSchema, value, 'Assistant not found');
    }

    const listRoles: RequestHandler = async (_request, response) => {
        response.json(await roles.list());
    };

    const getRolePermissions: RequestHandler = async (request, response) => {
        const { group } = validate(rolePermissionsQuerySchema, request.query);

        response.json(
            await rolePermissions.contents(
                idOrNotFound(roleIdSchema, request.params.id, 'Role not found'),
                group,
            ),
        );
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

    return {
        listRoles,
        getRolePermissions,
        getAssistantRoles,
        replaceAssistantRoles,
    };
}
