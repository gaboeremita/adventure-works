import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import { companyDatabases } from '../database/company-databases.ts';
import { connectAsAssistant } from './assistant-connection.ts';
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

Before querying a subject, call describe_schema: first with only the database for its map, then with an area for that area's tables, then with a table for its columns and keys. It only shows what you are allowed to read.

run_query runs one read-only SQL statement as you, in PostgreSQL's dialect, and returns at most ${RETURNED_ROWS} rows. Aggregate in SQL rather than fetching many rows. A statement is stopped after 60 seconds. When PostgreSQL refuses a table, you do not have access to it.`;

function text(value: string) {
    return { content: [{ type: 'text' as const, text: value }] };
}

function failure(error: unknown) {
    return {
        ...text(error instanceof Error ? error.message : String(error)),
        isError: true,
    };
}

const databaseSchema = z
    .enum(companyDatabases)
    .describe(
        'operational for live records, warehouse for history and analysis',
    );

/**
 * The MCP server for one assistant: its tools read the company databases as
 * the assistant's own database role.
 */
export function createMcpServer(
    assistant: AssistantLogin,
    queries: QueriesRepository,
): McpServer {
    const server = new McpServer(
        { name: 'adventure-works', version: '1.0.0' },
        { instructions: INSTRUCTIONS },
    );

    server.registerTool(
        'describe_schema',
        {
            title: 'Describe the company data',
            description:
                'Describes a company database at three levels: with only the database, its map; with an area (such as sales or humanresources), that area and the tables you can read in it; with a table (area.table), its columns and keys.',
            inputSchema: z.object({
                database: databaseSchema,
                area: z.string().optional().describe('An area (schema) name'),
                table: z
                    .string()
                    .optional()
                    .describe('A table or view, as area.table'),
            }),
            annotations: { readOnlyHint: true },
        },
        async ({ database, area, table }) => {
            try {
                const connection = await connectAsAssistant(
                    assistant,
                    database,
                );

                try {
                    if (table) {
                        return text(
                            await describeTable(connection, database, table),
                        );
                    }

                    return text(
                        area
                            ? await describeArea(connection, area)
                            : await describeDatabase(connection),
                    );
                } finally {
                    await connection.end();
                }
            } catch (error) {
                return failure(error);
            }
        },
    );

    server.registerTool(
        'run_query',
        {
            title: 'Query the company data',
            description: `Runs one read-only SQL statement on a company database and returns its columns and at most ${RETURNED_ROWS} rows, with the full row count and whether the rows were cut off.`,
            inputSchema: z.object({
                database: databaseSchema,
                sql: z.string().min(1).describe('One PostgreSQL statement'),
            }),
            annotations: { readOnlyHint: true },
        },
        async ({ database, sql }) => {
            try {
                return text(
                    JSON.stringify(
                        await runQuery(assistant, database, sql, queries),
                    ),
                );
            } catch (error) {
                return failure(error);
            }
        },
    );

    return server;
}
