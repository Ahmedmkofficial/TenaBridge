import 'dotenv/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  AccountStatus,
  Prisma,
  Role,
  type User,
} from '@prisma/client';
import {
  ChangePasswordRequestSchema,
  LoginRequestSchema,
  RegisterPatientRequestSchema,
  UpdateProfileRequestSchema,
  type ChangePasswordRequest,
  type LoginRequest,
  type RegisterPatientRequest,
  type UpdateProfileRequest,
} from '@tenabridge/shared';
import { prisma } from '../../db/client.js';
import {
  getEnv,
  parseAllowedOrigins,
  parseNormalizedHttpOrigin,
  parsePreviousEncryptionKeys,
} from '../../config/env.js';
import { ApiError } from '../../lib/http.js';

const RefreshCookieSchema = z.string().trim().min(1).max(512);
const HeaderStringSchema = z.string().trim().min(1);
const IdempotencyKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/);

const IDEMPOTENCY_KEY_SALT = Buffer.from('tenabridge:refresh-idempotency:v1', 'utf8');

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(
  payload: { sub: string; role: Role; status: AccountStatus },
  secretOverride?: string,
): { accessToken: string; expiresInSeconds: number } {
  const env = getEnv();
  return {
    accessToken: jwt.sign(
      { sub: payload.sub, role: payload.role, status: payload.status },
      secretOverride ?? env.JWT_ACCESS_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: env.JWT_ACCESS_TTL_SECONDS,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      },
    ),
    expiresInSeconds: env.JWT_ACCESS_TTL_SECONDS,
  };
}

function accessToken(user: User): { accessToken: string; expiresInSeconds: number } {
  return signAccessToken({ sub: user.id, role: user.role, status: user.status });
}

export function userSummary(user: User) {
  return {
    id: user.id,
    phone: user.phone,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    status: user.status,
    preferredLocale: user.preferredLocale,
    createdAt: user.createdAt.toISOString(),
  };
}

async function audit(
  action: string,
  actorId: string | null,
  req: Request,
  metadata: Prisma.JsonObject = {},
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId,
        action,
        metadata: { ...metadata, requestId: req.requestId },
        ipAddress: req.ip ?? null,
      },
    });
  } catch (error) {
    console.error('Auth audit log write failed', {
      event: 'auth.audit.write_failed',
      action,
      actorId,
      requestId: req.requestId,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      errorCode:
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : undefined,
    });
  }
}

function deriveEncryptionKey(keyId: string, secret: string): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(secret, 'utf8'),
      IDEMPOTENCY_KEY_SALT,
      Buffer.from(keyId, 'utf8'),
      32,
    ),
  );
}

function resolveDecryptionKey(keyId: string): Buffer | null {
  const env = getEnv();
  if (keyId === env.REFRESH_TOKEN_ENCRYPTION_KEY_ID) {
    return deriveEncryptionKey(keyId, env.REFRESH_TOKEN_ENCRYPTION_KEY);
  }
  const previousKeys = parsePreviousEncryptionKeys(env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS);
  const previousSecret = previousKeys.get(keyId);
  if (previousSecret) {
    return deriveEncryptionKey(keyId, previousSecret);
  }
  return null;
}

interface IdempotencyCryptoContext {
  userId: string;
  familyId: string;
  consumedTokenHash: string;
  requestId: string;
  replacementTokenId: string;
}

function buildIdempotencyAad(ctx: IdempotencyCryptoContext): Buffer {
  return Buffer.from(
    `refresh-idempotency:${ctx.userId}:${ctx.familyId}:${ctx.consumedTokenHash}:${ctx.requestId}:${ctx.replacementTokenId}`,
    'utf8',
  );
}

