import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { getEnv } from '../config/env.js';
import { ApiError } from '../lib/http.js';
import { prisma } from '../db/client.js';

export interface AccessPayload extends jwt.JwtPayload {
  sub: string;
  role: Role;
  status: string;
}

export function authenticate(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) {
      next(new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized'));
      return;
    }

    try {
      const payload = jwt.verify(
        header.slice('Bearer '.length),
        getEnv().JWT_ACCESS_SECRET,
      ) as AccessPayload;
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
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role as Role)) {
      if (req.auth) {
        void prisma.auditLog.create({
          data: {
            actorId: req.auth.userId,
            action: 'auth.role.denied',
            metadata: { requestId: req.requestId, requiredRoles: roles },
            ipAddress: req.ip ?? null,
          },
        }).catch(() => undefined);
      }
      next(new ApiError(403, 'FORBIDDEN', 'errors.forbidden'));
      return;
    }
    next();
  };
}

export function requireApprovedAccount(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth || req.auth.status !== 'ACTIVE') {
      next(new ApiError(403, 'ACCOUNT_PENDING', 'errors.accountPending'));
      return;
    }
    next();
  };
}
