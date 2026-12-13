import { randomBytes } from 'node:crypto';
import { escapeIdentifier } from 'pg';
import type { Queryable } from './connection.ts';

export type DatabaseRoles = ReturnType<typeof createDatabaseRoles>;

/**
 * The PostgreSQL roles behind assistants and roles. None can log in: an
 * assistant's database role is a member of the database roles of its roles, and
 * the server switches to it with SET ROLE for each of the assistant's queries.
 * Roles belong to the whole database server, so a role made through one
 * database exists in every database.
 */
export function createDatabaseRoles() {
    return {
        /**
         * A new role name with the given prefix, unique across the database server.
         */
        newName(prefix: 'assistant' | 'role'): string {
            return `${prefix}_${randomBytes(6).toString('hex')}`;
        },

        async create(database: Queryable, name: string): Promise<void> {
            await database.query(
                `CREATE ROLE ${escapeIdentifier(name)} NOLOGIN`,
            );
        },

        async drop(database: Queryable, name: string): Promise<void> {
            await database.query(`DROP ROLE ${escapeIdentifier(name)}`);
        },
    };
}
