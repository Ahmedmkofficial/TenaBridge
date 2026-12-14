
import { Router } from 'express';
import type { Request, Response, Router as ExpressRouter } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';

import {
  authenticate,
  requireApprovedAccount,
  requireRole,
} from '../../middleware/auth.js';

import {
  ApiError,
  asyncHandler,
  validateBody,
} from '../../lib/http.js';

import {
  cancelReservation,
  createReservation,
  getPatientReservations,
} from './reservation.service.js';

export const reservationRouter: ExpressRouter = Router();

const CreateReservationSchema = z.object({
  inventoryId: z.uuid(),
  quantity: z.number().int().positive(),
  prescriptionId: z.uuid().optional(),
  idempotencyKey: z.string().trim().min(16).max(128),
});

reservationRouter.post(
  '/patient/reservations',
  authenticate(),
  requireRole(Role.PATIENT),
  requireApprovedAccount(),
  validateBody(CreateReservationSchema),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) {
      throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    }

    const data = await createReservation(req.auth.userId, req.body);

    res.status(201).json({ data });
  }),
);

reservationRouter.post(
  '/patient/reservations/:reservationId/cancel',
  authenticate(),
  requireRole(Role.PATIENT),
  requireApprovedAccount(),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) {
      throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    }

    const reservationId = z.uuid().parse(req.params.reservationId);

    const data = await cancelReservation(
      req.auth.userId,
      reservationId,
    );

    res.status(200).json({ data });
  }),
);

reservationRouter.get(
  '/patient/reservations',
  authenticate(),
  requireRole(Role.PATIENT),
  requireApprovedAccount(),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) {
      throw new ApiError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    }

    const data = await getPatientReservations(req.auth.userId);

    res.status(200).json({ data });
  }),
);