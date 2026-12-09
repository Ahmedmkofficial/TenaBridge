import { z } from 'zod';
import { ReservationStatusSchema } from '../enums.js';
import { DecimalMoneySchema, UuidSchema } from './common.js';
import { MedicineSummarySchema } from './medicines.js';

export const PharmacyInventoryItemSchema = z.object({
  id: UuidSchema,
  pharmacyId: UuidSchema,
  medicineId: UuidSchema,
  quantityTotal: z.number().int().min(0),
  quantityReserved: z.number().int().min(0),
  price: DecimalMoneySchema,
  isListed: z.boolean(),
  updatedAt: z.iso.datetime(),
  medicine: MedicineSummarySchema.optional(),
});
export type PharmacyInventoryItem = z.infer<typeof PharmacyInventoryItemSchema>;

export const UpsertInventoryRequestSchema = z.object({
  medicineId: UuidSchema,
  quantityTotal: z.number().int().min(0),
  price: DecimalMoneySchema,
  isListed: z.boolean(),
  movementType: z.enum(['RESTOCK', 'ADJUSTMENT']).optional(),
  note: z.string().trim().max(300).optional(),
});
export type UpsertInventoryRequest = z.infer<typeof UpsertInventoryRequestSchema>;

export const PharmacyReservationItemSchema = z.object({
  id: UuidSchema,
  code: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: DecimalMoneySchema,
  status: ReservationStatusSchema,
  expiresAt: z.iso.datetime(),
  prescriptionId: UuidSchema.nullable(),
  patientFirstName: z.string(),
  patientMaskedPhone: z.string(),
  medicine: MedicineSummarySchema.optional(),
});
export type PharmacyReservationItem = z.infer<typeof PharmacyReservationItemSchema>;

export const CollectReservationRequestSchema = z.object({
  code: z.string().trim().min(4).max(20),
  prescriptionVerified: z.boolean().optional(),
  rejectionReason: z.string().trim().max(300).optional(),
});
export type CollectReservationRequest = z.infer<typeof CollectReservationRequestSchema>;
