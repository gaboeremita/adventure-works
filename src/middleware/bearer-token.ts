import type { Request } from 'express';

/**
 * The bearer token the request carries, if any.
 */
export function bearerToken(request: Request): string | undefined {
    const [scheme, token] = request.get('Authorization')?.split(' ') ?? [];

    return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}