function encryptReplacementToken(
  plaintextToken: string,
  ctx: IdempotencyCryptoContext,
): string {
  const env = getEnv();
  const keyId = env.REFRESH_TOKEN_ENCRYPTION_KEY_ID;
  const key = deriveEncryptionKey(keyId, env.REFRESH_TOKEN_ENCRYPTION_KEY);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(buildIdempotencyAad(ctx));
  const ciphertext = Buffer.concat([
    cipher.update(plaintextToken, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${keyId}:${iv.toString('base64url')}:${authTag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

function decryptReplacementToken(
  encoded: string,
  ctx: IdempotencyCryptoContext,
): string {
  const parts = encoded.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted replacement token envelope');
  }
  const [keyId, ivEncoded, tagEncoded, cipherEncoded] = parts as [
    string,
    string,
    string,
    string,
  ];
  const key = resolveDecryptionKey(keyId);
  if (!key) {
    throw new Error(`Unknown encryption keyId: ${keyId}`);
  }
  const iv = Buffer.from(ivEncoded, 'base64url');
  const authTag = Buffer.from(tagEncoded, 'base64url');
  const ciphertext = Buffer.from(cipherEncoded, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(buildIdempotencyAad(ctx));
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  const env = getEnv();
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: expiresAt,
    path: '/api/v1/auth',
  });
}

function clearRefreshCookie(res: Response): void {
  const env = getEnv();
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/v1/auth',
  });
}

/**
 * Enforces CSRF origin checks for cookie-based refresh requests against `CORS_ORIGIN`.
 *
 * Policy:
 * - Browser requests carrying `Origin` must present a canonical `http(s)` origin in `CORS_ORIGIN`
 *   (rejecting mismatched, malformed, empty, or `'null'` origins with HTTP 403).
 * - Requests missing `Origin` are checked against `Sec-Fetch-Site` (rejecting `'cross-site'` /
 *   `'same-site'` browser contexts without an explicit `Origin`) and `Referer` (when present, its
 *   origin must be allowlisted).
 * - Requests from non-browser clients (native mobile, CLI, automated test suites) without browser
 *   origin headers (`Origin`, `Referer`, cross-origin `Sec-Fetch-Site`) are permitted.
 */
function assertRefreshOriginAllowed(req: Request): void {
  const env = getEnv();
  const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGIN);

  const rawOrigin = req.headers.origin;
  if (rawOrigin !== undefined) {
    const parsedHeader = HeaderStringSchema.safeParse(rawOrigin);
    if (!parsedHeader.success) {
      throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
    }
    const normalized = parseNormalizedHttpOrigin(parsedHeader.data);
    if (!normalized || normalized !== parsedHeader.data || !allowedOrigins.has(normalized)) {
      throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
    }
    return;
  }

  const rawSecFetchSite = req.headers['sec-fetch-site'];
  if (rawSecFetchSite !== undefined) {
    const parsedSite = HeaderStringSchema.safeParse(rawSecFetchSite);
    if (!parsedSite.success) {
      throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
    }
    const site = parsedSite.data.toLowerCase();
    if (site !== 'same-origin' && site !== 'none') {
      throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
    }
  }

  const rawReferer = req.headers.referer;
  if (rawReferer !== undefined) {
    const parsedReferer = HeaderStringSchema.safeParse(rawReferer);
    if (!parsedReferer.success) {
      throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
    }
    const refererOrigin = parseNormalizedHttpOrigin(parsedReferer.data);
    if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
      throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
    }
  }
}

async function createRefreshTokenSession(
  tx: Prisma.TransactionClient,
  userId: string,
  req: Request,
  familyId: string = randomUUID(),
): Promise<{ id: string; token: string; expiresAt: Date; familyId: string }> {
  const env = getEnv();
  const id = randomUUID();
  const token = randomBytes(48).toString('hex');
  const expiresAt = new Date(
    Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
  const rawUserAgent = req.header('user-agent');
  const userAgent =
    typeof rawUserAgent === 'string' && rawUserAgent.trim().length > 0
      ? rawUserAgent.trim().slice(0, 500)
      : null;

  await tx.refreshToken.create({
    data: {
      id,
      userId,
      familyId,
      replacedById: null,
      tokenHash: hashRefreshToken(token),
      userAgent,
      expiresAt,
    },
  });

  return { id, token, expiresAt, familyId };
}

export const authSchemas = {
  RegisterPatientRequestSchema,
  LoginRequestSchema,
  UpdateProfileRequestSchema,
  ChangePasswordRequestSchema,
};

export async function registerPatient(
  input: RegisterPatientRequest,
  req: Request,
  res: Response,
) {
  const passwordHash = await argon2.hash(input.password);
  try {
    const { user, session } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          phone: input.phone ?? null,
          email: input.email ?? null,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          role: Role.PATIENT,
          status: AccountStatus.ACTIVE,
          preferredLocale: input.preferredLocale ?? 'am',
          patientProfile: {
            create: { subCity: input.subCity ?? null },
          },
        },
      });
      const createdSession = await createRefreshTokenSession(tx, createdUser.id, req);
      return { user: createdUser, session: createdSession };
    });
    setRefreshCookie(res, session.token, session.expiresAt);
    await audit('auth.register', user.id, req);
    const auth = accessToken(user);
    return { accessToken: auth.accessToken, expiresInSeconds: auth.expiresInSeconds, user: userSummary(user) };
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      throw new ApiError(409, 'CONFLICT', 'errors.conflict');
    }
    throw error;
  }
}

