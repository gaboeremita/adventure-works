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
import { connectAsAssistant } from './assistant-connection.ts';
import { assistantAdministration } from './assistant-administration.ts';
import type { QueriesRepository } from './queries-repository.ts';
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

The tables of each database that you are allowed to read are listed below. Before querying a subject, call describe_schema with all the tables you need, together, for their columns and keys. With an area it tells how that area's tables join and what to watch out for.

run_query runs one read-only SQL statement as you, in PostgreSQL's dialect, and returns at most ${RETURNED_ROWS} rows unless you ask for more with rows. Aggregate in SQL when you read the result yourself, and ask for every row when a program reads it. A statement is stopped after 60 seconds. When PostgreSQL refuses a table, you do not have access to it.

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
                'Describes a company database at three levels: with only the database, what it holds and the tables you can read, by area; with an area, how its tables join and what each one is; with tables (area.table), the columns and keys of each, so ask for every table you need in one call.',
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
        'run_query',
        {
            title: 'Query the company data',
            description: `Runs one read-only SQL statement on a company database and returns its columns and rows, ${RETURNED_ROWS} at most unless you ask for more, with the full row count and whether the rows were cut off.`,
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
                        'The most rows to return, such as 100000 for a program that needs all of them',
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
