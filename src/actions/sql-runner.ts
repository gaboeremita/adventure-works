import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import pg from 'pg';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import { connectAsAssistant } from '../mcp/assistant-connection.ts';
import type { ActionRunner, ChangedRow, Preview } from './action-runner.ts';
import { sqlPayloadSchema } from './action-schemas.ts';

/**
 * How long one run of a change may take, in milliseconds. A preview runs it
 * twice.
 */
const CHANGE_TIMEOUT = 30_000;

const SYNTAX_ERROR = '42601';

const CHANGING_COMMANDS = ['INSERT', 'UPDATE', 'DELETE', 'MERGE'];

const USAGE =
    'Send one INSERT, UPDATE, DELETE or MERGE statement; the server adds its RETURNING clause.';

type TableChanges = Omit<Preview, 'generated' | 'rows'>;

/**
 * How many rows the connection has changed in each table so far.
 */
async function changeCounts(connection: pg.Client): Promise<TableChanges[]> {
    const result = await connection.query<TableChanges>(
        `SELECT schemaname || '.' || relname AS table, n_tup_ins::int AS inserted, n_tup_upd::int AS updated, n_tup_del::int AS deleted
         FROM pg_stat_xact_user_tables
         ORDER BY schemaname, relname`,
    );

    return result.rows;
}

/**
 * The tables changed between two counts, with what changed in each.
 */
function changesBetween(
    before: TableChanges[],
    after: TableChanges[],
): TableChanges[] {
    return after
        .map((now) => {
            const then = before.find(({ table }) => table === now.table);

            return {
                table: now.table,
                inserted: now.inserted - (then?.inserted ?? 0),
                updated: now.updated - (then?.updated ?? 0),
                deleted: now.deleted - (then?.deleted ?? 0),
            };
        })
        .filter(
            ({ inserted, updated, deleted }) =>
                inserted + updated + deleted > 0,
        );
}

/**
 * Runs the statement in the connection's open transaction and returns what it
 * changed. Refuses a statement that changed more than the rows it returns, in
 * a second part of itself or through a cascade, since nobody would see them.
 */
async function change(
    connection: pg.Client,
    sql: string,
): Promise<Omit<Preview, 'generated'>> {
    const suffix = randomUUID().replaceAll('-', '');
    const [oldRow, newRow] = [`old_${suffix}`, `new_${suffix}`];
    const before = await changeCounts(connection);
    const { rows, command } = await connection
        .query<ChangedRow>({
            // Naming it makes it a prepared statement, so it is exactly one. The
            // row names are ones no alias in the statement can take.
            name: `change_${suffix}`,
            text: `${sql.replace(/[;\s]+$/, '')}\nRETURNING WITH (OLD AS ${oldRow}, NEW AS ${newRow}) to_jsonb(${oldRow}) AS before, to_jsonb(${newRow}) AS after`,
        })
        .catch((error: unknown) => {
            if (
                error instanceof pg.DatabaseError &&
                error.code === SYNTAX_ERROR
            ) {
                throw new Error(`${error.message}. ${USAGE}`, { cause: error });
            }

            throw error;
        });

    if (!CHANGING_COMMANDS.includes(command)) {
        throw new Error(USAGE);
    }

    const changed = changesBetween(before, await changeCounts(connection));
    const [target] = changed;

    if (!target) {
        throw new Error('This statement changes no rows.');
    }

    const total = target.inserted + target.updated + target.deleted;

    if (changed.length > 1 || total !== rows.length) {
        throw new Error(
            `This statement changes rows the preview cannot show: it touches ${changed.map(({ table }) => table).join(', ')}. Request the changes to each table separately, starting with the rows that depend on others.`,
        );
    }

    return { ...target, rows };
}

/**
 * Runs `work` in a transaction that may write, and commits it only when `work`
 * says so.
 */
async function inTransaction<T>(
    connection: pg.Client,
    work: () => Promise<{ commit: boolean; result: T }>,
): Promise<T> {
    await connection.query('BEGIN READ WRITE');

    try {
        await connection.query(
            `SET LOCAL statement_timeout = ${CHANGE_TIMEOUT}`,
        );
        const { commit, result } = await work();
        await connection.query(commit ? 'COMMIT' : 'ROLLBACK');

        return result;
    } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
    }
}

/**
 * The rows without the generated values, in an order that does not depend on
 * how PostgreSQL read them.
 */
function comparable(rows: ChangedRow[], generated: string[]): string[] {
    return rows
        .map(({ before, after }) =>
            JSON.stringify([
                before,
                after &&
                    Object.fromEntries(
                        Object.entries(after).filter(
                            ([column]) => !generated.includes(column),
                        ),
                    ),
            ]),
        )
        .sort();
}

/**
 * The rows in the order of what they were before. Inserted rows, which were
 * nothing before, keep the order they were inserted in.
 */
function byBefore(rows: ChangedRow[]): ChangedRow[] {
    return rows
        .map((row) => ({ row, key: JSON.stringify(row.before) }))
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        .map(({ row }) => row);
}

/**
 * The columns that got a different value each time the same statement ran.
 */
function generatedColumns(first: ChangedRow[], second: ChangedRow[]): string[] {
    const columns = new Set<string>();
    const again = byBefore(second);

    byBefore(first).forEach(({ after }, index) => {
        for (const [column, value] of Object.entries(after ?? {})) {
            if (!isDeepStrictEqual(value, again[index]?.after?.[column])) {
                columns.add(column);
            }
        }
    });

    return [...columns].sort();
}

async function previewOn(connection: pg.Client, sql: string): Promise<Preview> {
    const run = () =>
        inTransaction(connection, async () => ({
            commit: false,
            result: await change(connection, sql),
        }));
    const first = await run();
    const second = await run();

    return { ...first, generated: generatedColumns(first.rows, second.rows) };
}

async function connected<T>(
    assistant: AssistantLogin,
    work: (connection: pg.Client) => Promise<T>,
): Promise<T> {
    const connection = await connectAsAssistant(assistant, 'operational');

    try {
        return await work(connection);
    } finally {
        await connection.end();
    }
}

/**
 * Changes the operational database with one SQL statement. A preview is the
 * statement run and rolled back, twice, to tell the generated values apart.
 */
export const sqlRunner: ActionRunner = {
    preview(assistant, payload) {
        const { sql } = sqlPayloadSchema.parse(payload);

        return connected(assistant, (connection) => previewOn(connection, sql));
    },

    perform(assistant, payload, approved) {
        const { sql } = sqlPayloadSchema.parse(payload);

        return connected(assistant, async (connection) => {
            const isDone = await inTransaction(connection, async () => {
                const { rows } = await change(connection, sql);
                const commit = isDeepStrictEqual(
                    comparable(rows, approved.generated),
                    comparable(approved.rows, approved.generated),
                );

                return { commit, result: commit };
            });

            return isDone
                ? { status: 'done' }
                : {
                      status: 'outdated',
                      preview: await previewOn(connection, sql),
                  };
        });
    },
};
