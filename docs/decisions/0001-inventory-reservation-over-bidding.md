# ADR-0001: Inventory Search and Atomic Reservation Instead of Reverse-Bidding

- **Status:** Proposed (Architecture v2, [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md) D-01, D-03, D-08)
- **Date:** 2026-12-09

## Context

Earlier TenaBridge specifications used a reverse-bidding model where patients broadcast a request and waited for pharmacies to submit bids. From the 5-Whys analysis, the core problem for chronic-care patients in Addis Ababa is lack of real-time visibility into which nearby pharmacy holds their medicine in stock and at what price—not price negotiation. Reverse-bidding forces patients to wait for manual pharmacist replies and complicates concurrency and UX.

## Decision

Replace reverse-bidding with **direct inventory search and atomic stock reservation**:

1. Pharmacies maintain simple stock counts (`quantityTotal`, `quantityReserved`) and prices (`Decimal(10, 2)` ETB) in `PharmacyInventory`.
2. Patients search verified pharmacies and sort strictly by `distance`, `price`, or `availability` (no paid placement or size bias, D-08).
3. Reserving stock executes inside a single PostgreSQL transaction using an idempotency key and an atomic conditional update:
   `UPDATE pharmacy_inventory SET quantity_reserved = quantity_reserved + :q WHERE id = :id AND quantity_total - quantity_reserved >= :q`.
4. Holds default to `24` hours (`reservation.holdHours`) with a default maximum of `2` active reservations per patient (`reservation.maxActivePerPatient`), stored in `SystemSetting`.

## Consequences

- **Positive:** Instant search and reservation without waiting for manual bids; deterministic concurrency safety via database row locks and `CHECK` constraints (`0 <= quantityReserved <= quantityTotal`); simpler UI for patients and pharmacists; feasible within one semester.
- **Negative / Trade-offs:** Pharmacies must keep `quantityTotal` reasonably up to date; no-shows temporarily lock stock until expiry, mitigated by the 24-hour hold limit, max-active cap, and per-patient `noShowCount` tracking.

## Alternatives Considered

- **Reverse-bidding workflow:** Rejected because asynchronous bid collection delays urgent chronic-care pickups and fails to fix inventory visibility.
- **Unreserved stock display ("call ahead"):** Rejected because stock could sell out while a patient travels across Addis Ababa.
