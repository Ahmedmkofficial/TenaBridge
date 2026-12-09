import { z } from 'zod';
import { DoseSourceSchema, DoseStatusSchema } from '../enums.js';
import { TimeHHmmSchema, UuidSchema } from './common.js';

export const MedicationItemSchema = z.object({
  id: UuidSchema,
  medicineId: UuidSchema.nullable(),
  customName: z.string().nullable(),
  strengthNote: z.string().nullable(),
  unit: z.string(),
  currentQuantity: z.number().int().min(0),
  dosePerTake: z.number().int().min(1),
  scheduleTimes: z.array(TimeHHmmSchema),
  startDate: z.iso.date(),
  endDate: z.iso.date().nullable(),
  lowSupplyThresholdDays: z.number().int().min(1),
  isActive: z.boolean(),
  notes: z.string().nullable(),
});
export type MedicationItem = z.infer<typeof MedicationItemSchema>;

export const CreateMedicationRequestSchema = z
  .object({
    medicineId: UuidSchema.nullable().optional(),
    customName: z.string().trim().min(1).max(160).nullable().optional(),
    strengthNote: z.string().trim().max(80).nullable().optional(),
    unit: z.string().trim().min(1).max(40).default('tablet'),
    currentQuantity: z.number().int().min(0),
    dosePerTake: z.number().int().min(1),
    scheduleTimes: z.array(TimeHHmmSchema).min(1),
    startDate: z.iso.date(),
    endDate: z.iso.date().nullable().optional(),
    lowSupplyThresholdDays: z.number().int().min(1).default(7),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Boolean(data.medicineId || data.customName), {
    message: 'Either medicineId or customName is required',
  });
export type CreateMedicationRequest = z.infer<typeof CreateMedicationRequestSchema>;

export const UpdateMedicationRequestSchema = z.object({
  customName: z.string().trim().min(1).max(160).nullable().optional(),
  strengthNote: z.string().trim().max(80).nullable().optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  currentQuantity: z.number().int().min(0).optional(),
  dosePerTake: z.number().int().min(1).optional(),
  scheduleTimes: z.array(TimeHHmmSchema).min(1).optional(),
  endDate: z.iso.date().nullable().optional(),
  lowSupplyThresholdDays: z.number().int().min(1).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type UpdateMedicationRequest = z.infer<typeof UpdateMedicationRequestSchema>;

export const DoseRecordItemSchema = z.object({
  id: UuidSchema,
  medicationId: UuidSchema,
  scheduledAt: z.iso.datetime(),
  takenAt: z.iso.datetime().nullable(),
  status: DoseStatusSchema,
  source: DoseSourceSchema,
  clientRecordedAt: z.iso.datetime().nullable(),
  syncedAt: z.iso.datetime().nullable(),
});
export type DoseRecordItem = z.infer<typeof DoseRecordItemSchema>;

export const SyncDoseRecordInputSchema = z.object({
  id: UuidSchema,
  medicationId: UuidSchema,
  scheduledAt: z.iso.datetime(),
  takenAt: z.iso.datetime().nullable().optional(),
  status: DoseStatusSchema,
  source: DoseSourceSchema,
  clientRecordedAt: z.iso.datetime(),
});
export type SyncDoseRecordInput = z.infer<typeof SyncDoseRecordInputSchema>;

export const SyncDosesRequestSchema = z.object({
  records: z.array(SyncDoseRecordInputSchema).min(1).max(200),
});
export type SyncDosesRequest = z.infer<typeof SyncDosesRequestSchema>;

export const SyncDosesResponseDataSchema = z.object({
  syncedCount: z.number().int().min(0),
  records: z.array(DoseRecordItemSchema),
});
export type SyncDosesResponseData = z.infer<typeof SyncDosesResponseDataSchema>;
