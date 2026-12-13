import { z } from 'zod';

export const createAssistantSchema = z.object({
    name: z.string().trim().min(1),
});

export const assistantIdSchema = z.string().regex(/^\d+$/);
