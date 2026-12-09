# ADR-0005: Prescription Vault with Verification at Pickup

- **Status:** Proposed (Architecture v2, [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md) D-02, D-09)
- **Date:** 2026-12-09

## Context

Many chronic-care medicines require a valid prescription (`Medicine.requiresPrescription = true`). Requiring a pharmacist or admin to manually pre-approve every prescription upload before a patient can reserve stock would re-introduce delays and friction during urgent searches. Conversely, allowing unrestricted pickup of prescription-only medicines without pharmacist verification is unsafe.

## Decision

Adopt an **instant reserve + Prescription Vault + verification-at-pickup** model:

1. **Prescription Vault:** Patients upload prescription images or PDFs (`image/jpeg`, `image/png`, `application/pdf`, max 5 MB, magic-byte validated) once into private storage (local disk `StorageProvider` adapter outside public web paths in v1).
2. **Instant reservation:** When reserving a medicine with `requiresPrescription = true`, the patient selects an eligible (`UNVERIFIED` or `VERIFIED`, not `REJECTED`/`EXPIRED`) prescription from their vault and stock is held immediately (`ACTIVE`).
3. **Pickup verification & privacy:** The pharmacist at the holding pharmacy views the prescription via `GET /api/v1/prescriptions/:id/file` (authorized strictly for the owning patient or a pharmacist whose pharmacy holds a linked reservation) and verifies it when marking pickup (`POST /api/v1/pharmacy/reservations/:id/collect`).
4. **Upgradeable approval mode:** `ReservationStatus.PENDING_REVIEW` and `SystemSetting` (`reservation.requireApproval`) exist in the schema so pre-approval before holding stock can be toggled on later without a schema migration.

## Consequences

- **Positive:** Patients get immediate confirmation when reserving; health documents stay private (never exposed via public URLs, scoped strictly per reservation); workflow supports future pre-approval policy changes via configuration.
- **Negative / Trade-offs:** An invalid prescription only blocks pickup at the counter rather than at reservation time (until `requireApproval` is enabled), which is mitigated by the 24-hour hold limit and pharmacist rejection recording.

## Alternatives Considered

- **Mandatory pre-approval before holding stock:** Deferred behind `reservation.requireApproval` (`false` by default) because it slows down every patient search.
- **Public signed cloud URLs for prescription images:** Rejected in v1 to preserve strict server-side access checks and avoid external storage dependencies.
