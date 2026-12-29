import { McpServer } from '@modelcontextprotocol/server';
import type pg from 'pg';
import { z } from 'zod';
import type { ActionsService } from '../actions/actions-service.ts';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import {
    type CompanyDatabase,
    companyDatabases,
} from '../database/company-databases.ts';
import type { Company } from '../company.ts';
import { UnauthorizedError } from '../errors.ts';
import {
    connectAsAssistant,
    STATEMENT_TIMEOUT,
} from './assistant-connection.ts';
import { assistantAdministration } from './assistant-administration.ts';
import {
    describeMeasures,
    measuresRequest,
    queryMeasures,
} from './measures.ts';
import type { QueriesRepository } from './queries-repository.ts';
import { resultSize } from './read-result.ts';
import { RETURNED_ROWS, runQuery } from './run-query.ts';
import {
    describeArea,
    describeDatabase,
    describeTable,
} from './schema-descriptions.ts';

/**
 * How to use the server, after the company introduces itself, with the map of
 * the tables the assistant can read.
 */
export async function instructionsFor(
    company: Company,
    assistant: AssistantLogin | null,
): Promise<string> {
    const maps = assistant
        ? await Promise.all(
              companyDatabases.map(
                  async (database) =>
                      `# ${database}\n\n${await onDatabase(assistant, database, describeDatabase)}`,
              ),
          )
        : [];

    return [howToUse(company), ...maps].join('\n\n');
}

function howToUse(company: Company): string {
    return `${company.introduction}

Its data is in two PostgreSQL databases:
- operational: the live records, up to the minute. Use it for single orders, customers, products or people, and for anything that happened today.
- warehouse: history for analysis, rebuilt every night from the operational database. Use it for totals, trends and comparisons over months or years.

The tables of each database that you are allowed to read are listed below. Before querying a subject, call describe_schema with all the tables you need, together, for their size, columns, keys, indexes and the days they cover. With an area it tells how that area's tables join and what to watch out for. In a large table, filter on its keys or indexes where you can.

For a figure the company measures, such as sales by month, start with describe_measures and query_measures: they use the company's own definitions and return the SQL behind the figures. Use run_query for what they don't cover, such as the records behind a difference, and extend that SQL when it helps.

run_query runs one read-only SQL statement as you, in PostgreSQL's dialect, and returns at most ${RETURNED_ROWS} rows unless you ask for more with rows, with how many there are. Let the query do the work, also when a program reads its result: join, filter and total the rows in it, and bring back the table that answers the question. A join repeats an amount for every row it matches, so total each table before joining it to one with several rows for the same thing, and compare the total before and after the joins. Read single records for the few cases you need to see. A result larger than ${resultSize()} MB is refused with its first rows, and a statement is stopped after ${STATEMENT_TIMEOUT / 1000} seconds with the heaviest step of its plan. When PostgreSQL refuses a table, you do not have access to it.

request_change is how a change reaches the user: it previews the change, shows it to them to approve or deny, and runs it once they approve. A change you only describe in your reply never reaches them. describe_schema says which changes you can ask for in each table. Read the rows first, then request exactly the change the user wants. Check every value in the result, and only then tell the user what waits for their decision, which you hear in a later message.`;
}

/**
 * Where a result of request_change names the action it made, for the client:
 * the action is read and decided on through the /admin routes.
 */
const ACTION_ID = 'approval/actionId';

function text(value: string) {
    return { content: [{ type: 'text' as const, text: value }] };
}

function failure(error: unknown) {
    return {
        ...text(error instanceof Error ? error.message : String(error)),
        isError: true,
    };
}

async function onDatabase<Result>(
    assistant: AssistantLogin,
    database: CompanyDatabase,
    run: (connection: pg.Client) => Promise<Result>,
): Promise<Result> {
    const connection = await connectAsAssistant(assistant, database);

    try {
        return await run(connection);
    } finally {
        await connection.end();
    }
}

/**
 * Describes every table asked for. A table that cannot be described is
 * answered with its error in its place; the result is an error only when
 * none could be described.
 */
async function describeTables(
    connection: pg.Client,
    database: CompanyDatabase,
    tables: string[],
) {
    const descriptions: string[] = [];
    let failures = 0;

    for (const table of tables) {
        try {
            descriptions.push(await describeTable(connection, database, table));
        } catch (error) {
            failures++;
            descriptions.push(
                error instanceof Error ? error.message : String(error),
            );
        }
    }

    const result = text(descriptions.join('\n\n---\n\n'));

    return failures === tables.length ? { ...result, isError: true } : result;
}

const databaseSchema = z
    .enum(companyDatabases)
    .describe(
        'operational for live records, warehouse for history and analysis',
    );

/**
 * The MCP server for one assistant: its tools read the company databases as
 * the assistant's own database role, and ask for changes to them. Without an
 * assistant, it is the server as a client application sees it: it lists the
 * same tools, and refuses every call to them.
 */
