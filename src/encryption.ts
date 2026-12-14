import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { setting } from './database/connection.ts';

/**
 * The key from APP_KEY: 32 random bytes written as base64, for example from
 * `openssl rand -base64 32`.
 */
function key(): Buffer {
    const value = Buffer.from(setting('APP_KEY'), 'base64');

    if (value.length !== 32) {
        throw new Error('APP_KEY must be 32 bytes written as base64');
    }

    return value;
}

/**
 * Encrypts text with AES-256-GCM. The result holds the nonce, the
 * authentication tag and the encrypted text, as base64.
 */
export function encrypt(text: string): string {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), nonce);
    const encrypted = Buffer.concat([
        cipher.update(text, 'utf8'),
        cipher.final(),
    ]);

    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString(
        'base64',
    );
}

/**
 * Decrypts what `encrypt` returned. Throws if it was changed or encrypted with
 * another key.
 */
export function decrypt(value: string): string {
    const data = Buffer.from(value, 'base64');
    const decipher = createDecipheriv(
        'aes-256-gcm',
        key(),
        data.subarray(0, 12),
    );
    decipher.setAuthTag(data.subarray(12, 28));

    return Buffer.concat([
        decipher.update(data.subarray(28)),
        decipher.final(),
    ]).toString('utf8');
}
