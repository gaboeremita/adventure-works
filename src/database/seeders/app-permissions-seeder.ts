import { Seeder } from './seeder.ts';

/**
 * Every app permission, by name, with what it allows.
 */
export const appPermissions: Record<string, string> = {
    'email.read': 'Read email in the company mailbox.',
    'email.send': 'Send email from the company mailbox.',
    'calendar.read': 'Read events in the company calendar.',
    'calendar.write':
        'Create, change and cancel events in the company calendar.',
    'slack.read': 'Read messages in the company Slack workspace.',
    'slack.send': 'Post messages in the company Slack workspace.',
};

/**
 * Adds every app permission. Existing ones get their current description.
 */
export class AppPermissionsSeeder extends Seeder {
    async run(): Promise<void> {
        const names = Object.keys(appPermissions);

        await this.pool.query(
            `INSERT INTO app_permissions (name, description)
             SELECT * FROM unnest($1::text[], $2::text[])
             ON CONFLICT (name) DO UPDATE SET description = excluded.description`,
            [names, names.map((name) => appPermissions[name])],
        );
    }
}
