import type { Queryable } from '../database/connection.ts';

export type QueriesRepository = ReturnType<typeof createQueriesRepository>;

/**
 * The SQL for the log of the queries assistants run.
 */
export function createQueriesRepository(database: Queryable) {
    return {
        async log(query: {
            assistantId: string;
            database: string;
            sql: string;
            rowCount: number | null;
            milliseconds: number;
            error: string | null;
        }): Promise<void> {
            await database.query(
                `INSERT INTO queries (assistant_id, database, sql, row_count, duration, error)
                 VALUES ($1, $2, $3, $4, make_interval(secs => $5 / 1000.0), $6)`,
                [
                    query.assistantId,
                    query.database,
                    query.sql,
                    query.rowCount,
                    query.milliseconds,
                    query.error,
                ],
            );
        },
    };
}
