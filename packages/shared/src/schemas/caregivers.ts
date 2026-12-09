import { z } from 'zod';
import { LinkStatusSchema } from '../enums.js';
import { PhoneE164Schema, UuidSchema } from './common.js';
import { DoseRecordItemSchema } from './medications.js';

export const CaregiverLinkItemSchema = z.object({
  id: UuidSchema,
  patientId: UuidSchema,
  caregiverId: UuidSchema,
  status: LinkStatusSchema,
  requestedAt: z.iso.datetime(),
  approvedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
});
export type CaregiverLinkItem = z.infer<typeof CaregiverLinkItemSchema>;

export const CreateCaregiverLinkRequestSchema = z
  .object({
    patientPhone: PhoneE164Schema.optional(),
    patientEmail: z.email().optional(),
  })
  .refine((data) => Boolean(data.patientPhone || data.patientEmail), {
    message: 'Either patientPhone or patientEmail is required',
  });
export type CreateCaregiverLinkRequest = z.infer<typeof CreateCaregiverLinkRequestSchema>;

export const PatientAdherenceSummarySchema = z.object({
  patientId: UuidSchema,
  firstName: z.string(),
  adherencePercent30d: z.number().min(0).max(100),
  recentDoses: z.array(DoseRecordItemSchema),
});
export type PatientAdherenceSummary = z.infer<typeof PatientAdherenceSummarySchema>;
