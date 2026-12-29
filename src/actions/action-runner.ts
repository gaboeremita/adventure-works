import type { AssistantLogin } from '../assistants/assistants-repository.ts';

export type ActionKind = 'sql';

export interface ChangedRow {
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
}

/**
 * What an action would change. `generated` names the columns whose values are
 * made when it runs, such as new ids and the current time, so they differ from
 * the ones shown.
 */
export interface Preview {
    table: string;
    inserted: number;
    updated: number;
    deleted: number;
    generated: string[];
    rows: ChangedRow[];
}

export type ActionOutcome =
    { status: 'done' } | { status: 'outdated'; preview: Preview };

/**
 * Carries out one kind of action. Both methods act as the assistant, with only
 * what its roles allow.
 */
export interface ActionRunner {
    /** What the action would change, changing nothing. */
    preview(assistant: AssistantLogin, payload: unknown): Promise<Preview>;

    /**
     * Runs the action if it still changes exactly what `approved` shows.
     * Otherwise it changes nothing and returns what it would change now.
     */
    perform(
        assistant: AssistantLogin,
        payload: unknown,
        approved: Preview,
    ): Promise<ActionOutcome>;
}
