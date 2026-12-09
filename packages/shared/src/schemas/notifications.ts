import { z } from 'zod';
import { NotificationChannelSchema, NotificationStatusSchema } from '../enums.js';
import { UuidSchema } from './common.js';

export const TelegramLinkTokenResponseSchema = z.object({
  deepLinkUrl: z.url(),
  expiresAt: z.iso.datetime(),
});
export type TelegramLinkTokenResponse = z.infer<typeof TelegramLinkTokenResponseSchema>;

export const NotificationItemSchema = z.object({
  id: UuidSchema,
  channel: NotificationChannelSchema,
  type: z.string(),
  params: z.record(z.string(), z.unknown()).nullable(),
  status: NotificationStatusSchema,
  createdAt: z.iso.datetime(),
  sentAt: z.iso.datetime().nullable(),
  readAt: z.iso.datetime().nullable(),
});
export type NotificationItem = z.infer<typeof NotificationItemSchema>;
