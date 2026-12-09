import { z } from 'zod';

const KEY_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function parseNormalizedHttpOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const originEntrySchema = z
  .string()
  .trim()
  .min(1)
  .refine((val) => val !== '*' && val.toLowerCase() !== 'null')
  .transform((val) => {
    const normalized = parseNormalizedHttpOrigin(val);
    if (!normalized) {
      throw new Error('Origin must use http or https');
    }
    return normalized;
  });

export function parseAllowedOrigins(corsOrigin: string): Set<string> {
  const entries = corsOrigin
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const allowed = new Set<string>();
  for (const entry of entries) {
    const parsed = originEntrySchema.safeParse(entry);
    if (parsed.success) {
      allowed.add(parsed.data);
    }
  }
  return allowed;
}

export function parsePreviousEncryptionKeys(
  raw?: string,
  activeKeyId?: string,
): Map<string, string> {
  const keys = new Map<string, string>();
  if (!raw || raw.trim().length === 0) {
    return keys;
  }

  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex <= 0) {
      throw new Error('Previous encryption key entries must follow <keyId>:<secret> format');
    }
    const keyId = trimmed.slice(0, colonIndex).trim();
    const secret = trimmed.slice(colonIndex + 1).trim();
    if (!KEY_ID_PATTERN.test(keyId) || keyId.length > 32) {
      throw new Error(`Invalid encryption keyId: ${keyId}`);
    }
    if (secret.length < 32) {
      throw new Error(`Encryption secret for ${keyId} must be at least 32 characters`);
    }
    if (keys.has(keyId)) {
      throw new Error(
        `Duplicate encryption keyId in REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS: ${keyId}`,
      );
    }
    if (activeKeyId !== undefined && keyId === activeKeyId) {
      throw new Error(
        `Previous encryption keyId "${keyId}" cannot match active REFRESH_TOKEN_ENCRYPTION_KEY_ID`,
      );
    }
    keys.set(keyId, secret);
  }
  return keys;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1),
    TEST_DATABASE_URL: z.string().min(1).optional(),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    JWT_ISSUER: z.string().trim().min(1).default('tenabridge-api'),
    JWT_AUDIENCE: z.string().trim().min(1).default('tenabridge-web'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    REFRESH_TOKEN_ENCRYPTION_KEY_ID: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(KEY_ID_PATTERN)
      .default('v1'),
    REFRESH_TOKEN_ENCRYPTION_KEY: z
      .string()
      .min(32)
      .refine((val) => val.trim().length >= 32, {
        message:
          'REFRESH_TOKEN_ENCRYPTION_KEY must contain at least 32 characters after trimming leading and trailing whitespace',
      }),
    REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS: z.string().optional(),
    REFRESH_IDEMPOTENCY_TTL_SECONDS: z.coerce.number().int().positive().max(86400).default(300),
    CORS_ORIGIN: z
      .string()
      .default('http://localhost:3000')
      .refine((val) => parseAllowedOrigins(val).size > 0, {
        message: 'CORS_ORIGIN must include at least one valid http(s) origin',
      }),
  })
  .superRefine((data, ctx) => {
    try {
      parsePreviousEncryptionKeys(
        data.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS,
        data.REFRESH_TOKEN_ENCRYPTION_KEY_ID,
      );
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        path: ['REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS'],
        message:
          error instanceof Error
            ? error.message
            : 'Invalid REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS configuration',
      });
    }
  });

export type ApiEnv = z.infer<typeof envSchema>;

export function getEnv(): ApiEnv {
  return envSchema.parse(process.env);
}
