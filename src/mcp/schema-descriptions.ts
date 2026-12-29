import pg from 'pg';
import type { CompanyDatabase } from '../database/company-databases.ts';
import { STATEMENT_TIMEOUT } from './assistant-connection.ts';
import { planOf } from './query-plan.ts';
import { QUERY_CANCELED } from './run-query.ts';

/**
 * How long counting the rows of one table and finding its first and last days
 * may take, in milliseconds.
 */
const EXTENT_TIMEOUT = 2_000;

interface ReadableTable {
    area: string;
    name: string;
    /** From PostgreSQL's statistics, or -1 when it has none, as for a view. */
    approximateRows: number;
    description: string | null;
    changes: string[];
}

/**
 * SQL for the changes the connection's role can ask for in the table c.
 */
const ALLOWED_CHANGES = `ARRAY(SELECT change FROM unnest(ARRAY['insert', 'update', 'delete']) AS change
           WHERE has_table_privilege(c.oid, change))`;

/**
 * The tables and views the connection's role can read, by area (schema).
 */
async function readableTables(
    connection: pg.Client,
    area?: string,
): Promise<ReadableTable[]> {
    const result = await connection.query<ReadableTable>(
        `SELECT n.nspname AS area, c.relname AS name, c.reltuples::float8 AS "approximateRows",
                obj_description(c.oid, 'pg_class') AS description,
                ${ALLOWED_CHANGES} AS changes
         FROM pg_class AS c
         JOIN pg_namespace AS n ON n.oid = c.relnamespace
         WHERE c.relkind IN ('r', 'p', 'v', 'm')
           AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema'
           AND ($1::text IS NULL OR n.nspname = $1)
           AND has_table_privilege(c.oid, 'SELECT')
         ORDER BY n.nspname, c.relname`,
        [area ?? null],
    );

    return result.rows;
}

function firstSentence(text: string | null): string {
    return text ? (text.trim().split(/(?<=\.)\s/)[0] ?? '') : '';
}

/**
 * The map of a company database: its own description, and the names of the
 * tables and views the connection's role can read, by area.
 */
export async function describeDatabase(connection: pg.Client): Promise<string> {
    const description = await connection.query<{ description: string | null }>(
        `SELECT shobj_description(oid, 'pg_database') AS description
         FROM pg_database WHERE datname = current_database()`,
    );
    const areas = Map.groupBy(
        await readableTables(connection),
        ({ area }) => area,
    );
    const access =
        areas.size === 0
            ? 'You cannot read any table or view in this database.'
            : `The tables and views you can read, by area:\n${[...areas]
                  .map(
                      ([area, tables]) =>
                          `- ${area}: ${tables.map(({ name }) => name).join(', ')}`,
                  )
                  .join('\n')}`;

    return `${description.rows[0]?.description?.trim() ?? ''}\n\n${access}`.trim();
}

/**
 * The overview of one area (schema) and the tables and views in it the
 * connection's role can read.
 */
export async function describeArea(
    connection: pg.Client,
    area: string,
): Promise<string> {
    const description = await connection.query<{ description: string | null }>(
        `SELECT obj_description(oid, 'pg_namespace') AS description FROM pg_namespace WHERE nspname = $1`,
        [area],
    );

    if (description.rowCount === 0) {
        throw new Error(`There is no area called ${area}.`);
    }

    const tables = await readableTables(connection, area);
    const access =
        tables.length === 0
            ? 'You cannot read any table or view in this area.'
            : `Tables and views you can read here:\n${tables
                  .map(
                      ({ name, approximateRows, description: text, changes }) =>
                          `- ${name}${approximateRows < 0 ? '' : `, about ${count(approximateRows)} rows`}${changes.length > 0 ? ` (you can request: ${changes.join(', ')})` : ''}: ${firstSentence(text)}`,
                  )
                  .join('\n')}`;

    return `${description.rows[0]?.description?.trim() ?? ''}\n\n${access}`;
}

function count(rows: number): string {
    return rows.toLocaleString('en');
}

interface Extent {
    rows: string;
    /** The first and last day of each date column that has any, by its name. */
    days: Map<string, string>;
}

/**
 * How many rows a table has and the days its date columns cover, read from the
 * table itself. One that takes longer than EXTENT_TIMEOUT gets PostgreSQL's
 * estimate of its rows, and no days.
 */