export function createMcpServer(
    company: Company,
    instructions: string,
    assistant: AssistantLogin | null,
    queries: QueriesRepository,
    actions: ActionsService,
): McpServer {
    const server = new McpServer(
        { name: company.name, version: '1.0.0' },
        {
            instructions,
            capabilities: { tools: {} },
            extensions: [assistantAdministration],
        },
    );

    function asAssistant<Input>(
        run: (
            caller: AssistantLogin,
            input: Input,
        ) => Promise<ReturnType<typeof text>>,
    ) {
        return async (input: Input) => {
            try {
                if (!assistant) {
                    throw new UnauthorizedError(
                        'Only an assistant can use this tool, with its own token',
                    );
                }

                return await run(assistant, input);
            } catch (error) {
                return failure(error);
            }
        };
    }

    server.registerTool(
        'describe_schema',
        {
            title: 'Describe the company data',
            description:
                'Describes a company database at three levels: with only the database, what it holds and the tables you can read, by area; with an area, how its tables join, what each one is and about how many rows it has; with tables (area.table), the rows, columns, keys and indexes of each, and the first and last day of its dates, so ask for every table you need in one call.',
            inputSchema: z.object({
                database: databaseSchema,
                area: z.string().optional().describe('An area (schema) name'),
                tables: z
                    .array(z.string())
                    .min(1)
                    .optional()
                    .describe('Tables or views, each as area.table'),
            }),
            annotations: { readOnlyHint: true },
        },
        asAssistant(async (caller, { database, area, tables }) =>
            onDatabase(caller, database, async (connection) => {
                if (tables) {
                    return describeTables(connection, database, tables);
                }

                return text(
                    area
                        ? await describeArea(connection, area)
                        : await describeDatabase(connection),
                );
            }),
        ),
    );

    server.registerTool(
        'describe_measures',
        {
            title: "Describe the company's measures",
            description:
                'Lists the datasets you can ask query_measures for: what each one holds, what each of its measures means, and what they can be split and filtered by.',
            inputSchema: z.object({}),
            annotations: { readOnlyHint: true },
        },
        asAssistant(async (caller) =>
            text(
                await onDatabase(caller, 'warehouse', (connection) =>
                    describeMeasures(connection, company.datasets),
                ),
            ),
        ),
    );

    server.registerTool(
        'query_measures',
        {
            title: "Calculate the company's measures",
            description: `Calculates measures of one dataset by the company's own definitions, for the period, splits and filters you choose, and returns their table with the SQL behind it, ${RETURNED_ROWS} rows at most unless you ask for more. recordsFrom and recordsTo are the first and last day with records among those counted: a period that goes past them may be incomplete. To compare datasets, such as sales with their targets, ask for each one with the same splits.`,
            inputSchema: measuresRequest,
            annotations: { readOnlyHint: true },
        },
        asAssistant(async (caller, request) =>
            text(
                JSON.stringify(
                    await queryMeasures(
                        caller,
                        company.datasets,
                        request,
                        queries,
                    ),
                ),
            ),
        ),
    );

    server.registerTool(
        'run_query',
        {
            title: 'Query the company data',
            description: `Runs one read-only SQL statement on a company database and returns its columns and rows, ${RETURNED_ROWS} at most unless you ask for more, with whether the rows were cut off and how many there were.`,
            inputSchema: z.object({
                database: databaseSchema,
                sql: z
                    .string()
                    .min(1)
                    .describe(
                        "One PostgreSQL statement. Write AS before every column alias, because names such as month and year are keywords. Write the end of a date range with the date first, as in orderdate >= '2025-01-01' AND '2026-01-01' > orderdate",
                    ),
                rows: z
                    .int()
                    .positive()
                    .optional()
                    .describe(
                        `The most rows to return, when the table that answers the question has more than ${RETURNED_ROWS}`,
                    ),
            }),
            annotations: { readOnlyHint: true },
        },
        asAssistant(async (caller, { database, sql, rows }) =>
            text(
                JSON.stringify(
                    await runQuery(caller, database, sql, queries, rows),
                ),
            ),
        ),
    );

    server.registerTool(
        'request_change',
        {
            title: 'Ask for a change to the live records',
            description: `Asks the user to approve one INSERT, UPDATE, DELETE or MERGE statement on the operational database, and returns the rows it would change, before and after, at most ${RETURNED_ROWS}. The statement runs once the user approves it. Each request changes rows of one table; for several tables, make several requests, and wait for a request to be approved before making one that depends on it.`,
            inputSchema: z.object({
                sql: z
                    .string()
                    .min(1)
                    .describe(
                        'One PostgreSQL statement that changes rows, without RETURNING',
                    ),
                reason: z
                    .string()
                    .min(1)
                    .describe(
                        'What the change does and why, in plain words, for the user who decides on it',
                    ),
            }),
            annotations: { readOnlyHint: false, destructiveHint: false },
        },
        asAssistant(async (caller, { sql, reason }) => {
            const { id, preview } = await actions.request(caller, {
                kind: 'sql',
                payload: { sql },
                reason,
            });

            return {
                ...text(
                    JSON.stringify({
                        request: id,
                        status: 'waiting for approval',
                        ...preview,
                        rows: preview.rows.slice(0, RETURNED_ROWS),
                    }),
                ),
                _meta: { [ACTION_ID]: id },
            };
        }),
    );

    return server;
}
