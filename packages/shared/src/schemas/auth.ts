import { z } from 'zod';
import { AccountStatusSchema, RoleSchema, VerificationStatusSchema } from '../enums.js';
import { SupportedLocaleSchema } from '../locales.js';
import { PhoneE164Schema, UuidSchema } from './common.js';

export const UserSummarySchema = z.object({
  id: UuidSchema,
  phone: z.string().nullable(),
  email: z.email().nullable(),
  firstName: z.string(),
  lastName: z.string(),
  role: RoleSchema,
  status: AccountStatusSchema,
  preferredLocale: SupportedLocaleSchema,
  createdAt: z.iso.datetime(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

export const PharmacySummarySchema = z.object({
  id: UuidSchema,
  name: z.string(),
  licenseNumber: z.string().optional(),
  subCity: z.string(),
  woreda: z.string().nullable().optional(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  phone: z.string(),
  verificationStatus: VerificationStatusSchema,
});
export type PharmacySummary = z.infer<typeof PharmacySummarySchema>;

export const RegisterPatientRequestSchema = z
  .object({
    phone: PhoneE164Schema.optional(),
    email: z.email().optional(),
    password: z.string().min(8).max(128),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    subCity: z.string().trim().min(1).max(80).optional(),
    preferredLocale: SupportedLocaleSchema.optional(),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: 'Either phone or email is required',
  });
export type RegisterPatientRequest = z.infer<typeof RegisterPatientRequestSchema>;

export const RegisterPharmacistRequestSchema = z
  .object({
    phone: PhoneE164Schema.optional(),
    email: z.email().optional(),
    password: z.string().min(8).max(128),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    preferredLocale: SupportedLocaleSchema.optional(),
    pharmacy: z.object({
      name: z.string().trim().min(2).max(160),
      licenseNumber: z.string().trim().min(2).max(80),
      subCity: z.string().trim().min(1).max(80),
      woreda: z.string().trim().min(1).max(80).optional(),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      phone: PhoneE164Schema,
    }),
  })
  .refine((data) => Boolean(data.phone || data.email), {
    message: 'Either phone or email is required',
  });
export type RegisterPharmacistRequest = z.infer<typeof RegisterPharmacistRequestSchema>;

export const LoginRequestSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthResponseDataSchema = z.object({
  accessToken: z.string().min(1),
  expiresInSeconds: z.number().int().positive(),
  user: UserSummarySchema,
});
export type AuthResponseData = z.infer<typeof AuthResponseDataSchema>;

export const UpdateProfileRequestSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  preferredLocale: SupportedLocaleSchema.optional(),
  subCity: z.string().trim().min(1).max(80).optional(),
});
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;