export async function login(input: LoginRequest, req: Request, res: Response) {
  const identifier = input.identifier;
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }, { phone: identifier }],
    },
  });
  const valid =
    user !== null
      ? await argon2.verify(user.passwordHash, input.password)
      : false;

  if (!user || !valid || user.deletedAt !== null) {
    await audit('auth.login.failure', null, req);
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'errors.invalidCredentials');
  }
  if (user.status === AccountStatus.PENDING_APPROVAL) {
    await audit('auth.login.pending', user.id, req);
    throw new ApiError(403, 'ACCOUNT_PENDING', 'errors.accountPending');
  }
  if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.DEACTIVATED) {
    await audit('auth.login.inactive', user.id, req);
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'errors.accountInactive');
  }

  const { updatedUser, session } = await prisma.$transaction(async (tx) => {
    const nextUser = await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    const nextSession = await createRefreshTokenSession(tx, nextUser.id, req);
    return { updatedUser: nextUser, session: nextSession };
  });

  setRefreshCookie(res, session.token, session.expiresAt);
  await audit('auth.login.success', updatedUser.id, req);
  const auth = accessToken(updatedUser);
  return {
    accessToken: auth.accessToken,
    expiresInSeconds: auth.expiresInSeconds,
    user: userSummary(updatedUser),
  };
}

interface LockedRefreshTokenRow {
  id: string;
  userId: string;
  familyId: string;
  replacedById: string | null;
  revokedAt: Date | null;
  isExpired: boolean;
}

interface LockedIdempotencyRow {
  id: string;
  userId: string;
  familyId: string;
  consumedTokenHash: string;
  replacementTokenId: string;
  encryptedReplacementToken: string;
  replacementExpiresAt: Date;
  isExpired: boolean;
}

interface ReplacementStatusRow {
  revokedAt: Date | null;
  isExpired: boolean;
}

type RefreshTxResult =
  | { outcome: 'not_found' }
  | { outcome: 'idempotency_conflict'; userId: string; familyId: string }
  | { outcome: 'idempotency_stale'; userId: string; familyId: string }
  | { outcome: 'reuse'; userId: string; familyId: string }
  | { outcome: 'expired'; userId: string; familyId: string }
  | { outcome: 'account_missing'; userId: string; familyId: string }
  | { outcome: 'account_pending'; userId: string; familyId: string }
  | { outcome: 'account_inactive'; userId: string; familyId: string }
  | {
      outcome: 'idempotent_replay';
      user: User;
      familyId: string;
      token: string;
      expiresAt: Date;
    }
  | { outcome: 'rotated'; user: User; familyId: string; token: string; expiresAt: Date };

const REFRESH_IDEMPOTENCY_REQUEST_ID_CONSTRAINT =
  'refresh_token_idempotency_requestId_key';
const REFRESH_IDEMPOTENCY_REQUEST_ID_PATTERN = new RegExp(
  `(?<![A-Za-z0-9_])${REFRESH_IDEMPOTENCY_REQUEST_ID_CONSTRAINT}(?![A-Za-z0-9_])`,
);

