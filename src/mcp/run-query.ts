import pg from 'pg';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import type { CompanyDatabase } from '../database/company-databases.ts';
import {
    connectAsAssistant,
    STATEMENT_TIMEOUT,
} from './assistant-connection.ts';
import type { QueriesRepository } from './queries-repository.ts';
import { heaviestStep, planOf } from './query-plan.ts';
import { type QueryResult, readResult } from './read-result.ts';

/**
 * PostgreSQL's code for a statement stopped for its time.
 */
export const QUERY_CANCELED = '57014';

/**
 * How many rows of a result go back when the assistant doesn't say.
 */
export const RETURNED_ROWS = 200;

/**
 * The error of a statement that was stopped for its time, with the step of its
 * plan to rewrite.
 */
async function tooSlow(
    connection: pg.Client,
    sql: string,
    cause: pg.DatabaseError,
): Promise<Error> {
    const plan = await planOf(connection, sql).catch((error: unknown) => {
        throw new Error(
            `${cause.message}, and its plan could not be read: ${error instanceof Error ? error.message : String(error)}`,
            { cause },
        );
    });

    return new Error(
        `The query was stopped after ${STATEMENT_TIMEOUT / 1000} seconds. By PostgreSQL's estimate, its heaviest step is: ${heaviestStep(plan)}. Rewrite that step so it reads fewer rows: filter and total each side before joining them, join on equal columns, and join a table of totals where a subquery runs once for every row.`,
        { cause },
    );
}

/**
 * Runs one SQL statement as the assistant's own database role, read-only, and
 * logs it. At most `returnedRows` rows come back; `truncated` says when the
 * result had more, and `rowCount` how many it had, when all of it was read.
 */
export async function runQuery(
    assistant: AssistantLogin,
    database: CompanyDatabase,
    sql: string,
    queries: QueriesRepository,
    returnedRows: number = RETURNED_ROWS,
): Promise<QueryResult> {
    const started = performance.now();
    let rowCount: number | null = null;
    let error: string | null = null;

    try {
        const connection = await connectAsAssistant(assistant, database);

        try {
            const result = await readResult(connection, sql, returnedRows);
            rowCount = result.rowCount ?? null;

            return result;
        } catch (caught) {
            throw caught instanceof pg.DatabaseError &&
                caught.code === QUERY_CANCELED
                ? await tooSlow(connection, sql, caught)
                : caught;
        } finally {
            await connection.end();
        }
    } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
        throw caught;
    } finally {
        await queries.log({
            assistantId: assistant.id,
            database,
            sql,
            rowCount,
            milliseconds: performance.now() - started,
            error,
        });
    }
}
