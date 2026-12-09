import { z } from 'zod';

export const E164_PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
export const DECIMAL_MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export const loginFormSchema = z.object({
  identifier: z.string().trim().min(1, 'identifierRequired'),
  password: z.string().min(1, 'passwordMin'),
});

export const registerFormSchema = z
  .object({
    contactMethod: z.enum(['email', 'phone']),
    email: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    firstName: z.string().trim().min(1, 'firstNameRequired').max(80),
    lastName: z.string().trim().min(1, 'lastNameRequired').max(80),
    subCity: z.string().trim().max(80).optional(),
    password: z.string().min(8, 'passwordMin').max(128),
  })
  .superRefine((val, ctx) => {
    if (val.contactMethod === 'email') {
      if (!val.email || !z.email().safeParse(val.email).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['email'],
          message: 'emailInvalid',
        });
      }
    } else if (!val.phone || !E164_PHONE_REGEX.test(val.phone)) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'phoneInvalid',
      });
    }
  });

export function validatePriceInput(raw: string): 'priceInvalid' | 'priceNonNegative' | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'priceInvalid';
  const num = Number(trimmed);
  if (Number.isFinite(num) && num < 0) return 'priceNonNegative';
  if (!DECIMAL_MONEY_REGEX.test(trimmed)) return 'priceInvalid';
  return null;
}

export function validateTotalStockInput(
  raw: string,
  quantityReserved: number,
): { errorKey: 'stockNegative' | 'stockInteger' | 'stockBelowReserved' | null; value?: number } {
  const trimmed = raw.trim();
  if (!trimmed || !/^-?\d+$/.test(trimmed)) {
    return { errorKey: 'stockInteger' };
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed)) {
    return { errorKey: 'stockInteger' };
  }
  if (parsed < 0) {
    return { errorKey: 'stockNegative' };
  }
  if (parsed < quantityReserved) {
    return { errorKey: 'stockBelowReserved' };
  }
  return { errorKey: null, value: parsed };
}

export function validateRestockInput(
  rawQty: string,
  reason: string,
): {
  qtyError?: 'restockPositive' | 'stockInteger';
  reasonError?: 'reasonRequired';
  quantity?: number;
} {
  const trimmed = rawQty.trim();
  const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
  const qtyError = !Number.isInteger(parsed)
    ? 'stockInteger'
    : parsed < 1
      ? 'restockPositive'
      : undefined;
  const reasonError = reason.trim().length < 1 ? 'reasonRequired' : undefined;

  if (qtyError || reasonError) {
    return {
      ...(qtyError ? { qtyError } : {}),
      ...(reasonError ? { reasonError } : {}),
    };
  }
  return { quantity: parsed };
}
