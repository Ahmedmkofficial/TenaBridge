import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AccountStatus, Role } from '@prisma/client';
import { getEnv } from '../config/env.js';
import { ApiError } from '../lib/http.js';
import { prisma } from '../db/client.js';

export interface AccessPayload extends jwt.JwtPayload {
  sub: string;
  role: Role;
  status: string;
}

const VALID_ROLES = new Set<string>(Object.values(Role));
const VALID_STATUSES = new Set<string>(Object.values(AccountStatus));

export function authenticate(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) {
      next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
      return;
    }

    try {
      const env = getEnv();
      const verified = jwt.verify(token, env.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      });
      if (
        typeof verified !== 'object' ||
        verified === null ||
        typeof verified.sub !== 'string' ||
        verified.sub.length === 0 ||
        typeof verified.role !== 'string' ||
        !VALID_ROLES.has(verified.role) ||
        typeof verified.status !== 'string' ||
        !VALID_STATUSES.has(verified.status)
      ) {
        next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
        return;
      }

      const payload = verified as AccessPayload;
      req.auth = {
        userId: payload.sub,
        role: payload.role,
        status: payload.status,
      };
      next();
    } catch {
      next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
    }
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role as Role)) {
      if (req.auth) {
        try {
          await prisma.auditLog.create({
            data: {
              actorId: req.auth.userId,
              action: 'auth.role.denied',
              metadata: { requestId: req.requestId, requiredRoles: roles },
              ipAddress: req.ip ?? null,
            },
          });
        } catch (error) {
          console.error('Role-denial audit log write failed', {
            event: 'auth.role_denied.audit_failed',
            actorId: req.auth.userId,
            requestId: req.requestId,
            errorName: error instanceof Error ? error.name : 'UnknownError',
          });
        }
      }
      next(new ApiError(403, 'FORBIDDEN', 'errors.forbidden'));
      return;
    }
    next();
  };
}

export function requireApprovedAccount(): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
      return;
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: req.auth.userId },
        select: { status: true, deletedAt: true },
      });

      if (!user || user.deletedAt !== null) {
        next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
        return;
      }

      req.auth.status = user.status;

      if (user.status === AccountStatus.PENDING_APPROVAL) {
        next(new ApiError(403, 'ACCOUNT_PENDING', 'errors.accountPending'));
        return;
      }
      if (
        user.status === AccountStatus.SUSPENDED ||
        user.status === AccountStatus.DEACTIVATED
      ) {
        next(new ApiError(403, 'ACCOUNT_INACTIVE', 'errors.accountInactive'));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
