import { z } from 'zod';

export const roleIdSchema = z.string().regex(/^\d+$/);

export const replaceAssistantRolesSchema = z.object({
    roleIds: z.array(roleIdSchema).min(1),
});

export const rolePermissionsQuerySchema = z.object({
    group: z.string().optional(),
});