function extractConstraintIdentifiers(constraint: unknown): string[] {
  if (typeof constraint === 'string') {
    return [constraint];
  }
  if (typeof constraint === 'object' && constraint !== null) {
    const names: string[] = [];
    const indexName = (constraint as { index?: unknown }).index;
    if (typeof indexName === 'string') {
      names.push(indexName);
    }
    const fields = (constraint as { fields?: unknown }).fields;
    if (
      Array.isArray(fields) &&
      fields.length === 1 &&
      fields[0] === 'requestId'
    ) {
      names.push('requestId');
    }
    return names;
  }
  return [];
}

export function isUniqueRequestIdViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  const prismaCode =
    'code' in error && typeof error.code === 'string' ? error.code : undefined;
  const meta =
    'meta' in error && typeof error.meta === 'object' && error.meta !== null
      ? (error.meta as Record<string, unknown>)
      : undefined;

  const driverError =
    meta &&
    typeof meta.driverAdapterError === 'object' &&
    meta.driverAdapterError !== null
      ? (meta.driverAdapterError as Record<string, unknown>)
      : undefined;
  const cause =
    driverError &&
    typeof driverError.cause === 'object' &&
    driverError.cause !== null
      ? (driverError.cause as Record<string, unknown>)
      : undefined;

  const pgCode =
    cause && typeof cause.code === 'string'
      ? cause.code
      : cause && typeof cause.originalCode === 'string'
        ? cause.originalCode
        : undefined;
  const isUniqueViolation =
    prismaCode === 'P2002' ||
    pgCode === '23505' ||
    cause?.kind === 'UniqueConstraintViolation';

  if (!isUniqueViolation) {
    return false;
  }

  const tableName = cause && typeof cause.table === 'string' ? cause.table : undefined;
  const modelName =
    meta && typeof meta.modelName === 'string' ? meta.modelName : undefined;
  const isIdempotencyTarget =
    tableName === 'refresh_token_idempotency' ||
    modelName === 'RefreshTokenIdempotency';

  const constraintIds = extractConstraintIdentifiers(cause?.constraint);
  if (constraintIds.length > 0) {
    return (
      constraintIds.includes(REFRESH_IDEMPOTENCY_REQUEST_ID_CONSTRAINT) ||
      (isIdempotencyTarget && constraintIds.includes('requestId'))
    );
  }

  const metaTarget = meta?.target;
  if (metaTarget !== undefined) {
    if (!isIdempotencyTarget) {
      return false;
    }
    if (Array.isArray(metaTarget)) {
      return metaTarget.length === 1 && metaTarget[0] === 'requestId';
    }
    return metaTarget === REFRESH_IDEMPOTENCY_REQUEST_ID_CONSTRAINT;
  }

  const messages = [
    cause && typeof cause.originalMessage === 'string'
      ? cause.originalMessage
      : undefined,
    cause && typeof cause.message === 'string' ? cause.message : undefined,
    error instanceof Error ? error.message : undefined,
  ].filter((msg): msg is string => typeof msg === 'string' && msg.length > 0);

  return messages.some((msg) => REFRESH_IDEMPOTENCY_REQUEST_ID_PATTERN.test(msg));
}

export async function cleanupExpiredRefreshIdempotencyRecords(
  limit = 100,
): Promise<number> {
  const deleted = await prisma.$executeRaw(
    Prisma.sql`
      DELETE FROM "refresh_token_idempotency"
      WHERE "id" IN (
        SELECT "id"
        FROM "refresh_token_idempotency"
        WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
        LIMIT ${limit}
      )
    `,
  );
  return Number(deleted);
}

async function revokeTokenFamily(
  tx: Prisma.TransactionClient,
  familyId: string,
): Promise<void> {
  await tx.$executeRaw(
    Prisma.sql`
      UPDATE "refresh_tokens"
      SET "revokedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
      WHERE "familyId" = ${familyId}::uuid
        AND "revokedAt" IS NULL
    `,
  );
}

