import { z } from 'zod';
import { MedicineFormSchema, MedicineSortOptionSchema, StockLevelSchema } from '../enums.js';
import { PaginationQuerySchema } from '../envelope.js';
import { PharmacySummarySchema } from './auth.js';
import { DecimalMoneySchema, UuidSchema } from './common.js';

export const MedicineSummarySchema = z.object({
  id: UuidSchema,
  genericName: z.string(),
  brandName: z.string().nullable(),
  strength: z.string(),
  form: MedicineFormSchema,
  requiresPrescription: z.boolean(),
  localizedNames: z.record(z.string(), z.string()).nullable().optional(),
});
export type MedicineSummary = z.infer<typeof MedicineSummarySchema>;

export const MedicineSearchQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(120),
  subCity: z.string().trim().min(1).max(80).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  sort: MedicineSortOptionSchema.default('availability'),
});
export type MedicineSearchQuery = z.infer<typeof MedicineSearchQuerySchema>;

export const OfferSummarySchema = z.object({
  inventoryId: UuidSchema,
  medicine: MedicineSummarySchema,
  pharmacy: PharmacySummarySchema,
  price: DecimalMoneySchema,
  quantityAvailable: z.number().int().min(0),
  stockLevel: StockLevelSchema,
  distanceKm: z.number().nonnegative().nullable().optional(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;

export const OfferDetailSchema = OfferSummarySchema.extend({
  holdHours: z.number().int().min(1),
});
export type OfferDetail = z.infer<typeof OfferDetailSchema>;
