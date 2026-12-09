# ADR-0006: Authentication with Short-Lived JWT and Rotating Refresh Tokens

- **Status:** Proposed (Architecture v2, [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md) D-05)
- **Date:** 2026-12-09

## Context

Earlier TenaBridge design drafts conflicted on authentication: one section proposed stateless JWTs while another proposed server-side sessions. Pure long-lived JWTs cannot be revoked promptly on logout, account suspension, or token theft; pure server sessions complicate stateless API verification and mobile/offline API client headers.

## Decision

Combine **short-lived JWT access tokens** with **database-backed rotating refresh tokens**:

1. **Password hashing:** Hash all passwords with **Argon2id**. Support login by phone (E.164, primary in Ethiopia) or email with non-revealing error responses.
2. **Access token:** Signed JWT with a **15-minute** TTL (`expiresInSeconds = 900`), sent in `Authorization: Bearer <token>`, carrying user ID and role for fast request authentication (while still honoring account status/ownership checks).
3. **Rotating refresh token:** Stored in an `httpOnly`, `SameSite`, `Secure` (in production) cookie (`refreshToken`). Only a cryptographic hash (`tokenHash`) is persisted in the `refresh_tokens` table.
4. **Rotation & reuse detection:** Each `POST /api/v1/auth/refresh` revokes the presented refresh token and issues a new one. Presenting an already-revoked refresh token is treated as token theft and revokes the user's active refresh token chain.

## Consequences

- **Positive:** Immediate revocation on logout, password change, suspension, or refresh-token replay; minimal XSS exposure for long-lived credentials via `httpOnly` cookie; resolves the sessions-vs-JWT ambiguity cleanly.
- **Negative / Trade-offs:** Refresh endpoint requires database lookup and cookie configuration across environments (`CORS` with credentials and `SameSite` settings).

## Alternatives Considered

- **Long-lived stateless JWTs only:** Rejected because compromised tokens and suspended accounts cannot be invalidated before expiry.
- **Opaque session cookies only:** Rejected because `Authorization: Bearer` tokens cleanly support API clients, Socket.IO handshakes, and OpenAPI testing.