/**
 * Rotates a refresh token transactionally using PostgreSQL row locking and persistent
 * distributed idempotency (`refresh_token_idempotency`).
 *
 * Concurrency policy:
 * - Each logical refresh operation supplies a client `Idempotency-Key` bound to `(requestId,
 *   consumedTokenHash)`.
 * - Concurrent or retried requests sharing the same `(requestId, consumedTokenHash)` before
 *   the idempotency TTL expires verify that the account remains active, then recover the
 *   AEAD-encrypted replacement token without re-rotating if that replacement token is still active.
 * - If the account is inactive, pending, or deleted, the family is revoked and rejected (`401`/`403`).
 * - If an active account retries `(requestId, consumedTokenHash)` before idempotency expiry after its
 *   replacement token has already been rotated, revoked, expired, or removed, the retry is treated
 *   as a stale idempotency replay (`409 IDEMPOTENCY_RESULT_EXPIRED`) without revoking the token family
 *   or altering browser cookies.
 * - Retries using the same `requestId` with a different consumed token fail with `409 IDEMPOTENCY_CONFLICT`
 *   without consuming the active token.
 * - Any request presenting an already-revoked token without a matching active idempotency record
 *   (different `requestId`, omitted `Idempotency-Key`, or expired idempotency record) triggers
 *   confirmed reuse handling, revoking only the affected `familyId` (`401 REFRESH_TOKEN_REUSE`).
 */
