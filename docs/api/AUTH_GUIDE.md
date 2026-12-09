# Authentication guide

All authentication endpoints are mounted under `/api/v1/auth`.
The API keeps `/health` for probes and also exposes `/api/v1/health`.

## Session model

### Access tokens

- A successful registration, login, or refresh returns a short-lived JWT access token signed with `HS256` using `JWT_ACCESS_SECRET` (minimum 32 characters).
- Verification restricts `jwt.verify()` to `HS256`, `issuer`, and `audience`, and validates the `sub`, `role`, and `status` claims.
- Access-token settings are environment-configurable:
  - `JWT_ACCESS_TTL_SECONDS` (default `900`, i.e., 15 minutes)
  - `JWT_ISSUER` (default `'tenabridge-api'`)
  - `JWT_AUDIENCE` (default `'tenabridge-web'`)
- Clients send the access token in `Authorization: Bearer <token>`. The web client (`apps/web/src/lib/api-client.ts`) keeps the access token strictly in memory (never `localStorage`), deduplicates concurrent `401` refresh attempts with a single-flight lock, and sends a stable `Idempotency-Key` across refresh retries.
- Approved-account routes (`GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`, `GET /api/v1/auth/role-check/pending`, and pharmacist inventory routes) verify current `status` and `deletedAt` against PostgreSQL on every request so suspended, deactivated, pending, or soft-deleted accounts lose access immediately rather than waiting for existing access JWTs to expire.

### Refresh tokens and family tracking

- Refresh tokens are 48-byte cryptographically random hex strings (`randomBytes(48).toString('hex')`). Only the SHA-256 hash (`tokenHash`) is stored in `refresh_tokens`; plaintext refresh tokens are never persisted in `refresh_tokens`.
- The refresh token is delivered solely via the `refreshToken` cookie with `httpOnly: true`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `path: '/api/v1/auth'`, and `expires` controlled by `REFRESH_TOKEN_TTL_DAYS` (default `30` days).
- Registration (`POST /api/v1/auth/register`) and login (`POST /api/v1/auth/login`) each generate a new `familyId` UUID. Normal rotations (`POST /api/v1/auth/refresh`) preserve that `familyId`, mark the consumed row with `revokedAt` and `replacedById`, and issue a fresh replacement token inside a database transaction (`SELECT ... FOR UPDATE`).
- During `POST /api/v1/auth/refresh`, the server checks that the user still exists (`deletedAt === null`) and is `ACTIVE`; suspended, deactivated, pending, or deleted accounts are rejected (`403 ACCOUNT_INACTIVE`, `403 ACCOUNT_PENDING`, or `401 UNAUTHORIZED`), the affected token family is revoked, and the cookie is cleared.
- A naturally expired, unrevoked refresh token is rejected (`401 UNAUTHORIZED`) and its cookie is cleared without marking it as token theft or revoking other active sessions.
- Confirmed reuse of a previously revoked token (including replays with a different `Idempotency-Key`, without an `Idempotency-Key`, or after an idempotency record expires) revokes only the affected `familyId` (`401 REFRESH_TOKEN_REUSE`) and clears the cookie, leaving other sessions belonging to the user active.
- `POST /api/v1/auth/logout` requires a valid Bearer access token (`authenticate()`), revokes the presented refresh token's `familyId` scoped to `req.auth.userId`, and clears the `refreshToken` cookie.

## Distributed refresh idempotency and encryption

### Request ID and replay semantics

- `POST /api/v1/auth/refresh` accepts the `Idempotency-Key` header (`8..128` characters matching `[A-Za-z0-9_.:-]+`; malformed values fail with `400 VALIDATION_ERROR`). The web client generates a client UUID per refresh operation and reuses that same `Idempotency-Key` across transient retries of that operation.
- When `Idempotency-Key` is supplied, the server stores a persistent record in `refresh_token_idempotency` bound to `(requestId, consumedTokenHash)` inside the rotation database transaction.
- **Valid same-key retry:** If a request is retried with the same `Idempotency-Key` and matching `consumedTokenHash` while the idempotency record is unexpired, the user remains `ACTIVE`, and the replacement token is still unrevoked and unexpired, the server decrypts and returns the same replacement token (`200`, setting the `refreshToken` cookie and issuing a fresh access token) without re-rotating.
- **Stale same-key retry:** If a request matches an existing unexpired `(requestId, consumedTokenHash)` record for an `ACTIVE` user, but its linked replacement token is now revoked (e.g., already rotated forward or logged out), expired, or missing, the server returns HTTP `409 IDEMPOTENCY_RESULT_EXPIRED`, logs a non-fatal `auth.refresh.idempotency_stale_replay` audit entry, and **does not** revoke the token family or emit/clear `Set-Cookie` (preserving any newer valid cookie in the browser).
- **Mismatched token binding:** Reusing an `Idempotency-Key` with a different consumed refresh token returns HTTP `409 IDEMPOTENCY_CONFLICT` without consuming the active token.
- **Different-key or omitted-key reuse:** Presenting an already-consumed token with a different `Idempotency-Key`, without `Idempotency-Key`, or after the idempotency record expires triggers strict family-scoped reuse handling (`401 REFRESH_TOKEN_REUSE`).
- **Expiration and cleanup:** Idempotency records expire after `REFRESH_IDEMPOTENCY_TTL_SECONDS` (default `300` seconds, maximum `86400` seconds). Expired records are removed opportunistically in bounded batches (`25` rows on successful refresh/replay) and when an expired matching record is encountered.

