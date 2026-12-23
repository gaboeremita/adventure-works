import { randomUUID } from 'node:crypto';
import pg from 'pg';

const MEGABYTE = 1024 * 1024;

/**
 * How many rows of a refused result go back, to show what its rows look like.
 */
const EXAMPLE_ROWS = 3;

/**
 * The most characters of those rows that go back.
 */
const EXAMPLE_CHARACTERS = 2000;

type Row = Record<string, unknown>;

export interface QueryResult {
    columns: string[];
    rows: Row[];
    /** Left out when reading stopped before the end of the result. */
    rowCount?: number;
    truncated: boolean;
    note?: string;
}

/**
 * The most megabytes of rows that one result may have, from QUERY_RESULT_SIZE.
 */
export function resultSize(): number {
    return Number(process.env.QUERY_RESULT_SIZE ?? 8);
}

/**
 * Runs one SQL statement and reads its result one row at a time, up to
 * resultSize(). At most `returnedRows` rows are kept and the rest are only
 * counted. When the kept rows alone pass that size, the result is refused with
 * what the assistant needs to write a smaller query. Reading that stops early
 * leaves the statement running, and closing the connection ends it. The
 * statement is sent as a prepared statement, so it is exactly one statement.
 */
export async function readResult(
    connection: pg.Client,
    sql: string,
    returnedRows: number,
): Promise<QueryResult> {
    const limit = resultSize() * MEGABYTE;
    const rows: Row[] = [];
    let readRows = 0;
    let bytes = 0;

    const query = connection.query(
        new pg.Query<Row>({ name: `run_query_${randomUUID()}`, text: sql }),
    );
    const { fields, isWhole } = await new Promise<{
        fields: pg.FieldDef[];
        isWhole: boolean;
    }>((resolve, reject) => {
        query.on('row', (row, result) => {
            if (bytes > limit) {
                return;
            }

            readRows++;
            bytes += Buffer.byteLength(JSON.stringify(row));

            if (readRows <= returnedRows) {
                rows.push(row);
            }

            if (bytes > limit) {
                resolve({ fields: result!.fields, isWhole: false });
            }
        });
        query.on('end', ({ fields }) => resolve({ fields, isWhole: true }));
        query.on('error', reject);
    });
    const columns = fields.map(({ name }) => name);

    if (isWhole) {
        return {
            columns,
            rows,
            rowCount: readRows,
            truncated: readRows > returnedRows,
        };
    }

    if (readRows <= returnedRows) {
        throw new Error(tooLarge(columns, rows));
    }

    return {
        columns,
        rows,
        truncated: true,
        note: `The whole result has at least ${readRows.toLocaleString('en')} rows. Counting stopped there, at ${resultSize()} MB.`,
    };
}

function tooLarge(columns: string[], rows: Row[]): string {
    const examples = JSON.stringify(rows.slice(0, EXAMPLE_ROWS));

    return `The result is too large to return: it has at least ${rows.length.toLocaleString('en')} rows of ${columns.length} columns, and those already pass ${resultSize()} MB, the most a result can have. Let the query do the work: join, filter and total the rows in it by what you compare, with only the columns you use, and bring back the table that answers the question. To see single records, filter for the few you need.

Its columns: ${columns.join(', ')}
Its first rows: ${examples.length > EXAMPLE_CHARACTERS ? `${examples.slice(0, EXAMPLE_CHARACTERS)}… (cut)` : examples}`;
}
