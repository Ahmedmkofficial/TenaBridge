import { Router } from 'express';
import type { Request, Response, Router as ExpressRouter } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { MedicineSearchQuerySchema, UpsertInventoryRequestSchema } from '@tenabridge/shared';
import { authenticate, requireApprovedAccount, requireRole } from '../../middleware/auth.js';
import { ApiError, asyncHandler, validateBody } from '../../lib/http.js';
import {
  adjustInventory,
  getOffer,
  listInventory,
  restockInventory,
  searchOffers,
  upsertInventory,
} from './inventory.service.js';

export const inventoryRouter: ExpressRouter = Router();

function parseUuidParam(raw: unknown): string {
  const parsed = z.uuid().safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'errors.validation');
  }
  return parsed.data;
}

inventoryRouter.get(
  '/medicines/search',
  asyncHandler(async (req: Request, res: Response) => {
    const result = MedicineSearchQuerySchema.safeParse({
      ...req.query,
      sort: req.query.sort ?? 'distance',
    });
    if (!result.success) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'errors.validation', {
        issues: result.error.issues,
      });
    }
    const data = await searchOffers({
      q: result.data.q,
      ...(result.data.subCity !== undefined ? { subCity: result.data.subCity } : {}),
      ...(result.data.lat !== undefined ? { lat: result.data.lat } : {}),
      ...(result.data.lng !== undefined ? { lng: result.data.lng } : {}),
      sort: result.data.sort,
      page: result.data.page,
      limit: result.data.limit,
    });
    res.status(200).json(data);
  }),
);

inventoryRouter.get(
  '/offers/:inventoryId',
  asyncHandler(async (req: Request, res: Response) => {
    const id = parseUuidParam(req.params.inventoryId);
    res.status(200).json({ data: await getOffer(id) });
  }),
);

inventoryRouter.get(
  '/pharmacy/inventory',
  authenticate(),
  requireRole(Role.PHARMACIST),
  requireApprovedAccount(),
  asyncHandler(async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'errors.validation');
    }
    const data = await listInventory(req.auth!.userId, q, page, limit);
    res.status(200).json(data);
  }),
);

inventoryRouter.put(
  '/pharmacy/inventory',
  authenticate(),
  requireRole(Role.PHARMACIST),
  requireApprovedAccount(),
  validateBody(UpsertInventoryRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await upsertInventory(req.auth!.userId, req.body);
    res.status(200).json({ data });
  }),
);

inventoryRouter.put(
  '/pharmacy/inventory/:medicineId',
  authenticate(),
  requireRole(Role.PHARMACIST),
  requireApprovedAccount(),
  validateBody(
    z.object({
      quantityTotal: z.number().int().min(0),
      price: z.string().regex(/^\d+(\.\d{1,2})?$/),
      isListed: z.boolean(),
      movementType: z.enum(['RESTOCK', 'ADJUSTMENT']).optional(),
      note: z.string().trim().max(300).optional(),
    }),
  ),
  asyncHandler(async (req: Request, res: Response) => {
    const medicineId = parseUuidParam(req.params.medicineId);
    const data = await upsertInventory(req.auth!.userId, {
      medicineId,
      ...req.body,
    });
    res.status(200).json({ data });
  }),
);

const restockSchema = z.object({
  quantity: z.number().int().positive(),
  reason: z.string().trim().min(1).max(300),
});

const adjustSchema = z.object({
  quantityTotal: z.number().int().min(0),
  reason: z.string().trim().min(1).max(300),
});

inventoryRouter.post(
  '/pharmacy/inventory/:medicineId/restock',
  authenticate(),
  requireRole(Role.PHARMACIST),
  requireApprovedAccount(),
  validateBody(restockSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const medicineId = parseUuidParam(req.params.medicineId);
    const data = await restockInventory(req.auth!.userId, medicineId, req.body);
    res.status(200).json({ data });
  }),
);

inventoryRouter.post(
  '/pharmacy/inventory/:medicineId/adjust',
  authenticate(),
  requireRole(Role.PHARMACIST),
  requireApprovedAccount(),
  validateBody(adjustSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const medicineId = parseUuidParam(req.params.medicineId);
    const data = await adjustInventory(req.auth!.userId, medicineId, req.body);
    res.status(200).json({ data });
  }),
);