async function extentOf(
    connection: pg.Client,
    table: string,
    dateColumns: string[],
): Promise<Extent> {
    const days = dateColumns.map(
        (column, index) =>
            `min(${pg.escapeIdentifier(column)})::date || ' to ' || max(${pg.escapeIdentifier(column)})::date AS days_${index}`,
    );

    try {
        await connection.query(`SET statement_timeout = ${EXTENT_TIMEOUT}`);
        const { rows } = await connection.query<Record<string, string | null>>(
            `SELECT ${['count(*) AS rows', ...days].join(', ')} FROM ${table}`,
        );
        const extent = rows[0]!;

        return {
            rows: `${count(Number(extent.rows))} rows`,
            days: new Map(
                dateColumns.flatMap((column, index) => {
                    const range = extent[`days_${index}`];

                    return range ? [[column, range]] : [];
                }),
            ),
        };
    } catch (error) {
        if (
            !(error instanceof pg.DatabaseError) ||
            error.code !== QUERY_CANCELED
        ) {
            throw error;
        }

        const plan = await planOf(connection, `SELECT FROM ${table}`);

        return {
            rows: `about ${count(plan['Plan Rows'])} rows (reading the days it covers takes too long here)`,
            days: new Map(),
        };
    } finally {
        await connection.query(`SET statement_timeout = ${STATEMENT_TIMEOUT}`);
    }
}

/**
 * One table or view, written as area.name (or just the name in the warehouse,
 * whose tables are all in public): its rows and description, its
 * columns with their types, the days they cover, descriptions and what fills
 * them in by themselves, the tables its foreign keys point to, its indexes and
 * the changes the connection's role can ask for. Refused when the connection's
 * role cannot read it, as if it did not exist.
 */
export async function describeTable(
    connection: pg.Client,
    database: CompanyDatabase,
    table: string,
): Promise<string> {
    const [area, name] = table.includes('.')
        ? table.split('.', 2)
        : [database === 'warehouse' ? 'public' : '', table];
    const found = await connection.query<{
        oid: number;
        description: string | null;
        changes: string[];
    }>(
        `SELECT c.oid, obj_description(c.oid, 'pg_class') AS description, ${ALLOWED_CHANGES} AS changes
         FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace
         WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind IN ('r', 'p', 'v', 'm')
           AND has_table_privilege(c.oid, 'SELECT')`,
        [area, name],
    );
    const relation = found.rows[0];

    if (!relation) {
        throw new Error(
            `There is no table or view ${table} that you can read. Name it as area.table, as describe_schema lists it.`,
        );
    }

    const columns = await connection.query<{
        name: string;
        type: string;
        nullable: boolean;
        isDate: boolean;
        filledIn: string | null;
        description: string | null;
    }>(
        `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
                NOT a.attnotnull AS nullable,
                a.atttypid IN ('date'::regtype, 'timestamp'::regtype, 'timestamptz'::regtype) AS "isDate",
                col_description(a.attrelid, a.attnum) AS description,
                CASE
                    WHEN a.attgenerated <> '' THEN 'calculated by the database'
                    WHEN a.attidentity <> '' OR pg_get_expr(d.adbin, d.adrelid) LIKE 'nextval(%' THEN 'numbered by the database'
                    ELSE 'default ' || pg_get_expr(d.adbin, d.adrelid)
                END AS "filledIn"
         FROM pg_attribute AS a
         LEFT JOIN pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped
         ORDER BY a.attnum`,
        [relation.oid],
    );
    const keys = await connection.query<{ definition: string }>(
        `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
         WHERE conrelid = $1 AND contype IN ('p', 'f') ORDER BY contype DESC, conname`,
        [relation.oid],
    );
    const indexes = await connection.query<{ definition: string }>(
        `SELECT CASE WHEN indisunique THEN 'unique ' ELSE '' END
                || regexp_replace(pg_get_indexdef(indexrelid), '^.* USING (btree )?', '') AS definition
         FROM pg_index WHERE indrelid = $1 AND indisvalid AND NOT indisprimary ORDER BY indexrelid`,
        [relation.oid],
    );
    const { rows, days } = await extentOf(
        connection,
        `${pg.escapeIdentifier(area!)}.${pg.escapeIdentifier(name!)}`,
        columns.rows
            .filter(({ isDate }) => isDate)
            .map((column) => column.name),
    );

    return [
        `${area}.${name}, ${rows}`,
        relation.description?.trim() ?? '',
        `Columns:\n${columns.rows
            .map(
                (column) =>
                    `- ${column.name} ${column.type}${column.nullable ? '' : ' not null'}${days.has(column.name) ? `, ${days.get(column.name)}` : ''}${column.filledIn ? `, ${column.filledIn}` : ''}${column.description ? `: ${column.description}` : ''}`,
            )
            .join('\n')}`,
        keys.rows.length > 0
            ? `Keys:\n${keys.rows.map(({ definition }) => `- ${definition}`).join('\n')}`
            : '',
        indexes.rows.length > 0
            ? `Indexes, besides the primary key:\n${indexes.rows.map(({ definition }) => `- ${definition}`).join('\n')}`
            : '',
        relation.changes.length > 0
            ? `You can request: ${relation.changes.join(', ')}`
            : '',
    ]
        .filter(Boolean)
        .join('\n\n');
}
