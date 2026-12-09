import { Router } from 'express';
import type { Router as ExpressRouter } from 'express';
import type { Request, Response } from 'express';
import { Role } from '@prisma/client';
import {
  ChangePasswordRequestSchema,
  LoginRequestSchema,
  RegisterPatientRequestSchema,
  UpdateProfileRequestSchema,
} from '@tenabridge/shared';
import { asyncHandler, validateBody } from '../../lib/http.js';
import { authenticate, requireApprovedAccount, requireRole } from '../../middleware/auth.js';
import { loginRateLimit, registerRateLimit } from '../../middleware/rate-limit.js';
import {
  changePassword,
  getMe,
  login,
  logout,
  refresh,
  registerPatient,
  updateMe,
} from './auth.service.js';

export const authRouter: ExpressRouter = Router();

authRouter.post(
  '/register',
  registerRateLimit,
  validateBody(RegisterPatientRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await registerPatient(req.body, req, res);
    res.status(201).json({ data });
  }),
);

authRouter.post(
  '/login',
  loginRateLimit,
  validateBody(LoginRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await login(req.body, req, res);
    res.status(200).json({ data });
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await refresh(req, res);
    res.status(200).json({ data });
  }),
);

authRouter.post(
  '/logout',
  authenticate(),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await logout(req, res);
    res.status(200).json({ data });
  }),
);

authRouter.get(
  '/me',
  authenticate(),
  requireApprovedAccount(),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await getMe(req.auth!.userId);
    res.status(200).json({ data });
  }),
);

authRouter.patch(
  '/me',
  authenticate(),
  requireApprovedAccount(),
  validateBody(UpdateProfileRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await updateMe(req.auth!.userId, req.body);
    res.status(200).json({ data });
  }),
);

authRouter.post(
  '/change-password',
  authenticate(),
  requireApprovedAccount(),
  validateBody(ChangePasswordRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await changePassword(req.auth!.userId, req.body, req);
    res.status(200).json({ data });
  }),
);

authRouter.get(
  '/role-check/pending',
  authenticate(),
  requireRole(Role.PHARMACIST),
  requireApprovedAccount(),
  (_req: Request, res: Response) => {
    res.status(200).json({ data: { allowed: true } });
  },
);
