# Authentication guide

All authentication endpoints are mounted under `/api/v1/auth`.
The API keeps `/health` for probes and also exposes `/api/v1/health`.

## Session model

- A successful login or registration returns a 15-minute JWT access token.
- Send the access token as `Authorization: Bearer <token>`.
- A refresh token is returned only in the `refreshToken` httpOnly cookie.
- The refresh token is random, stored by SHA-256 hash, and expires after 30 days.
- `POST /api/v1/auth/refresh` revokes the presented token and issues a replacement.
- Reusing a revoked refresh token revokes every active refresh token for that user.
- `POST /api/v1/auth/logout` requires an access token and revokes the presented refresh token.

## Profile and password

- `GET /api/v1/auth/me` returns the current user.
- `PATCH /api/v1/auth/me` updates the supported profile fields.
- `POST /api/v1/auth/change-password` verifies the current password, updates the Argon2id hash,
  and revokes active refresh tokens.

## Roles

Protected endpoints use the access-token role and account status.
Pending, suspended, or deactivated pharmacists cannot use active pharmacist functions.
Role denials use the standard error envelope and are recorded in `AuditLog`.

## Local demo accounts

See `docs/planning/SPRINT1_PLAN.md` for development-only passwords.
