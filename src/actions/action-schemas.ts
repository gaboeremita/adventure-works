import { z } from 'zod';

export const actionIdSchema = z.string().regex(/^\d+$/);

export const sqlPayloadSchema = z.object({ sql: z.string().min(1) });

export const listActionsSchema = z.object({
    ids: z
        .string()
        .transform((ids) => ids.split(','))
        .pipe(z.array(actionIdSchema)),
});

export const actionRowsSchema = z.object({
    offset: z.coerce.number().int().min(0).default(0),
});

export const decisionSchema = z.object({ version: actionIdSchema });
