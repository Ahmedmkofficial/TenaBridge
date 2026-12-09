import { z } from 'zod';

/**
 * Standard API response envelopes (`docs/PROJECT_STATE.md` section 7).
 */

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const ApiErrorDetailSchema = z.object({
  code: z.string().min(1),
  messageKey: z.string().min(1),
  details: z.record(z.string(), z.unknown()).optional(),
  requestId: z.string().min(1),
});
export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export const ApiErrorEnvelopeSchema = z.object({
  error: ApiErrorDetailSchema,
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export interface ApiSuccessEnvelope<T> {
  data: T;
}

export interface ApiPaginatedEnvelope<T> {
  data: T[];
  meta: PaginationMeta;
}

export type ApiResponseEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

/** Creates a Zod schema wrapping `dataSchema` in `{ data: ... }`. */
export function apiSuccessSchema<T extends z.ZodType>(dataSchema: T): z.ZodObject<{ data: T }> {
  return z.object({ data: dataSchema });
}

/** Creates a Zod schema wrapping `itemSchema[]` in `{ data: [...], meta }`. */
export function apiPaginatedSchema<T extends z.ZodType>(
  itemSchema: T,
): z.ZodObject<{ data: z.ZodArray<T>; meta: typeof PaginationMetaSchema }> {
  return z.object({
    data: z.array(itemSchema),
    meta: PaginationMetaSchema,
  });
}
