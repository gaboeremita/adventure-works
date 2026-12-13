import {
    type CompanyDatabase,
    companyDatabaseName,
    companyDatabases,
} from '../company-databases.ts';
import { connect } from '../connection.ts';
import { Seeder } from './seeder.ts';

interface Relation {
    schemaName: string;
    tableName: string;
    isTable: boolean;
}

/**
 * Adds a database permission for every privilege on every table and view in both company
 * databases. Views only allow reading, and the warehouse is read-only.
 */
export class DatabasePermissionsSeeder extends Seeder {
    async run(): Promise<void> {
        for (const database of companyDatabases) {
            const relations = await this.relations(database);

            const rows = relations.flatMap((relation) =>
                this.privilegesFor(database, relation).map((privilege) => ({
                    ...relation,
                    privilege,
                })),
            );

            await this.pool.query(
                `INSERT INTO database_permissions (database, schema_name, table_name, privilege)
                 SELECT $1, schema_name, table_name, privilege::table_privilege
                 FROM unnest($2::text[], $3::text[], $4::text[]) AS row (schema_name, table_name, privilege)
                 ON CONFLICT DO NOTHING`,
                [
                    database,
                    rows.map((row) => row.schemaName),
                    rows.map((row) => row.tableName),
                    rows.map((row) => row.privilege),
                ],
            );
        }
    }

    private async relations(database: CompanyDatabase): Promise<Relation[]> {
        const company = await connect(companyDatabaseName(database));

        try {
            const result = await company.query<Relation>(
                `SELECT namespace.nspname AS "schemaName", class.relname AS "tableName",
                        class.relkind IN ('r', 'p') AS "isTable"
                 FROM pg_class AS class
                 JOIN pg_namespace AS namespace ON namespace.oid = class.relnamespace
                 WHERE class.relkind IN ('r', 'p', 'v', 'm')
                   AND namespace.nspname NOT LIKE 'pg\\_%'
                   AND namespace.nspname <> 'information_schema'`,
            );

            return result.rows;
        } finally {
            await company.end();
        }
    }

    private privilegesFor(
        database: CompanyDatabase,
        relation: Relation,
    ): string[] {
        if (database === 'operational' && relation.isTable) {
            return ['select', 'insert', 'update', 'delete'];
        }

        return ['select'];
    }
}
