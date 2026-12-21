import type { ServerExtension } from '@modelcontextprotocol/server';

/**
 * Where the admin API is mounted, relative to the server's address.
 */
export const ADMIN_PATH = '/admin';

/**
 * The MCP extension that tells a client application this server manages its
 * assistants: it creates them, gives them roles and waits for the user's
 * approval of the changes they ask for, through the admin API at `path`.
 */
export const assistantAdministration: ServerExtension = {
    id: 'vera/assistant-administration',
    setup(context) {
        context.capability({ path: ADMIN_PATH });
    },
};
