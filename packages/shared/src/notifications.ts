/**
 * Notification type constants stored in `Notification.type` and rendered
 * in the user's preferred locale at send/display time (Decision D-06, D-09).
 */
export const NOTIFICATION_TYPES = {
  RESERVATION_CREATED: 'reservation.created',
  RESERVATION_COLLECTED: 'reservation.collected',
  RESERVATION_CANCELLED: 'reservation.cancelled',
  RESERVATION_EXPIRED: 'reservation.expired',
  RESERVATION_REJECTED: 'reservation.rejected',
  DOSE_DUE: 'dose.due',
  SUPPLY_LOW: 'supply.low',
  CAREGIVER_LINK_REQUESTED: 'caregiver.link_requested',
  CAREGIVER_LINK_APPROVED: 'caregiver.link_approved',
  PHARMACIST_APPROVED: 'pharmacist.approved',
  PHARMACIST_REJECTED: 'pharmacist.rejected',
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

/**
 * Transactional outbox event types emitted inside domain transactions (`outbox_events.eventType`).
 */
export const OUTBOX_EVENT_TYPES = {
  RESERVATION_CREATED: 'reservation.created',
  RESERVATION_COLLECTED: 'reservation.collected',
  RESERVATION_CANCELLED: 'reservation.cancelled',
  RESERVATION_EXPIRED: 'reservation.expired',
  RESERVATION_REJECTED: 'reservation.rejected',
  CAREGIVER_LINK_REQUESTED: 'caregiver.link_requested',
  CAREGIVER_LINK_APPROVED: 'caregiver.link_approved',
  PHARMACIST_APPROVED: 'pharmacist.approved',
  PHARMACIST_REJECTED: 'pharmacist.rejected',
} as const;

export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[keyof typeof OUTBOX_EVENT_TYPES];
