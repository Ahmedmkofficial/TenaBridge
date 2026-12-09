import { z } from 'zod';
import { PharmacySummarySchema, UserSummarySchema } from './auth.js';
import { UuidSchema } from './common.js';

export const UpdateUserStatusRequestSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']),
  reason: z.string().trim().max(300).optional(),
});
export type UpdateUserStatusRequest = z.infer<typeof UpdateUserStatusRequestSchema>;

export const PendingPharmacistItemSchema = z.object({
  user: UserSummarySchema,
  pharmacy: PharmacySummarySchema,
});
export type PendingPharmacistItem = z.infer<typeof PendingPharmacistItemSchema>;

export const ApprovePharmacistRequestSchema = z.object({
  approved: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});
export type ApprovePharmacistRequest = z.infer<typeof ApprovePharmacistRequestSchema>;

export const AuditLogItemSchema = z.object({
  id: z.string(),
  actorId: UuidSchema.nullable(),
  action: z.string(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditLogItem = z.infer<typeof AuditLogItemSchema>;

export const AdherenceReportSchema = z.object({
  totalDoses: z.number().int().min(0),
  takenDoses: z.number().int().min(0),
  missedDoses: z.number().int().min(0),
  skippedDoses: z.number().int().min(0),
  adherenceRate: z.number().min(0).max(100),
});
export type AdherenceReport = z.infer<typeof AdherenceReportSchema>;

export const ReservationsReportSchema = z.object({
  totalReservations: z.number().int().min(0),
  byStatus: z.record(z.string(), z.number().int().min(0)),
  noShowRate: z.number().min(0).max(100),
});
export type ReservationsReport = z.infer<typeof ReservationsReportSchema>;
