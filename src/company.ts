import type { CompanyDatabase } from './database/company-databases.ts';
import { setting } from './database/connection.ts';
import type { Dataset } from './mcp/measures.ts';

export type Privilege = 'select' | 'insert' | 'update' | 'delete';

/**
 * Which permissions a rule gives: the privileges on the named tables of a
 * schema, on every table of a schema when no tables are named, or on every
 * table of the database when no schema is named.
 */
export interface Rule {
    database: CompanyDatabase;
    schema?: string;
    tables?: string[];
    privileges: Privilege[];
}

/**
 * What the server needs to know about the company it runs for. Each company
 * has a folder in `companies` with a company.ts that exports this, next to the
 * setup that creates its operational database and the SQL files that build its
 * warehouse.
 */
export interface Company {
    /** The name the MCP server gives itself. */
    name: string;
    /** What the company is and what to know before reading its data, for assistants. */
    introduction: string;
    /** The starting roles, each with the database permissions it gives. */
    roles: Record<string, Rule[]>;
    /** Tables, as schema.table, that only the Administrator role can reach. */
    restrictedTables: string[];
    /** The measures assistants can ask for by name, by dataset. */
    datasets: Record<string, Dataset>;
}

/**
 * The folder of the company named by COMPANY.
 */
export function companyDirectory(): URL {
    return new URL(`../companies/${setting('COMPANY')}/`, import.meta.url);
}

/**
 * Loads the company named by COMPANY.
 */
export async function loadCompany(): Promise<Company> {
    const { company } = (await import(
        new URL('company.ts', companyDirectory()).href
    )) as { company: Company };

    return company;
}
