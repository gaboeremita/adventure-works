import pg from 'pg';
import { z } from 'zod';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import type { QueriesRepository } from './queries-repository.ts';
import type { QueryResult } from './read-result.ts';
import { runQuery } from './run-query.ts';

const INSUFFICIENT_PRIVILEGE = '42501';

/**
 * A figure of a dataset, such as net sales.
 */
export interface Measure {
    /** What it means, in the company's own words. */
    description: string;
    /** The aggregate that calculates it. */
    sql: string;
    /** False when adding up the rows of a result gives a wrong total, as with percentages. */
    addsUp: boolean;
}

/**
 * Something a dataset can be split and filtered by, such as the month.
 */
export interface Split {
    description: string;
    sql: string;
    /**
     * What tells apart those that share a name. It gets a column of its own,
     * and is what filters compare.
     */
    id?: string;
    /** The joins of the dataset it needs, in order. */
    joins?: string[];
    /** True for a period of the dataset's date, such as the month. */
    isPeriod?: boolean;
}

/**
 * Rows of the warehouse with the measures a company calculates from them.
 */
export interface Dataset {
    /** What it holds, and what to know before using it. */
    description: string;
    /** What follows FROM: the rows, with an alias. */
    from: string;
    /** The date the rows count on. Rows without it, such as open orders in a dataset of finished ones, are left out. */
    date: string;
    /**
     * True when each row is an amount on a day, such as the stock counted on it,
     * so the rows of different days never add up. Only the last day of each
     * period counts, and every row of a count needs the same day.
     */
    isBalance?: boolean;
    /** What each join adds, for the splits that need it. Each one matches at most one row. */
    joins: Record<string, string>;
    measures: Record<string, Measure>;
    splits: Record<string, Split>;
}

/**
 * The splits by month, quarter and year of a dataset's date.
 */
export function calendarSplits(date: string): Record<string, Split> {
    return {
        month: {
            description: 'Such as 2026-04',
            sql: `to_char(${date}, 'YYYY-MM')`,
            isPeriod: true,
        },
        calendar_quarter: {
            description: 'Such as 2026-Q2, for April to June 2026',
            sql: `to_char(${date}, 'YYYY-"Q"Q')`,
            isPeriod: true,
        },
        calendar_year: {
            description: 'Such as 2026',
            sql: `to_char(${date}, 'YYYY')`,
            isPeriod: true,
        },
    };
}

export const measuresRequest = z.object({
    dataset: z
        .string()
        .describe('The name of a dataset, from describe_measures'),
    measures: z
        .array(z.string())
        .min(1)
        .describe('The measures to calculate, each in its own column'),
    splits: z
        .array(z.string())
        .optional()
        .describe(
            'What to split them by, for one row per combination, such as month and channel. Without any, the result is one row with the totals',
        ),
    filters: z
        .array(
            z.object({
                split: z.string(),
                values: z.array(z.string()).min(1),
            }),
        )
        .optional()
        .describe(
            'Counts only these values of a split, written as its results show them, or by their number for a split that has one',
        ),
    from: z.iso.date().optional().describe('First day to count, as YYYY-MM-DD'),
    to: z.iso.date().optional().describe('Last day to count, as YYYY-MM-DD'),
    order: z
        .object({
            measure: z.string(),
            direction: z.enum(['largest first', 'smallest first']),
        })
        .optional()
        .describe(
            'One of the measures to order by. The usual order is by the splits',
        ),
    rows: z.int().positive().optional().describe('The most rows to return'),
});

export type MeasuresRequest = z.infer<typeof measuresRequest>;

export interface MeasuresResult extends QueryResult {
    /** The first and last day with records among those counted, or null without any. */
    recordsFrom: string | null;
    recordsTo: string | null;
    note?: string;
    sql: string;
}

/**
 * The first and last day of the records behind a whole result, which every
 * row repeats.
 */
const RECORDS_FROM = 'records_from';
const RECORDS_TO = 'records_to';

function named<Entry>(
    entries: Record<string, Entry>,
    name: string,
    kind: string,
): Entry {
    const entry = Object.hasOwn(entries, name) ? entries[name] : undefined;

    if (!entry) {
        throw new Error(
            `There is no ${kind} called ${name}. Choose from: ${Object.keys(entries).join(', ')}.`,
        );
    }

    return entry;
}

function sourceOf(dataset: Dataset, splits: Split[]): string {
    const needed = new Set(splits.flatMap(({ joins }) => joins ?? []));
    const joins = [...needed].map((name) => `LEFT JOIN ${dataset.joins[name]}`);

    return ['FROM ' + dataset.from, ...joins].join('\n');
}

