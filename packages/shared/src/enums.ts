import { z } from 'zod';

/**
 * Enumerations mirroring `apps/api/prisma/schema.prisma` and `docs/api/openapi.yaml`.
 */

export const ROLES = ['PATIENT', 'PHARMACIST', 'CAREGIVER', 'ADMIN', 'PROGRAMME_MANAGER'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const ACCOUNT_STATUSES = ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED'] as const;
export const AccountStatusSchema = z.enum(ACCOUNT_STATUSES);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const VERIFICATION_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;
export const VerificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const MEDICINE_FORMS = [
  'TABLET',
  'CAPSULE',
  'SYRUP',
  'INJECTION',
  'INHALER',
  'CREAM',
  'DROPS',
  'OTHER',
] as const;
export const MedicineFormSchema = z.enum(MEDICINE_FORMS);
export type MedicineForm = z.infer<typeof MedicineFormSchema>;

export const RESERVATION_STATUSES = [
  'PENDING_REVIEW',
  'ACTIVE',
  'COLLECTED',
  'EXPIRED',
  'CANCELLED',
  'REJECTED',
] as const;
export const ReservationStatusSchema = z.enum(RESERVATION_STATUSES);
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;

export const PRESCRIPTION_STATUSES = ['UNVERIFIED', 'VERIFIED', 'REJECTED', 'EXPIRED'] as const;
export const PrescriptionStatusSchema = z.enum(PRESCRIPTION_STATUSES);
export type PrescriptionStatus = z.infer<typeof PrescriptionStatusSchema>;

export const DOSE_STATUSES = ['PENDING', 'TAKEN', 'MISSED', 'SKIPPED'] as const;
export const DoseStatusSchema = z.enum(DOSE_STATUSES);
export type DoseStatus = z.infer<typeof DoseStatusSchema>;

export const DOSE_SOURCES = ['ONLINE', 'OFFLINE_SYNC'] as const;
export const DoseSourceSchema = z.enum(DOSE_SOURCES);
export type DoseSource = z.infer<typeof DoseSourceSchema>;

export const LINK_STATUSES = ['PENDING', 'APPROVED', 'REVOKED'] as const;
export const LinkStatusSchema = z.enum(LINK_STATUSES);
export type LinkStatus = z.infer<typeof LinkStatusSchema>;

export const NOTIFICATION_CHANNELS = ['IN_APP', 'TELEGRAM'] as const;
export const NotificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NOTIFICATION_STATUSES = ['PENDING', 'SENT', 'FAILED', 'READ'] as const;
export const NotificationStatusSchema = z.enum(NOTIFICATION_STATUSES);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const OUTBOX_STATUSES = ['PENDING', 'PROCESSING', 'DONE', 'FAILED'] as const;
export const OutboxStatusSchema = z.enum(OUTBOX_STATUSES);
export type OutboxStatus = z.infer<typeof OutboxStatusSchema>;

export const STOCK_MOVEMENT_TYPES = [
  'RESTOCK',
  'ADJUSTMENT',
  'RESERVE',
  'RELEASE',
  'COLLECT',
] as const;
export const StockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES);
export type StockMovementType = z.infer<typeof StockMovementTypeSchema>;

export const STOCK_LEVELS = ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as const;
export const StockLevelSchema = z.enum(STOCK_LEVELS);
export type StockLevel = z.infer<typeof StockLevelSchema>;

export const MEDICINE_SORT_OPTIONS = ['distance', 'price', 'availability'] as const;
export const MedicineSortOptionSchema = z.enum(MEDICINE_SORT_OPTIONS);
export type MedicineSortOption = z.infer<typeof MedicineSortOptionSchema>;

export const REPORT_FORMATS = ['json', 'csv', 'pdf'] as const;
export const ReportFormatSchema = z.enum(REPORT_FORMATS);
export type ReportFormat = z.infer<typeof ReportFormatSchema>;
