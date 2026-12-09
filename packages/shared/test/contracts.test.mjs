import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ApiErrorEnvelopeSchema,
  CreateMedicationRequestSchema,
  CreateReservationRequestSchema,
  DEFAULT_LOCALE,
  ERROR_CODES,
  ERROR_MESSAGE_KEYS,
  MedicineSearchQuerySchema,
  NOTIFICATION_TYPES,
  ROLES,
  RegisterPatientRequestSchema,
  SUPPORTED_LOCALES,
  SyncDosesRequestSchema,
  apiPaginatedSchema,
  apiSuccessSchema,
  UserSummarySchema,
} from '../dist/index.js';

test('supported locales default to Amharic and include English', () => {
  assert.equal(DEFAULT_LOCALE, 'am');
  assert.deepEqual([...SUPPORTED_LOCALES], ['am', 'en']);
});

test('every error code has a matching i18n message key', () => {
  for (const code of Object.values(ERROR_CODES)) {
    assert.ok(ERROR_MESSAGE_KEYS[code]?.startsWith('errors.'), `Missing key for ${code}`);
  }
});

test('enums and notification constants expose expected canonical values', () => {
  assert.ok(ROLES.includes('PATIENT'));
  assert.ok(ROLES.includes('PROGRAMME_MANAGER'));
  assert.equal(NOTIFICATION_TYPES.RESERVATION_CREATED, 'reservation.created');
  assert.equal(NOTIFICATION_TYPES.DOSE_DUE, 'dose.due');
});

test('patient registration schema requires phone or email', () => {
  const missingContact = RegisterPatientRequestSchema.safeParse({
    firstName: 'Abebe',
    lastName: 'Kebede',
    password: 'Password123!',
  });
  assert.equal(missingContact.success, false);

  const validPhone = RegisterPatientRequestSchema.safeParse({
    phone: '+251911223344',
    firstName: 'Abebe',
    lastName: 'Kebede',
    password: 'Password123!',
  });
  assert.equal(validPhone.success, true);
});

test('medicine search restricts sort options to fair ranking values', () => {
  const valid = MedicineSearchQuerySchema.parse({ q: 'Metformin', sort: 'price' });
  assert.equal(valid.sort, 'price');
  assert.equal(valid.page, 1);
  assert.equal(valid.limit, 20);

  const invalidSort = MedicineSearchQuerySchema.safeParse({ q: 'Metformin', sort: 'sponsored' });
  assert.equal(invalidSort.success, false);
});

test('reservation and medication schemas enforce domain constraints', () => {
  const validRes = CreateReservationRequestSchema.safeParse({
    inventoryId: '11111111-1111-4111-8111-111111111111',
    quantity: 2,
  });
  assert.equal(validRes.success, true);

  const zeroQty = CreateReservationRequestSchema.safeParse({
    inventoryId: '11111111-1111-4111-8111-111111111111',
    quantity: 0,
  });
  assert.equal(zeroQty.success, false);

  const customMed = CreateMedicationRequestSchema.safeParse({
    customName: 'Metformin',
    currentQuantity: 30,
    dosePerTake: 1,
    scheduleTimes: ['08:00', '20:00'],
    startDate: '2026-12-09',
  });
  assert.equal(customMed.success, true);

  const syncBatch = SyncDosesRequestSchema.safeParse({
    records: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        medicationId: '33333333-3333-4333-8333-333333333333',
        scheduledAt: '2026-12-09T08:00:00Z',
        status: 'TAKEN',
        source: 'OFFLINE_SYNC',
        clientRecordedAt: '2026-12-09T08:05:00Z',
      },
    ],
  });
  assert.equal(syncBatch.success, true);
});

test('API success, paginated, and error envelopes validate', () => {
  const userSample = {
    id: '11111111-1111-4111-8111-111111111111',
    phone: '+251911223344',
    email: null,
    firstName: 'Hanna',
    lastName: 'Tesfaye',
    role: 'PATIENT',
    status: 'ACTIVE',
    preferredLocale: 'am',
    createdAt: '2026-12-09T06:00:00Z',
  };

  assert.equal(apiSuccessSchema(UserSummarySchema).safeParse({ data: userSample }).success, true);
  assert.equal(
    apiPaginatedSchema(UserSummarySchema).safeParse({
      data: [userSample],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }).success,
    true,
  );
  assert.equal(
    ApiErrorEnvelopeSchema.safeParse({
      error: {
        code: ERROR_CODES.STOCK_UNAVAILABLE,
        messageKey: ERROR_MESSAGE_KEYS.STOCK_UNAVAILABLE,
        requestId: 'req-123',
      },
    }).success,
    true,
  );
});