/**
 * The condition that keeps the last day with rows in each period of a request,
 * or in all of it when it isn't split by periods.
 */
function lastDays(
    dataset: Dataset,
    splits: Split[],
    periodFilters: { split: Split; condition: string }[],
    dates: string[],
): string {
    const periods = splits.filter(({ isPeriod }) => isPeriod);
    const conditions = [
        ...dates,
        ...periodFilters.map(({ condition }) => condition),
    ];

    return [
        `${dataset.date} IN (`,
        `    SELECT max(${dataset.date})`,
        `    ${sourceOf(dataset, [...periods, ...periodFilters.map(({ split }) => split)])}`,
        ...(conditions.length > 0
            ? [`    WHERE ${conditions.join(' AND ')}`]
            : []),
        ...(periods.length > 0
            ? [`    GROUP BY ${periods.map(({ sql }) => sql).join(', ')}`]
            : []),
        ')',
    ].join('\n');
}

/**
 * The query that calculates what a request asks for. Names come from the
 * dataset and values are escaped, so a request can't add SQL of its own.
 */
export function measuresSql(
    dataset: Dataset,
    request: Omit<MeasuresRequest, 'dataset' | 'rows'>,
    extraColumns: string[] = [],
): string {
    const splits = [...new Set(request.splits)].map(
        (name) => [name, named(dataset.splits, name, 'split')] as const,
    );
    const filters = (request.filters ?? []).map(({ split: name, values }) => {
        const split = named(dataset.splits, name, 'split');

        return {
            split,
            condition: `${split.id ?? split.sql} IN (${values.map((value) => pg.escapeLiteral(value)).join(', ')})`,
        };
    });
    const groups = splits.flatMap(([name, { id, sql }]) => [
        ...(id ? [`${id} AS ${name}_id`] : []),
        `${sql} AS ${name}`,
    ]);
    const measures = [...new Set(request.measures)].map(
        (name) => `${named(dataset.measures, name, 'measure').sql} AS ${name}`,
    );
    const dates = [
        ...(request.from
            ? [`${dataset.date} >= DATE ${pg.escapeLiteral(request.from)}`]
            : []),
        ...(request.to
            ? [`${dataset.date} < DATE ${pg.escapeLiteral(request.to)} + 1`]
            : []),
        ...(!request.from && !request.to
            ? [`${dataset.date} IS NOT NULL`]
            : []),
    ];
    const conditions = [
        ...dates,
        ...filters.map(({ condition }) => condition),
        ...(dataset.isBalance
            ? [
                  lastDays(
                      dataset,
                      splits.map(([, split]) => split),
                      filters.filter(({ split }) => split.isPeriod),
                      dates,
                  ),
              ]
            : []),
    ];
    const positions = groups.map((_, index) => index + 1).join(', ');

    if (request.order && !request.measures.includes(request.order.measure)) {
        throw new Error(
            `Order by one of the measures you ask for: ${request.measures.join(', ')}.`,
        );
    }

    const order = [
        ...(request.order
            ? [
                  `${request.order.measure} ${request.order.direction === 'largest first' ? 'DESC' : 'ASC'} NULLS LAST`,
              ]
            : []),
        ...(positions ? [positions] : []),
    ].join(', ');

    return [
        `SELECT ${[...groups, ...measures, ...extraColumns].join(',\n    ')}`,
        sourceOf(dataset, [
            ...splits.map(([, split]) => split),
            ...filters.map(({ split }) => split),
        ]),
        ...(conditions.length > 0
            ? [`WHERE ${conditions.join('\n    AND ')}`]
            : []),
        ...(positions ? [`GROUP BY ${positions}`] : []),
        ...(order ? [`ORDER BY ${order}`] : []),
    ].join('\n');
}

/**
 * The query that finds which values of the filters no record has. The LIMIT
 * makes PostgreSQL stop at the first record of each value.
 */
export function unknownValuesSql(
    dataset: Dataset,
    filters: NonNullable<MeasuresRequest['filters']>,
): string {
    return filters
        .map(({ split: name, values }) => {
            const split = named(dataset.splits, name, 'split');

            return `SELECT ${pg.escapeLiteral(name)} AS split, value
FROM unnest(ARRAY[${values.map((value) => pg.escapeLiteral(value)).join(', ')}]) AS value
WHERE (
    SELECT true
    ${sourceOf(dataset, [split])}
    WHERE (${split.id ?? split.sql})::text = value
    LIMIT 1
) IS NULL`;
        })
        .join('\nUNION ALL\n');
}

/**
 * How to read the amounts of a balance.
 */