### Replacement-token encryption and key rotation

- Because the server must recover the replacement token cookie on retries across API instances, `refresh_token_idempotency.encryptedReplacementToken` encrypts the replacement token using **AES-256-GCM** with a 12-byte random IV, a 16-byte authentication tag, and Additional Authenticated Data (AAD) bound to `(userId, familyId, consumedTokenHash, requestId, replacementTokenId)`.
- Encryption keys are derived from environment-managed secrets using **HKDF-SHA256** (`salt = "tenabridge:refresh-idempotency:v1"`, `info = keyId`):
  - `REFRESH_TOKEN_ENCRYPTION_KEY_ID` (active key ID, default `'v1'`, `[A-Za-z0-9_-]{1,32}`)
  - `REFRESH_TOKEN_ENCRYPTION_KEY` (required active secret, at least 32 characters after trimming leading and trailing whitespace, kept separate from `JWT_ACCESS_SECRET`)
  - `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS` (optional comma-separated `<keyId>:<secret>` pairs for decryption-only prior/staged keys; duplicate key IDs and entries colliding with `REFRESH_TOKEN_ENCRYPTION_KEY_ID` are rejected at configuration validation)
- **Retaining previous keys:** Any prior key ID whose unexpired idempotency ciphertexts still reside in `refresh_token_idempotency` must remain in `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS` until those records expire and are cleaned up; otherwise retries under that key ID fail closed (`500 INTERNAL_ERROR`).
- **Safe zero-downtime key rotation (two-phase rollout):**
  All API instances must use the same PostgreSQL database and follow a two-phase deployment so no running instance ever encounters an unknown `keyId` during rolling restarts:
  1. **Phase 1 — Distribute the new key for decryption:** Add `<newKeyId>:<newSecret>` to `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS` across all API instances while leaving `REFRESH_TOKEN_ENCRYPTION_KEY_ID` and `REFRESH_TOKEN_ENCRYPTION_KEY` on the old active key (`<oldKeyId>:<oldSecret>`).
  2. **Confirm rollout:** Verify every running API instance has loaded the new key in `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS`.
  3. **Phase 2 — Promote the new key to active:** Switch `REFRESH_TOKEN_ENCRYPTION_KEY_ID` and `REFRESH_TOKEN_ENCRYPTION_KEY` to `<newKeyId>` and `<newSecret>`, and replace `<newKeyId>:<newSecret>` in `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS` with `<oldKeyId>:<oldSecret>` across all API instances (an active key ID cannot simultaneously appear in `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS`).
  4. **Wait for expiration and cleanup:** Keep `<oldKeyId>:<oldSecret>` in `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS` across all instances until longer than `REFRESH_IDEMPOTENCY_TTL_SECONDS` has elapsed and all idempotency ciphertexts encrypted under `<oldKeyId>` have expired and been cleaned up.
  5. **Retire the old key:** Remove `<oldKeyId>:<oldSecret>` from `REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS` across all instances only after expiration and cleanup complete.

## CSRF, CORS, audit resilience, and deployment caveats

- **CORS allowlist:** `CORS_ORIGIN` accepts one or more comma-separated `http(s)` origins (default `http://localhost:3000`). The Express `cors` callback validates request origins against the parsed allowlist and enables `credentials: true`.
- **Refresh CSRF protection:** `POST /api/v1/auth/refresh` validates `Origin` (and `Referer` / `Sec-Fetch-Site` when `Origin` is absent) against `CORS_ORIGIN`, rejecting mismatched origins with `403 FORBIDDEN` without modifying tokens or cookies. Non-browser clients that omit browser origin headers are permitted.
- **Non-fatal audit logging:** Secondary `AuditLog` writes after authentication mutations (`register`, `login`, `refresh`, `logout`, `change-password`) catch failures and emit structured `console.error` diagnostics so audit database failures never break committed authentication responses.
- **Multi-instance rate limiting caveat:** `/api/v1/auth/register` and `/api/v1/auth/login` currently use `express-rate-limit`'s default in-memory store (`10` requests per minute per IP; `skipSuccessfulRequests: true` on `/login`). An in-memory store does not synchronize counters across multiple API instances; a shared external store (such as Redis) is required for consistent multi-instance production rate limiting.
- **Proxy trust caveat:** Express `trust proxy` is not configured by the API application by default. Production deployments behind reverse proxies or load balancers must align `trust proxy` configuration with the actual deployment topology so `req.ip` and IP-based rate limiting reflect real client addresses rather than proxy hops.

## Profile, password, and roles

- `GET /api/v1/auth/me` and `PATCH /api/v1/auth/me` read and update the active user's supported profile fields (`firstName`, `lastName`, `preferredLocale`, `subCity`).
- `POST /api/v1/auth/change-password` verifies the current Argon2id password, updates `passwordHash`, and revokes all active refresh tokens for that user inside a transaction.
- Role denials (`requireRole`) write `AuditLog` entries (non-fatal with structured error logging if the audit write fails) and return `403 FORBIDDEN`.

## Local demo accounts

See `docs/planning/SPRINT1_PLAN.md` for development-only passwords.
