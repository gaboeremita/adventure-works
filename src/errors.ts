import type { z } from 'zod';

/**
 * The request has no valid credentials.
 */
export class UnauthorizedError extends Error {}

/**
 * The thing asked for does not exist, or belongs to someone else.
 */
export class NotFoundError extends Error {}

/**
 * The request body does not match what the endpoint expects.
 */
export class ValidationError extends Error {
    readonly issues: z.core.$ZodIssue[];

    constructor(issues: z.core.$ZodIssue[]) {
        super('The request is not valid');
        this.issues = issues;
    }
}

/**
 * Parses a request value with a zod schema, throwing a ValidationError with
 * every problem found.
 */
export function validate<Schema extends z.ZodType>(
    schema: Schema,
    value: unknown,
): z.infer<Schema> {
    const result = schema.safeParse(value);

    if (!result.success) {
        throw new ValidationError(result.error.issues);
    }

    return result.data;
}
