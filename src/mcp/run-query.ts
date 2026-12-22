import { randomUUID } from 'node:crypto';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import type { CompanyDatabase } from '../database/company-databases.ts';
import { connectAsAssistant } from './assistant-connection.ts';
import type { QueriesRepository } from './queries-repository.ts';

/**
 * How many rows of a result go back when the assistant doesn't say.
 */
export const RETURNED_ROWS = 200;

export interface QueryResult {
    columns: string[];
    rows: Record<string, unknown>[];
    rowCount: number;
    truncated: boolean;
}

/**
 * Runs one SQL statement as the assistant's own database role, read-only, and
 * logs it. The statement is sent as a prepared statement, so it is exactly one
 * statement. At most `returnedRows` rows come back; `truncated` says when the
 * result had more, and `rowCount` how many it had.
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
            const result = await connection.query({
                name: `run_query_${randomUUID()}`,
                text: sql,
            });
            rowCount = result.rowCount ?? result.rows.length;

            return {
                columns: result.fields.map(({ name }) => name),
                rows: result.rows.slice(0, returnedRows),
                rowCount,
                truncated: result.rows.length > returnedRows,
            };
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
