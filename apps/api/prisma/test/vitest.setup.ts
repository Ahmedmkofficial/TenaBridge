import 'dotenv/config';

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://tenabridge:tenabridge_dev_password@localhost:55432/tenabridge_test';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ??
  'tenabridge-test-access-secret-at-least-32-characters';
process.env.JWT_ACCESS_TTL_SECONDS = '900';
process.env.REFRESH_TOKEN_TTL_DAYS = '30';
process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID =
  process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID ?? 'v1';
process.env.REFRESH_TOKEN_ENCRYPTION_KEY =
  process.env.REFRESH_TOKEN_ENCRYPTION_KEY ??
  'tenabridge-test-refresh-encryption-key-at-least-32-chars';
process.env.REFRESH_IDEMPOTENCY_TTL_SECONDS =
  process.env.REFRESH_IDEMPOTENCY_TTL_SECONDS ?? '300';
process.env.CORS_ORIGIN = 'http://localhost:3000';
