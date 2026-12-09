import { z } from 'zod';
import { PrescriptionStatusSchema } from '../enums.js';
import { UuidSchema } from './common.js';

export const PRESCRIPTION_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf',
] as const;

export const PRESCRIPTION_MAX_BYTES = 5 * 1024 * 1024;

export const CreatePrescriptionMetaSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  validUntil: z.iso.datetime().optional(),
});
export type CreatePrescriptionMeta = z.infer<typeof CreatePrescriptionMetaSchema>;

export const PrescriptionSummarySchema = z.object({
  id: UuidSchema,
  label: z.string().nullable(),
  mimeType: z.enum(PRESCRIPTION_ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().positive(),
  status: PrescriptionStatusSchema,
  validUntil: z.iso.datetime().nullable(),
  rejectionReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type PrescriptionSummary = z.infer<typeof PrescriptionSummarySchema>;
