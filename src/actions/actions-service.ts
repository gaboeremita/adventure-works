import type pg from 'pg';
import type {
    AssistantLogin,
    AssistantsRepository,
} from '../assistants/assistants-repository.ts';
import { withTransaction } from '../database/connection.ts';
import { ConflictError, NotFoundError } from '../errors.ts';
import type {
    ActionKind,
    ActionOutcome,
    ActionRunner,
    ChangedRow,
    Preview,
} from './action-runner.ts';
import type {
    ActionOwner,
    ActionsRepository,
    ActionStatus,
    ActionSummary,
    StoredAction,
} from './actions-repository.ts';

/**
 * How many of an action's rows are read at a time.
 */
export const ROWS_PER_PAGE = 50;

const WAITING: ActionStatus[] = ['pending', 'outdated'];

export type ActionsService = ReturnType<typeof createActionsService>;

/**
 * Keeps the changes assistants ask for, and runs each one once the client the
 * assistant belongs to approves it.
 */
export function createActionsService({
    pool,
    actions,
    assistants,
    runners,
}: {
    pool: pg.Pool;
    actions: ActionsRepository;
    assistants: AssistantsRepository;
    runners: Record<ActionKind, ActionRunner>;
}) {
    async function summary(
        owner: ActionOwner,
        actionId: string,
    ): Promise<ActionSummary> {
        const [found] = await actions.summaries(pool, owner, [actionId]);

        if (!found) {
            throw new NotFoundError('Action not found');
        }

        return found;
    }

    /**
     * Records a decision on an action that waits for one. `version` is the one
     * whoever decided was looking at, so nobody approves a preview they have
     * not seen, and no action is decided twice.
     */
    async function decide(
        owner: ActionOwner,
        actionId: string,
        version: string,
        decision: 'approved' | 'denied',
    ): Promise<StoredAction> {
        return withTransaction(pool, async (connection) => {
            const action = await actions.lock(connection, owner, actionId);

            if (!action) {
                throw new NotFoundError('Action not found');
            }

            if (
                !WAITING.includes(action.status) ||
                action.version !== version
            ) {
                throw new ConflictError(
                    'This action has changed since it was read. Read it again before deciding.',
                );
            }

            await actions.log(connection, actionId, decision, {
                clientId: owner.clientId,
            });

            return action;
        });
    }

    /**
     * Runs an approved action, and returns how it went rather than throwing.
     */
    async function perform(
        owner: ActionOwner,
        action: StoredAction,
    ): Promise<ActionOutcome | { status: 'failed'; error: string }> {
        try {
            const assistant = await assistants.findActive(
                pool,
                owner.clientId,
                owner.assistantId,
            );

            if (!assistant) {
                throw new Error('The assistant that asked for it is revoked');
            }

            return await runners[action.kind].perform(
                assistant,
                action.payload,
                action.preview,
            );
        } catch (error) {
            return {
                status: 'failed',
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }

    return {
        /**
         * Keeps a change the assistant asks for, with what it would change, to
         * wait for a decision. A change that could not run is refused here.
         */
        async request(
            assistant: AssistantLogin,
            {
                kind,
                payload,
                reason,
            }: { kind: ActionKind; payload: unknown; reason: string },
        ): Promise<{ id: string; preview: Preview }> {
            const preview = await runners[kind].preview(assistant, payload);
            const id = await withTransaction(pool, async (connection) => {
                const actionId = await actions.create(connection, {
                    assistantId: assistant.id,
                    kind,
                    payload,
                    preview,
                    reason,
                });
                await actions.log(connection, actionId, 'pending');

                return actionId;
            });

            return { id, preview };
        },

        async list(
            owner: ActionOwner,
            actionIds: string[],
        ): Promise<ActionSummary[]> {
            return actions.summaries(pool, owner, actionIds);
        },

        async rows(
            owner: ActionOwner,
            actionId: string,
            offset: number,
        ): Promise<ChangedRow[]> {
            await summary(owner, actionId);

            return actions.rows(pool, owner, actionId, offset, ROWS_PER_PAGE);
        },

        /**
         * Approves an action and runs it. The action returned says how it went:
         * done, failed, or outdated, which waits for a decision on its new
         * preview.
         */
        async approve(
            owner: ActionOwner,
            actionId: string,
            version: string,
        ): Promise<ActionSummary> {
            const action = await decide(owner, actionId, version, 'approved');
            const { status, ...detail } = await perform(owner, action);
            await actions.log(pool, actionId, status, detail);

            return summary(owner, actionId);
        },

        async deny(
            owner: ActionOwner,
            actionId: string,
            version: string,
        ): Promise<ActionSummary> {
            await decide(owner, actionId, version, 'denied');

            return summary(owner, actionId);
        },
    };
}