function balanceNote(
    dataset: Dataset,
    request: MeasuresRequest,
    result: QueryResult,
): string {
    if (!result.rows[0]?.[RECORDS_TO]) {
        return 'Nothing was counted in this period, so these amounts are unknown, also where a measure says 0.';
    }

    return request.splits?.some((name) => dataset.splits[name]!.isPeriod)
        ? 'Each row has the amounts on the last day counted in its period. Compare the periods, and never add them.'
        : 'These are the amounts on the last day counted in the period, which is recordsTo.';
}

/**
 * Calculates the measures of a request as the assistant's own database role,
 * within the limits of runQuery.
 */
export async function queryMeasures(
    assistant: AssistantLogin,
    datasets: Record<string, Dataset>,
    request: MeasuresRequest,
    queries: QueriesRepository,
): Promise<MeasuresResult> {
    const dataset = named(datasets, request.dataset, 'dataset');
    const sql = measuresSql(dataset, request);

    if (request.filters?.length) {
        const { rows: unknown } = await runQuery(
            assistant,
            'warehouse',
            unknownValuesSql(dataset, request.filters),
            queries,
        );

        if (unknown.length > 0) {
            throw new Error(
                `No record has ${unknown.map(({ split, value }) => `the ${String(split)} ${JSON.stringify(value)}`).join(' or ')}. To see its values, ask for a measure with that split and no filter.`,
            );
        }
    }

    const result = await runQuery(
        assistant,
        'warehouse',
        measuresSql(dataset, request, [
            `min(min(${dataset.date})) OVER ()::date::text AS ${RECORDS_FROM}`,
            `max(max(${dataset.date})) OVER ()::date::text AS ${RECORDS_TO}`,
        ]),
        queries,
        request.rows,
    );
    const separate = request.measures.filter(
        (name) => !dataset.measures[name]!.addsUp,
    );
    const notes = [
        ...(result.note ? [result.note] : []),
        ...(dataset.isBalance ? [balanceNote(dataset, request, result)] : []),
        ...(request.splits?.length && separate.length > 0
            ? [
                  `Each row of ${separate.join(', ')} is calculated by itself, and adding or averaging the rows gives a wrong total. For the total, ask again without that split.`,
              ]
            : []),
    ];

    return {
        ...result,
        columns: result.columns.filter(
            (name) => name !== RECORDS_FROM && name !== RECORDS_TO,
        ),
        rows: result.rows.map(
            ({ [RECORDS_FROM]: _from, [RECORDS_TO]: _to, ...row }) => row,
        ),
        recordsFrom: (result.rows[0]?.[RECORDS_FROM] ?? null) as string | null,
        recordsTo: (result.rows[0]?.[RECORDS_TO] ?? null) as string | null,
        ...(notes.length > 0 ? { note: notes.join(' ') } : {}),
        sql,
    };
}

/**
 * Whether the connection's role can read every table of a query, which is
 * planned and not run.
 */
async function canRead(connection: pg.Client, sql: string): Promise<boolean> {
    try {
        await connection.query(`EXPLAIN ${sql}`);

        return true;
    } catch (error) {
        if (
            error instanceof pg.DatabaseError &&
            error.code === INSUFFICIENT_PRIVILEGE
        ) {
            return false;
        }

        throw error;
    }
}

/**
 * The datasets the connection's role can read, with their measures and the
 * splits whose tables it can read.
 */
export async function describeMeasures(
    connection: pg.Client,
    datasets: Record<string, Dataset>,
): Promise<string> {
    const descriptions: string[] = [];

    for (const [name, dataset] of Object.entries(datasets)) {
        const measures = Object.keys(dataset.measures);

        if (!(await canRead(connection, measuresSql(dataset, { measures })))) {
            continue;
        }

        const splits: string[] = [];

        for (const [split, { description, id }] of Object.entries(
            dataset.splits,
        )) {
            const sql = measuresSql(dataset, { measures, splits: [split] });

            if (await canRead(connection, sql)) {
                splits.push(
                    `- ${split}${id ? ` (with its number in ${split}_id, which filters use)` : ''}: ${description}`,
                );
            }
        }

        descriptions.push(
            [
                `# ${name}\n\n${dataset.description}`,
                `Measures:\n${Object.entries(dataset.measures)
                    .map(
                        ([measure, { description, addsUp }]) =>
                            `- ${measure}${addsUp ? '' : ' (its rows do not add up)'}: ${description}`,
                    )
                    .join('\n')}`,
                `Splits and filters:\n${splits.join('\n')}`,
            ].join('\n\n'),
        );
    }

    return descriptions.length > 0
        ? descriptions.join('\n\n')
        : 'You cannot read the tables of any dataset. Use run_query on the tables you can read.';
}
