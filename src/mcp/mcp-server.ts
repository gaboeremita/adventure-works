import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { ActionsService } from '../actions/actions-service.ts';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import {
    type CompanyDatabase,
    companyDatabases,
} from '../database/company-databases.ts';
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

const INSTRUCTIONS = `Adventure Works Cycles makes bicycles, parts, clothing and accessories, and sells them online to individual customers and through resellers (bike shops) in North America, Europe and Australia.

Its data is in two PostgreSQL databases:
- operational: the live records, up to the minute. Use it for single orders, customers, products or people, and for anything that happened today.
- warehouse: history for analysis, rebuilt every night from the operational database. Use it for totals, trends and comparisons over months or years.

Before querying a subject, call describe_schema: first with only the database for its map, then with an area for that area's tables, then with the tables you need for their columns and keys, all in one call. It only shows what you are allowed to read.

run_query runs one read-only SQL statement as you, in PostgreSQL's dialect, and returns at most ${RETURNED_ROWS} rows. Aggregate in SQL rather than fetching many rows. A statement is stopped after 60 seconds. When PostgreSQL refuses a table, you do not have access to it.

request_change is how a change reaches the user: it previews the change, shows it to them to approve or deny, and runs it once they approve. A change you only describe in your reply never reaches them. describe_schema says which changes you can ask for in each table. Read the rows first, then request exactly the change the user wants. Check every value in the result, and only then tell the user what waits for their decision, which you hear in a later message.`;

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

/**
 * Describes every table asked for. A table that cannot be described is
 * answered with its error in its place; the result is an error only when
 * none could be described.
 */
async function describeTables(
    connection: Parameters<typeof describeTable>[0],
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
    assistant: AssistantLogin | null,
    queries: QueriesRepository,
    actions: ActionsService,
): McpServer {
    const server = new McpServer(
        { name: 'adventure-works', version: '1.0.0' },
        {
            instructions: INSTRUCTIONS,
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
                'Describes a company database at three levels: with only the database, its map; with an area (such as sales or humanresources), that area and the tables you can read in it; with tables (area.table), the columns and keys of each, so ask for every table you need in one call.',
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
        asAssistant(async (caller, { database, area, tables }) => {
            const connection = await connectAsAssistant(caller, database);

            try {
                if (tables) {
                    return await describeTables(connection, database, tables);
                }

                return text(
                    area
                        ? await describeArea(connection, area)
                        : await describeDatabase(connection),
                );
            } finally {
                await connection.end();
            }
        }),
    );

    server.registerTool(
        'run_query',
        {
            title: 'Query the company data',
            description: `Runs one read-only SQL statement on a company database and returns its columns and at most ${RETURNED_ROWS} rows, with the full row count and whether the rows were cut off.`,
            inputSchema: z.object({
                database: databaseSchema,
                sql: z
                    .string()
                    .min(1)
                    .describe(
                        "One PostgreSQL statement. Write the end of a date range with the date first, as in orderdate >= '2025-01-01' AND '2026-01-01' > orderdate",
                    ),
            }),
            annotations: { readOnlyHint: true },
        },
        asAssistant(async (caller, { database, sql }) =>
            text(
                JSON.stringify(await runQuery(caller, database, sql, queries)),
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
