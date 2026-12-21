import { Router, type Router as ExpressRouter } from 'express';
import { AccountStatus, Role, VerificationStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { ApiError, asyncHandler, validateBody } from '../../lib/http.js';
import { authenticate, requireApprovedAccount, requireRole } from '../../middleware/auth.js';

const text = z.string().trim().min(1).max(160);

const createSchema = z
  .object({
    firstName: text,
    lastName: text,
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
    email: z.email().optional(),
    password: z.string().min(8).max(128),
    pharmacyId: z.uuid().optional(),
    pharmacy: z
      .object({
        name: text,
        licenseNumber: text,
        subCity: text,
        address: text,
        phone: text,
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      })
      .optional(),
  })
  .refine((v) => Boolean(v.pharmacyId) !== Boolean(v.pharmacy));

export const adminRouter: ExpressRouter = Router();
adminRouter.use(authenticate(), requireRole(Role.ADMIN), requireApprovedAccount());

adminRouter.get(
  '/pharmacies',
  asyncHandler(async (_req, res) => {
    const data = await prisma.pharmacy.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        licenseNumber: true,
        subCity: true,
        address: true,
        pharmacists: {
          select: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                email: true,
                status: true,
              },
            },
          },
        },
      },
    });
    res.json({ data });
  }),
);

adminRouter.post(
  '/pharmacists',
  validateBody(createSchema),
  asyncHandler(async (req, res) => {
    const { pharmacy, pharmacyId, password, email, ...person } = req.body as z.infer<
      typeof createSchema
    >;
    const passwordHash = await argon2.hash(password);
    try {
      const user = await prisma.$transaction(async (tx) => {
        const id =
          pharmacyId ??
          (
            await tx.pharmacy.create({
              data: {
                ...pharmacy!,
                verificationStatus: VerificationStatus.VERIFIED,
                verifiedAt: new Date(),
              },
            })
          ).id;
        const created = await tx.user.create({
          data: {
            ...person,
            email: email ?? null,
            passwordHash,
            role: Role.PHARMACIST,
            status: AccountStatus.ACTIVE,
            pharmacistProfile: { create: { pharmacyId: id } },
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.auth!.userId,
            action: 'admin.pharmacist.created',
            entityId: created.id,
          },
        });
        return created;
      });
      res.status(201).json({ data: { id: user.id } });
    } catch (error) {
      // Duplicate phone, email or license number
      if ((error as { code?: string }).code === 'P2002') {
        throw new ApiError(409, 'CONFLICT', 'errors.conflict');
      }
      throw error;
    }
  }),
);

adminRouter.patch(
  '/pharmacists/:id',
  validateBody(z.object({ status: z.enum(['ACTIVE', 'DEACTIVATED']) })),
  asyncHandler(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const { status } = req.body as { status: AccountStatus };
    const found = id.success
      ? await prisma.user.updateMany({
          where: { id: id.data, role: Role.PHARMACIST },
          data: { status },
        })
      : { count: 0 };
    if (!found.count) throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
    await prisma.auditLog.create({
      data: {
        actorId: req.auth!.userId,
        action: `admin.pharmacist.${status.toLowerCase()}`,
        entityId: id.data!,
      },
    });
    res.json({ data: { id: id.data, status } });
  }),
);
