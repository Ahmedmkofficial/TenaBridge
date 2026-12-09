import { z } from 'zod';
import { ReservationStatusSchema } from '../enums.js';
import { PharmacySummarySchema } from './auth.js';
import { DecimalMoneySchema, UuidSchema } from './common.js';
import { MedicineSummarySchema } from './medicines.js';

export const CreateReservationRequestSchema = z.object({
  inventoryId: UuidSchema,
  quantity: z.number().int().min(1).max(20),
  prescriptionId: UuidSchema.nullable().optional(),
});
export type CreateReservationRequest = z.infer<typeof CreateReservationRequestSchema>;

export const CancelReservationRequestSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
export type CancelReservationRequest = z.infer<typeof CancelReservationRequestSchema>;

export const ReservationDetailSchema = z.object({
  id: UuidSchema,
  code: z.string(),
  inventoryId: UuidSchema,
  pharmacyId: UuidSchema,
  prescriptionId: UuidSchema.nullable(),
  quantity: z.number().int().positive(),
  unitPrice: DecimalMoneySchema,
  status: ReservationStatusSchema,
  expiresAt: z.iso.datetime(),
  collectedAt: z.iso.datetime().nullable().optional(),
  cancelledAt: z.iso.datetime().nullable().optional(),
  cancelReason: z.string().nullable().optional(),
  createdAt: z.iso.datetime(),
  pharmacy: PharmacySummarySchema.optional(),
  medicine: MedicineSummarySchema.optional(),
});
export type ReservationDetail = z.infer<typeof ReservationDetailSchema>;
