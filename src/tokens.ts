import { createHash, randomBytes } from 'node:crypto';

/**
 * Generates a new secret token: 32 random bytes as URL-safe base64 text.
 */
export function generateToken(): string {
    return randomBytes(32).toString('base64url');
}

/**
 * The SHA-256 hash of a token, as hexadecimal text. Only this is stored.
 */
export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}