export async function refresh(req: Request, res: Response) {
  try {
    assertRefreshOriginAllowed(req);
  } catch (error) {
    await audit('auth.refresh.csrf_rejected', null, req);
    throw error;
  }

  const rawIdempotencyKey = req.headers['idempotency-key'];
  let requestId: string | undefined;
  if (rawIdempotencyKey !== undefined) {
    const parsedKey = IdempotencyKeySchema.safeParse(rawIdempotencyKey);
    if (!parsedKey.success) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'errors.validation');
    }
    requestId = parsedKey.data;
  }

  const parsedCookie = RefreshCookieSchema.safeParse(req.cookies?.refreshToken);
  if (!parsedCookie.success) {
    throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
  }
  const hash = hashRefreshToken(parsedCookie.data);

  let result: RefreshTxResult;
  try {
    result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedRefreshTokenRow[]>(
        Prisma.sql`
          SELECT
            "id",
            "userId",
            "familyId",
            "replacedById",
            "revokedAt",
            ("expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')) AS "isExpired"
          FROM "refresh_tokens"
          WHERE "tokenHash" = ${hash}
          FOR UPDATE
        `,
      );

      const locked = rows[0];
      if (!locked) {
        return { outcome: 'not_found' };
      }

      if (requestId !== undefined) {
        const idemRows = await tx.$queryRaw<LockedIdempotencyRow[]>(
          Prisma.sql`
            SELECT
              "id",
              "userId",
              "familyId",
              "consumedTokenHash",
              "replacementTokenId",
              "encryptedReplacementToken",
              "replacementExpiresAt",
              ("expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')) AS "isExpired"
            FROM "refresh_token_idempotency"
            WHERE "requestId" = ${requestId}
            FOR UPDATE
          `,
        );

        const existingIdem = idemRows[0];
        if (existingIdem) {
          if (existingIdem.consumedTokenHash !== hash) {
            return {
              outcome: 'idempotency_conflict',
              userId: locked.userId,
              familyId: locked.familyId,
            };
          }

          if (existingIdem.isExpired) {
            await tx.refreshTokenIdempotency.delete({
              where: { id: existingIdem.id },
            });
          } else {
            const user = await tx.user.findUnique({
              where: { id: existingIdem.userId },
            });
            if (!user || user.deletedAt !== null) {
              await revokeTokenFamily(tx, locked.familyId);
              return {
                outcome: 'account_missing',
                userId: existingIdem.userId,
                familyId: locked.familyId,
              };
            }
            if (user.status === AccountStatus.PENDING_APPROVAL) {
              await revokeTokenFamily(tx, locked.familyId);
              return {
                outcome: 'account_pending',
                userId: user.id,
                familyId: locked.familyId,
              };
            }
            if (
              user.status === AccountStatus.SUSPENDED ||
              user.status === AccountStatus.DEACTIVATED
            ) {
              await revokeTokenFamily(tx, locked.familyId);
              return {
                outcome: 'account_inactive',
                userId: user.id,
                familyId: locked.familyId,
              };
            }

            const replacementRows = await tx.$queryRaw<ReplacementStatusRow[]>(
              Prisma.sql`
                SELECT
                  "revokedAt",
                  ("expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')) AS "isExpired"
                FROM "refresh_tokens"
                WHERE "id" = ${existingIdem.replacementTokenId}::uuid
                FOR UPDATE
              `,
            );
            const replacementRow = replacementRows[0];
            if (!replacementRow || replacementRow.revokedAt !== null || replacementRow.isExpired) {
              return {
                outcome: 'idempotency_stale',
                userId: locked.userId,
                familyId: locked.familyId,
              };
            }

            let recoveredToken: string;
            try {
              recoveredToken = decryptReplacementToken(
                existingIdem.encryptedReplacementToken,
                {
                  userId: existingIdem.userId,
                  familyId: existingIdem.familyId,
                  consumedTokenHash: existingIdem.consumedTokenHash,
                  requestId,
                  replacementTokenId: existingIdem.replacementTokenId,
                },
              );
            } catch (decryptError) {
              console.error('Refresh idempotency token decryption failed', {
                event: 'auth.refresh.idempotency_decrypt_failed',
                userId: existingIdem.userId,
                familyId: existingIdem.familyId,
                requestId: req.requestId,
                errorName:
                  decryptError instanceof Error ? decryptError.name : 'UnknownError',
              });
              throw new ApiError(500, 'INTERNAL_ERROR', 'errors.internal');
            }

            return {
              outcome: 'idempotent_replay',
              user,
              familyId: locked.familyId,
              token: recoveredToken,
              expiresAt: existingIdem.replacementExpiresAt,
            };
          }
        }
      }

      if (locked.revokedAt !== null) {
        await revokeTokenFamily(tx, locked.familyId);
        return {
          outcome: 'reuse',
          userId: locked.userId,
          familyId: locked.familyId,
        };
      }

      if (locked.isExpired) {
        return {
          outcome: 'expired',
          userId: locked.userId,
          familyId: locked.familyId,
        };
      }

      const user = await tx.user.findUnique({
        where: { id: locked.userId },
      });
      if (!user || user.deletedAt !== null) {
        await revokeTokenFamily(tx, locked.familyId);
        return {
          outcome: 'account_missing',
          userId: locked.userId,
          familyId: locked.familyId,
        };
      }
      if (user.status === AccountStatus.PENDING_APPROVAL) {
        await revokeTokenFamily(tx, locked.familyId);
        return {
          outcome: 'account_pending',
          userId: user.id,
          familyId: locked.familyId,
        };
      }
      if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.DEACTIVATED) {
        await revokeTokenFamily(tx, locked.familyId);
        return {
          outcome: 'account_inactive',
          userId: user.id,
          familyId: locked.familyId,
        };
      }

      const next = await createRefreshTokenSession(tx, user.id, req, locked.familyId);
      await tx.$executeRaw(
        Prisma.sql`
          UPDATE "refresh_tokens"
          SET "revokedAt" = (clock_timestamp() AT TIME ZONE 'UTC'),
              "replacedById" = ${next.id}::uuid
          WHERE "id" = ${locked.id}::uuid
        `,
      );

      if (requestId !== undefined) {
        const env = getEnv();
        const encryptedReplacementToken = encryptReplacementToken(next.token, {
          userId: user.id,
          familyId: locked.familyId,
          consumedTokenHash: hash,
          requestId,
          replacementTokenId: next.id,
        });
        await tx.$executeRaw(
          Prisma.sql`
            INSERT INTO "refresh_token_idempotency" (
              "id",
              "requestId",
              "userId",
              "familyId",
              "consumedTokenHash",
              "replacementTokenId",
              "encryptedReplacementToken",
              "replacementExpiresAt",
              "expiresAt"
            ) VALUES (
              ${randomUUID()}::uuid,
              ${requestId},
              ${user.id}::uuid,
              ${locked.familyId}::uuid,
              ${hash},
              ${next.id}::uuid,
              ${encryptedReplacementToken},
              ${next.expiresAt},
              (clock_timestamp() AT TIME ZONE 'UTC') + (${env.REFRESH_IDEMPOTENCY_TTL_SECONDS} * interval '1 second')
            )
          `,
        );
      }

      return {
        outcome: 'rotated',
        user,
        familyId: locked.familyId,
        token: next.token,
        expiresAt: next.expiresAt,
      };
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (requestId !== undefined && isUniqueRequestIdViolation(error)) {
      throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'errors.idempotencyConflict');
    }
    throw error;
  }

  switch (result.outcome) {
    case 'not_found':
      clearRefreshCookie(res);
      throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    case 'idempotency_conflict':
      await audit('auth.refresh.idempotency_conflict', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'errors.idempotencyConflict');
    case 'idempotency_stale':
      await audit('auth.refresh.idempotency_stale_replay', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(
        409,
        'IDEMPOTENCY_RESULT_EXPIRED',
        'errors.idempotencyResultExpired',
      );
    case 'reuse':
      clearRefreshCookie(res);
      await audit('auth.refresh.reuse', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(401, 'REFRESH_TOKEN_REUSE', 'errors.refreshTokenReuse');
    case 'expired':
      clearRefreshCookie(res);
      await audit('auth.refresh.expired', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    case 'account_missing':
      clearRefreshCookie(res);
      await audit('auth.refresh.account_missing', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    case 'account_pending':
      clearRefreshCookie(res);
      await audit('auth.refresh.pending', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(403, 'ACCOUNT_PENDING', 'errors.accountPending');
    case 'account_inactive':
      clearRefreshCookie(res);
      await audit('auth.refresh.inactive', result.userId, req, {
        familyId: result.familyId,
      });
      throw new ApiError(403, 'ACCOUNT_INACTIVE', 'errors.accountInactive');
    case 'idempotent_replay':
    case 'rotated': {
      setRefreshCookie(res, result.token, result.expiresAt);
      await audit(
        result.outcome === 'idempotent_replay'
          ? 'auth.refresh.idempotent_replay'
          : 'auth.refresh',
        result.user.id,
        req,
        { familyId: result.familyId },
      );
      try {
        await cleanupExpiredRefreshIdempotencyRecords(25);
      } catch (cleanupError) {
        console.error('Refresh idempotency cleanup failed', {
          event: 'auth.refresh.idempotency_cleanup_failed',
          requestId: req.requestId,
          errorName:
            cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
        });
      }
      const auth = accessToken(result.user);
      return {
        accessToken: auth.accessToken,
        expiresInSeconds: auth.expiresInSeconds,
        user: userSummary(result.user),
      };
    }
  }
}

export async function logout(req: Request, res: Response) {
  const parsedCookie = RefreshCookieSchema.safeParse(req.cookies?.refreshToken);
  if (parsedCookie.success) {
    const tokenHash = hashRefreshToken(parsedCookie.data);
    await prisma.$transaction(async (tx) => {
      const existing = await tx.refreshToken.findFirst({
        where: {
          tokenHash,
          ...(req.auth ? { userId: req.auth.userId } : {}),
        },
        select: { familyId: true },
      });
      if (existing) {
        await revokeTokenFamily(tx, existing.familyId);
      }
    });
  }
  clearRefreshCookie(res);
  if (req.auth) {
    await audit('auth.logout', req.auth.userId, req);
  }
  return { success: true };
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return userSummary(user);
}

export async function updateMe(
  userId: string,
  input: UpdateProfileRequest,
) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.preferredLocale !== undefined
        ? { preferredLocale: input.preferredLocale }
        : {}),
    },
  });
  if (input.subCity) {
    await prisma.patientProfile.upsert({
      where: { userId },
      create: { userId, subCity: input.subCity },
      update: { subCity: input.subCity },
    });
  }
  return userSummary(user);
}

export async function changePassword(
  userId: string,
  input: ChangePasswordRequest,
  req: Request,
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await argon2.verify(user.passwordHash, input.currentPassword))) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'errors.invalidCredentials');
  }
  const passwordHash = await argon2.hash(input.newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  await audit('auth.password.changed', userId, req);
  return { success: true };
}
