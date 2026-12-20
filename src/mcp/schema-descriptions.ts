import type pg from 'pg';
import type { CompanyDatabase } from '../database/company-databases.ts';

interface ReadableTable {
    area: string;
    name: string;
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
        `SELECT n.nspname AS area, c.relname AS name, obj_description(c.oid, 'pg_class') AS description,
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
 * The map of a company database: its own description and how many tables and
 * views of each area the connection's role can read.
 */
export async function describeDatabase(connection: pg.Client): Promise<string> {
    const description = await connection.query<{ description: string | null }>(
        `SELECT shobj_description(oid, 'pg_database') AS description
         FROM pg_database WHERE datname = current_database()`,
    );
    const counts = new Map<string, number>();

    for (const table of await readableTables(connection)) {
        counts.set(table.area, (counts.get(table.area) ?? 0) + 1);
    }

    const access =
        counts.size === 0
            ? 'You cannot read any table or view in this database.'
            : `Areas you can read, with how many tables and views in each:\n${[
                  ...counts,
              ]
                  .map(([area, count]) => `- ${area}: ${count}`)
                  .join('\n')}`;

    return `${description.rows[0]?.description?.trim() ?? ''}\n\n${access}`;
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
                      ({ name, description: text, changes }) =>
                          `- ${name}${changes.length > 0 ? ` (you can request: ${changes.join(', ')})` : ''}: ${firstSentence(text)}`,
                  )
                  .join('\n')}`;

    return `${description.rows[0]?.description?.trim() ?? ''}\n\n${access}`;
}

/**
 * One table or view, written as area.name (or just the name in the warehouse,
 * whose tables are all in public): its description, its columns with their
 * types, descriptions and what fills them in by themselves, the tables its foreign keys point to, and the
 * changes the connection's role can ask for. Refused
 * when the connection's role cannot read it, as if it did not exist.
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
            `There is no table or view ${table} that you can read. Name it as area.table, such as sales.salesorderheader.`,
        );
    }

    const columns = await connection.query<{
        name: string;
        type: string;
        nullable: boolean;
        filledIn: string | null;
        description: string | null;
    }>(
        `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
                NOT a.attnotnull AS nullable, col_description(a.attrelid, a.attnum) AS description,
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

    return [
        `${area}.${name}`,
        relation.description?.trim() ?? '',
        `Columns:\n${columns.rows
            .map(
                (column) =>
                    `- ${column.name} ${column.type}${column.nullable ? '' : ' not null'}${column.filledIn ? `, ${column.filledIn}` : ''}${column.description ? `: ${column.description}` : ''}`,
            )
            .join('\n')}`,
        keys.rows.length > 0
            ? `Keys:\n${keys.rows.map(({ definition }) => `- ${definition}`).join('\n')}`
            : '',
        relation.changes.length > 0
            ? `You can request: ${relation.changes.join(', ')}`
            : '',
    ]
        .filter(Boolean)
        .join('\n\n');
}
