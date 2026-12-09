import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getEnv, parsePreviousEncryptionKeys } from '../../src/config/env.js';

describe('API environment encryption configuration validation', () => {
  const baselineEnv: Record<string, string | undefined> = { ...process.env };

  function restoreEnv(): void {
    for (const key of Object.keys(process.env)) {
      if (!(key in baselineEnv)) {
        delete process.env[key];
      }
    }
    for (const [key, value] of Object.entries(baselineEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }

  beforeEach(() => {
    restoreEnv();
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://tenabridge:tenabridge_dev_password@localhost:55432/tenabridge_test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ??
      'tenabridge-test-access-secret-at-least-32-characters';
    process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID = 'v2';
    process.env.REFRESH_TOKEN_ENCRYPTION_KEY =
      'active-encryption-secret-at-least-32-characters';
    delete process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS;
  });

  afterEach(() => {
    restoreEnv();
  });

  it('accepts two distinct previous key IDs', () => {
    const parsed = parsePreviousEncryptionKeys(
      'v0:previous-secret-zero-at-least-32-chars, v1:previous-secret-one-at-least-32-chars',
      'v2',
    );

    expect(parsed.size).toBe(2);
    expect(parsed.get('v0')).toBe('previous-secret-zero-at-least-32-chars');
    expect(parsed.get('v1')).toBe('previous-secret-one-at-least-32-chars');
  });

  it('rejects duplicate previous key IDs without exposing secrets or overwriting silently', () => {
    const secretA = 'first-duplicate-secret-at-least-32-characters';
    const secretB = 'second-duplicate-secret-at-least-32-characters';
    process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS = `v1:${secretA},v1:${secretB}`;

    let parserError: unknown;
    try {
      parsePreviousEncryptionKeys(process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS, 'v2');
    } catch (error) {
      parserError = error;
    }
    expect(parserError).toBeInstanceOf(Error);
    expect((parserError as Error).message).toContain('Duplicate encryption keyId');
    expect((parserError as Error).message).toContain('v1');
    expect((parserError as Error).message).not.toContain(secretA);
    expect((parserError as Error).message).not.toContain(secretB);

    let envError: unknown;
    try {
      getEnv();
    } catch (error) {
      envError = error;
    }
    expect(envError).toBeDefined();
    expect(String(envError)).toContain('Duplicate encryption keyId');
    expect(String(envError)).not.toContain(secretA);
    expect(String(envError)).not.toContain(secretB);
  });

  it('rejects a previous key ID matching the active key ID', () => {
    const activeSecret = 'active-encryption-secret-at-least-32-characters';
    const collidingSecret = 'colliding-previous-secret-at-least-32-chars';
    process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID = 'v2';
    process.env.REFRESH_TOKEN_ENCRYPTION_KEY = activeSecret;
    process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS = `v1:previous-secret-one-at-least-32-chars,v2:${collidingSecret}`;

    let captured: unknown;
    try {
      getEnv();
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeDefined();
    expect(String(captured)).toContain('v2');
    expect(String(captured)).toContain('REFRESH_TOKEN_ENCRYPTION_KEY_ID');
    expect(String(captured)).not.toContain(activeSecret);
    expect(String(captured)).not.toContain(collidingSecret);
  });

  it('accepts a valid active key together with distinct previous keys through getEnv()', () => {
    process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID = 'v3';
    process.env.REFRESH_TOKEN_ENCRYPTION_KEY =
      'active-v3-encryption-secret-at-least-32-chars';
    process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS =
      'v1:old-v1-encryption-secret-at-least-32-characters,v2:old-v2-encryption-secret-at-least-32-characters';

    const env = getEnv();
    expect(env.REFRESH_TOKEN_ENCRYPTION_KEY_ID).toBe('v3');
    expect(env.REFRESH_TOKEN_ENCRYPTION_KEY).toBe(
      'active-v3-encryption-secret-at-least-32-chars',
    );
    expect(env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS).toBe(
      'v1:old-v1-encryption-secret-at-least-32-characters,v2:old-v2-encryption-secret-at-least-32-characters',
    );
  });

  it('rejects missing required active encryption key', () => {
    delete process.env.REFRESH_TOKEN_ENCRYPTION_KEY;

    expect(() => getEnv()).toThrow(/REFRESH_TOKEN_ENCRYPTION_KEY/);
  });
});
