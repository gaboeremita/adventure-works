import pg from 'pg';
import type { AssistantLogin } from '../assistants/assistants-repository.ts';
import {
    type CompanyDatabase,
    companyDatabaseName,
} from '../database/company-databases.ts';
import { connectionConfig } from '../database/connection.ts';
import { decrypt } from '../encryption.ts';

/**
 * How long one statement of an assistant may run, in milliseconds.
 */
export const STATEMENT_TIMEOUT = 60_000;

/**
 * Opens a connection to a company database that logs in as the assistant's
 * own database role, so PostgreSQL allows exactly what its roles are granted
 * and nothing it runs can act as anyone else. Every transaction on it is
 * read-only, and each statement stops after STATEMENT_TIMEOUT.
 */
export async function connectAsAssistant(
    assistant: AssistantLogin,
    database: CompanyDatabase,
): Promise<pg.Client> {
    if (!assistant.databaseRole || !assistant.databasePassword) {
        throw new Error('This assistant has no database login');
    }

    const client = new pg.Client({
        ...connectionConfig(companyDatabaseName(database)),
        user: assistant.databaseRole,
        password: decrypt(assistant.databasePassword),
        statement_timeout: STATEMENT_TIMEOUT,
        options: '-c default_transaction_read_only=on',
    });

    await client.connect();

    return client;
}
