import { z } from 'zod';

/** Common reusable field validators shared across domain schemas. */

export const UuidSchema = z.uuid();

export const PhoneE164Schema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, 'Phone must be in E.164 format (e.g. +251911223344)');

export const DecimalMoneySchema = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'Money must be a non-negative decimal with up to 2 decimal places');

export const TimeHHmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:mm in 24-hour format');

export const SuccessFlagDataSchema = z.object({
  success: z.boolean(),
});
export type SuccessFlagData = z.infer<typeof SuccessFlagDataSchema>;
