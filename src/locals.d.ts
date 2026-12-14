import type { AssistantLogin } from './assistants/assistants-repository.ts';
import type { Client } from './clients/clients-repository.ts';

declare global {
    namespace Express {
        interface Locals {
            /** The client authenticated by its token, on the admin routes. */
            client: Client;
            /** The assistant authenticated by its token, on /mcp. */
            assistant: AssistantLogin;
        }
    }
}
