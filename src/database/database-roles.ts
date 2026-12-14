import { randomBytes } from 'node:crypto';
import { escapeIdentifier, escapeLiteral } from 'pg';
import type { Queryable } from './connection.ts';

export type DatabaseRoles = ReturnType<typeof createDatabaseRoles>;

/**
 * The PostgreSQL roles behind assistants and roles. An assistant's database
 * role is a member of the database roles of its roles, and the server logs in
 * as it to run the assistant's queries, so nothing in them can act with more
 * than its grants. A role's database role only holds grants. Roles belong to the whole database server, so a role made through one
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

        /**
         * Creates a role. With a password it can log in, as an assistant's role
         * does; without one it only holds grants, as a role's role does.
         */
        async create(
            database: Queryable,
            name: string,
            password?: string,
        ): Promise<void> {
            const login =
                password === undefined
                    ? 'NOLOGIN'
                    : `LOGIN PASSWORD ${escapeLiteral(password)}`;

            await database.query(
                `CREATE ROLE ${escapeIdentifier(name)} ${login}`,
            );
        },

        async drop(database: Queryable, name: string): Promise<void> {
            await database.query(`DROP ROLE ${escapeIdentifier(name)}`);
        },

        /**
         * Makes `member` a member of `role`, so it can do whatever `role` is
         * granted.
         */
        async addMember(
            database: Queryable,
            role: string,
            member: string,
        ): Promise<void> {
            await database.query(
                `GRANT ${escapeIdentifier(role)} TO ${escapeIdentifier(member)}`,
            );
        },

        async removeMember(
            database: Queryable,
            role: string,
            member: string,
        ): Promise<void> {
            await database.query(
                `REVOKE ${escapeIdentifier(role)} FROM ${escapeIdentifier(member)}`,
            );
        },
    };
}
