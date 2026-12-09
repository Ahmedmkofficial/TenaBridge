import 'dotenv/config';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import {
  AccountStatus,
  Role,
  type Prisma,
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
import { getEnv } from '../../config/env.js';
import { ApiError } from '../../lib/http.js';

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function accessToken(user: User): { accessToken: string; expiresInSeconds: number } {
  const env = getEnv();
  return {
    accessToken: jwt.sign(
      { sub: user.id, role: user.role, status: user.status },
      env.JWT_ACCESS_SECRET,
      { expiresIn: env.JWT_ACCESS_TTL_SECONDS },
    ),
    expiresInSeconds: env.JWT_ACCESS_TTL_SECONDS,
  };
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
  await prisma.auditLog.create({
    data: {
      actorId,
      action,
      metadata: { ...metadata, requestId: req.requestId },
      ipAddress: req.ip ?? null,
    },
  });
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

async function issueRefreshToken(userId: string, res: Response) {
  const env = getEnv();
  const token = randomBytes(48).toString('hex');
  const expiresAt = new Date(
    Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
  await prisma.refreshToken.create({
    data: {
      id: randomUUID(),
      userId,
      tokenHash: hashRefreshToken(token),
      expiresAt,
    },
  });
  setRefreshCookie(res, token, expiresAt);
  return token;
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
    const user = await prisma.user.create({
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
    await issueRefreshToken(user.id, res);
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

  if (!user || !valid) {
    await audit('auth.login.failure', null, req);
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'errors.invalidCredentials');
  }
  if (
    user.status === AccountStatus.PENDING_APPROVAL
  ) {
    await audit('auth.login.pending', user.id, req);
    throw new ApiError(403, 'ACCOUNT_PENDING', 'errors.accountPending');
  }
  if (user.status === AccountStatus.SUSPENDED || user.status === AccountStatus.DEACTIVATED) {
    await audit('auth.login.inactive', user.id, req);
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'errors.accountInactive');
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  await issueRefreshToken(user.id, res);
  await audit('auth.login.success', user.id, req);
  const auth = accessToken(user);
  return { accessToken: auth.accessToken, expiresInSeconds: auth.expiresInSeconds, user: userSummary(user) };
}

export async function refresh(req: Request, res: Response) {
  const supplied = req.cookies?.refreshToken as string | undefined;
  if (!supplied) {
    throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
  }
  const hash = hashRefreshToken(supplied);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash: hash },
  });
  if (!existing) {
    throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
  }

  if (existing.revokedAt !== null || existing.expiresAt <= new Date()) {
    await prisma.refreshToken.updateMany({
      where: { userId: existing.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    clearRefreshCookie(res);
    await audit('auth.refresh.reuse', existing.userId, req);
    throw new ApiError(401, 'REFRESH_TOKEN_REUSE', 'errors.refreshTokenReuse');
  }

  const rotated = await prisma.$transaction(async (tx) => {
    const update = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (update.count !== 1) {
      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return null;
    }
    const token = randomBytes(48).toString('hex');
    const env = getEnv();
    const expiresAt = new Date(
      Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    await tx.refreshToken.create({
      data: {
        id: randomUUID(),
        userId: existing.userId,
        tokenHash: hashRefreshToken(token),
        expiresAt,
      },
    });
    return { token, expiresAt };
  });

  if (!rotated) {
    clearRefreshCookie(res);
    throw new ApiError(401, 'REFRESH_TOKEN_REUSE', 'errors.refreshTokenReuse');
  }

  setRefreshCookie(res, rotated.token, rotated.expiresAt);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: existing.userId },
  });
  await audit('auth.refresh', user.id, req);
  const auth = accessToken(user);
  return { accessToken: auth.accessToken, expiresInSeconds: auth.expiresInSeconds, user: userSummary(user) };
}

export async function logout(req: Request, res: Response) {
  const supplied = req.cookies?.refreshToken as string | undefined;
  if (supplied) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashRefreshToken(supplied), revokedAt: null },
      data: { revokedAt: new Date() },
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
