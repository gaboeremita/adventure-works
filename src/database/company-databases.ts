import { setting } from './connection.ts';

/**
 * The two company databases, by their part in the company: the operational
 * database of live records and the warehouse built from it.
 */
export type CompanyDatabase = 'operational' | 'warehouse';

export const companyDatabases: CompanyDatabase[] = ['operational', 'warehouse'];

/**
 * The actual database name of a company database, from DB_DATABASE or
 * DB_WAREHOUSE_DATABASE.
 */
export function companyDatabaseName(database: CompanyDatabase): string {
    return setting(
        database === 'operational' ? 'DB_DATABASE' : 'DB_WAREHOUSE_DATABASE',
    );
}
