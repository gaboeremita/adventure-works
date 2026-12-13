import { escapeIdentifier } from 'pg';
import {
    type CompanyDatabase,
    companyDatabaseName,
    companyDatabases,
} from '../database/company-databases.ts';
import { connect, type Queryable } from '../database/connection.ts';

interface Grant {
    databaseRole: string;
    schemaName: string;
    tableName: string;
    privilege: string;
}

/**
 * Makes the grants in the company databases match the database permissions recorded in
 * the MCP server database: for each role with a database role, everything it
 * was granted is revoked and its current permissions are granted again.
 *
 * `database` limits this to one company database, such as the warehouse after
 * it is rebuilt; `roleId` limits it to one role.
 */
export async function applyRoleGrants(
    mcp: Queryable,
    { database, roleId }: { database?: CompanyDatabase; roleId?: string } = {},
): Promise<void> {
    const roles = await mcp.query<{ databaseRole: string }>(
        `SELECT database_role AS "databaseRole" FROM roles
         WHERE database_role IS NOT NULL AND ($1::bigint IS NULL OR id = $1)`,
        [roleId ?? null],
    );

    if (roles.rows.length === 0) {
        return;
    }

    for (const companyDatabase of database ? [database] : companyDatabases) {
        const grants = await mcp.query<Grant>(
            `SELECT role.database_role AS "databaseRole", permission.schema_name AS "schemaName",
                    permission.table_name AS "tableName", permission.privilege::text AS privilege
             FROM roles AS role
             JOIN database_permission_role ON database_permission_role.role_id = role.id
             JOIN database_permissions AS permission ON permission.id = database_permission_role.database_permission_id
             WHERE role.database_role IS NOT NULL AND permission.database = $1
               AND ($2::bigint IS NULL OR role.id = $2)`,
            [companyDatabase, roleId ?? null],
        );

        const connection = await connect(companyDatabaseName(companyDatabase));

        try {
            const schemas = await connection.query<{ name: string }>(
                `SELECT nspname AS name FROM pg_namespace
                 WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema'`,
            );

            const statements: string[] = [];

            for (const { databaseRole } of roles.rows) {
                for (const { name } of schemas.rows) {
                    statements.push(
                        `REVOKE ALL ON ALL TABLES IN SCHEMA ${escapeIdentifier(name)} FROM ${escapeIdentifier(databaseRole)}`,
                        `REVOKE USAGE ON SCHEMA ${escapeIdentifier(name)} FROM ${escapeIdentifier(databaseRole)}`,
                    );
                }
            }

            for (const grant of grants.rows) {
                const role = escapeIdentifier(grant.databaseRole);
                const schema = escapeIdentifier(grant.schemaName);

                statements.push(
                    `GRANT USAGE ON SCHEMA ${schema} TO ${role}`,
                    `GRANT ${grant.privilege.toUpperCase()} ON ${schema}.${escapeIdentifier(grant.tableName)} TO ${role}`,
                );
            }

            await connection.query(`BEGIN; ${statements.join('; ')}; COMMIT`);
        } finally {
            await connection.end();
        }
    }
}
