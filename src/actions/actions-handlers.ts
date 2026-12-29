import type { Request, RequestHandler, Response } from 'express';
import { assistantIdSchema } from '../assistants/assistant-schemas.ts';
import { idOrNotFound, validate } from '../errors.ts';
import {
    actionIdSchema,
    actionRowsSchema,
    decisionSchema,
    listActionsSchema,
} from './action-schemas.ts';
import type { ActionOwner } from './actions-repository.ts';
import type { ActionsService } from './actions-service.ts';

/**
 * The HTTP handlers for the actions of one of the client's assistants.
 */
export function createActionsHandlers(actions: ActionsService) {
    function ownerOf(request: Request, response: Response): ActionOwner {
        return {
            clientId: response.locals.client.id,
            assistantId: idOrNotFound(
                assistantIdSchema,
                request.params.assistantId,
                'Assistant not found',
            ),
        };
    }

    function actionId(request: Request): string {
        return idOrNotFound(
            actionIdSchema,
            request.params.id,
            'Action not found',
        );
    }

    const listActions: RequestHandler = async (request, response) => {
        const { ids } = validate(listActionsSchema, request.query);

        response.json(await actions.list(ownerOf(request, response), ids));
    };

    const getActionRows: RequestHandler = async (request, response) => {
        const { offset } = validate(actionRowsSchema, request.query);

        response.json(
            await actions.rows(
                ownerOf(request, response),
                actionId(request),
                offset,
            ),
        );
    };

    const decide =
        (decision: 'approve' | 'deny'): RequestHandler =>
        async (request, response) => {
            const { version } = validate(decisionSchema, request.body);

            response.json(
                await actions[decision](
                    ownerOf(request, response),
                    actionId(request),
                    version,
                ),
            );
        };

    return {
        listActions,
        getActionRows,
        approveAction: decide('approve'),
        denyAction: decide('deny'),
    };
}
