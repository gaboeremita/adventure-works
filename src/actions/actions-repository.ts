import type { Queryable } from '../database/connection.ts';
import type { ActionKind, ChangedRow, Preview } from './action-runner.ts';

export type ActionStatus =
    | 'pending'
    | 'approved'
    | 'denied'
    | 'canceled'
    | 'outdated'
    | 'done'
    | 'failed';

/**
 * An action as whoever decides on it sees it, without its rows. `version`
 * changes with every status, so a decision says which one it was made on.
 */
export interface ActionSummary extends Omit<Preview, 'rows'> {
    id: string;
    version: string;
    status: ActionStatus;
    reason: string;
    payload: unknown;
    error: string | null;
}

/** The assistant an action belongs to, and the client that manages it. */
export interface ActionOwner {
    clientId: string;
    assistantId: string;
}

/** An action as it runs. */
export interface StoredAction {
    id: string;
    kind: ActionKind;
    payload: unknown;
    status: ActionStatus;
    version: string;
    preview: Preview;
}

export type ActionsRepository = ReturnType<typeof createActionsRepository>;

/**
 * An assistant's actions, each with its latest status and its latest preview: an
 * outdated action has a newer one than the action itself.
 */
const OWNED_ACTIONS = `
    SELECT action.*, latest.id AS version, latest.status, latest.detail,
           COALESCE((SELECT log.detail -> 'preview' FROM log_actions AS log
                     WHERE log.action_id = action.id AND log.status = 'outdated'
                     ORDER BY log.id DESC LIMIT 1), action.preview) AS latest_preview
    FROM actions AS action
    JOIN assistants AS assistant ON assistant.id = action.assistant_id
    JOIN LATERAL (SELECT * FROM log_actions WHERE action_id = action.id ORDER BY id DESC LIMIT 1) AS latest ON true
    WHERE assistant.client_id = $1 AND assistant.id = $2`;

/**
 * The SQL for the actions assistants ask for and their statuses. Each function
 * takes the connection to run on, so a service can put several of them in one
 * transaction.
 */
export function createActionsRepository() {
    return {
        async create(
            database: Queryable,
            action: {
                assistantId: string;
                kind: ActionKind;
                payload: unknown;
                preview: Preview;
                reason: string;
            },
        ): Promise<string> {
            const result = await database.query<{ id: string }>(
                'INSERT INTO actions (assistant_id, kind, payload, preview, reason) VALUES ($1, $2, $3, $4, $5) RETURNING id',
                [
                    action.assistantId,
                    action.kind,
                    JSON.stringify(action.payload),
                    JSON.stringify(action.preview),
                    action.reason,
                ],
            );

            return result.rows[0]!.id;
        },

        async log(
            database: Queryable,
            actionId: string,
            status: ActionStatus,
            detail: Record<string, unknown> | null = null,
        ): Promise<void> {
            await database.query(
                'INSERT INTO log_actions (action_id, status, detail) VALUES ($1, $2, $3)',
                [actionId, status, detail && JSON.stringify(detail)],
            );
        },

        /**
         * Those of the given actions that belong to the assistant, by id.
         */
        async summaries(
            database: Queryable,
            { clientId, assistantId }: ActionOwner,
            actionIds: string[],
        ): Promise<ActionSummary[]> {
            const result = await database.query<ActionSummary>(
                `SELECT id, version, status, reason, payload, detail ->> 'error' AS error,
                        latest_preview ->> 'table' AS table, (latest_preview -> 'inserted')::int AS inserted,
                        (latest_preview -> 'updated')::int AS updated, (latest_preview -> 'deleted')::int AS deleted,
                        latest_preview -> 'generated' AS generated
                 FROM (${OWNED_ACTIONS}) AS action
                 WHERE id = ANY ($3::bigint[])
                 ORDER BY id`,
                [clientId, assistantId, actionIds],
            );

            return result.rows;
        },

        /**
         * Some of the rows one of the assistant's actions changes, from `offset` on,
         * in the order of its preview.
         */
        async rows(
            database: Queryable,
            { clientId, assistantId }: ActionOwner,
            actionId: string,
            offset: number,
            limit: number,
        ): Promise<ChangedRow[]> {
            const result = await database.query<{ row: ChangedRow }>(
                `SELECT changed.row
                 FROM (${OWNED_ACTIONS}) AS action,
                      jsonb_array_elements(action.latest_preview -> 'rows') WITH ORDINALITY AS changed (row, position)
                 WHERE action.id = $3
                 ORDER BY changed.position
                 LIMIT $5 OFFSET $4`,
                [clientId, assistantId, actionId, offset, limit],
            );

            return result.rows.map(({ row }) => row);
        },

        /**
         * One of the assistant's actions, kept from being decided on elsewhere until
         * the transaction ends.
         */
        async lock(
            database: Queryable,
            { clientId, assistantId }: ActionOwner,
            actionId: string,
        ): Promise<StoredAction | undefined> {
            await database.query(
                'SELECT 1 FROM actions WHERE id = $1 FOR UPDATE',
                [actionId],
            );
            const result = await database.query<StoredAction>(
                `SELECT id, kind, payload, status, version, latest_preview AS preview
                 FROM (${OWNED_ACTIONS}) AS action
                 WHERE id = $3`,
                [clientId, assistantId, actionId],
            );

            return result.rows[0];
        },

        /**
         * Cancels the assistant's actions that still wait for a decision.
         */
        async cancelWaiting(
            database: Queryable,
            assistantId: string,
        ): Promise<void> {
            await database.query(
                `INSERT INTO log_actions (action_id, status)
                 SELECT action.id, 'canceled'
                 FROM actions AS action
                 JOIN LATERAL (SELECT status FROM log_actions WHERE action_id = action.id ORDER BY id DESC LIMIT 1) AS latest ON true
                 WHERE action.assistant_id = $1 AND latest.status IN ('pending', 'outdated')`,
                [assistantId],
            );
        },
    };
}
