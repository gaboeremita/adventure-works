import { z } from 'zod';

export const replaceAssistantRolesSchema = z.object({
    roleIds: z.array(z.string().regex(/^\d+$/)).min(1),
});
