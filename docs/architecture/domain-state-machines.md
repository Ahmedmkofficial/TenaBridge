# TenaBridge Domain State Machines

- **Status:** Proposed baseline for domain-owner review
- **Version:** 0.1.0
- **Related:** [SDD](./SDD.md), [OpenAPI](../api/openapi.yaml), [Coordination issue #8](https://github.com/Ahmedmkofficial/TenaBridge/issues/8)

> This document defines proposed system workflow states and invariants. Domain owners must review the transitions they own before implementation. It does not define clinical prescribing rules or replace pharmacy/legal review.

## 1. Design principles

1. Every state transition is performed by an authorized backend command.
2. The backend is authoritative; frontend state and Socket.IO events are projections.
3. A transition must validate the current state, actor permission, deadline, and related resource constraints.
4. State-changing commands must be idempotent.
5. Multi-record transitions must be transactional.
6. Time comparisons use server/database time, never a client-provided clock.
7. Invalid transitions return HTTP 409; authorization failures return HTTP 403 (or 404 where resource concealment is appropriate).
8. State history/audit events must be retained for important operational transitions.

## 2. Refill request lifecycle

### 2.1 States

| State | Meaning |
|---|---|
| `OPEN` | Request is published and may receive pharmacy bids |
| `BIDS_AVAILABLE` | One or more active bids are available to the patient |
| `RESERVED` | Patient accepted one bid and stock has been reserved |
| `FULFILLED` | Reservation was dispensed after required pickup verification |
| `CANCELLED` | Request was cancelled before fulfilment |
| `EXPIRED` | Request deadline passed without a successful reservation |

### 2.2 Transition table

| Current state | Command / event | Authorized actor | Next state | Conditions |
|---|---|---|---|---|
| — | Submit request | Patient or authorized caregiver | OPEN | Required prescription/medication and quantity data pass validation |
| OPEN | First eligible bid submitted | Pharmacist | BIDS_AVAILABLE | Request is visible to pharmacy and still open |
| BIDS_AVAILABLE | Additional bid submitted | Pharmacist | BIDS_AVAILABLE | Request deadline has not passed |
| OPEN | Request deadline reached | Worker or API command | EXPIRED | No valid reservation exists |
| BIDS_AVAILABLE | Request deadline reached | Worker or API command | EXPIRED | No valid reservation exists; active bids are expired |
| OPEN / BIDS_AVAILABLE | Patient cancels | Patient or authorized caregiver | CANCELLED | No reservation has been accepted |
| BIDS_AVAILABLE | Accept bid | Patient or authorized caregiver | RESERVED | Bid is active, request is valid, stock is atomically allocated |
| RESERVED | Pickup verified and dispensed | Authorized pharmacist | FULFILLED | Reservation is active and physical prescription verification passes |
| RESERVED | Cancel reservation | Authorized actor under cancellation policy | CANCELLED | Reservation is active; stock release succeeds atomically |
| RESERVED | Reservation deadline reached | Worker or API command | EXPIRED | Reservation remains active; stock release succeeds atomically |

A request with an active reservation cannot be cancelled using the pre-reservation cancellation command. It must use the reservation cancellation policy.

### 2.3 Invariants

- A request can have at most one successful reservation in this initial workflow.
- A request in `RESERVED`, `FULFILLED`, `CANCELLED`, or `EXPIRED` cannot accept another bid.
- Accepting a bid changes the request to `RESERVED` in the same transaction that creates the reservation and allocates stock.
- A request is not marked `FULFILLED` merely because the patient accepted a bid.
- The API rejects acceptance after the bid deadline even if the expiry worker has not run.
- Request visibility is limited by patient privacy, sub-city targeting, pharmacy eligibility, and authorization rules.
- A caregiver may submit or cancel a request only if the relationship grants that action.

## 3. Bid lifecycle

### 3.1 States

| State | Meaning |
|---|---|
| `ACTIVE` | Bid is valid and may be accepted |
| `ACCEPTED` | Patient accepted this bid and its stock was reserved |
| `REJECTED` | Patient explicitly declined the bid or it became ineligible after another bid was accepted |
| `WITHDRAWN` | Pharmacy withdrew the bid before acceptance |
| `EXPIRED` | Bid validity deadline passed |

### 3.2 Transition table

| Current state | Command / event | Actor | Next state | Conditions |
|---|---|---|---|---|
| — | Submit bid | Pharmacist | ACTIVE | Request is open for bids; pharmacy is eligible; stock commitment is valid |
| ACTIVE | Accept bid | Patient / authorized caregiver | ACCEPTED | Bid and request valid; stock allocation succeeds |
| ACTIVE | Decline bid | Patient / authorized caregiver | REJECTED | Bid belongs to a request visible to the actor |
| ACTIVE | Withdraw bid | Submitting pharmacist | WITHDRAWN | Bid has not been accepted |
| ACTIVE | Deadline reached | Worker or API command | EXPIRED | Bid is still active |
| ACTIVE | Another bid accepted | System transaction | REJECTED | Same request is now reserved; reason recorded as superseded |

### 3.3 Bid invariants

- A bid must state the pharmacy, requested medication/stock item, quantity, unit price, currency, validity deadline, and any hold terms required by the approved contract.
- A bid cannot outlive the request deadline.
- A bid's committed stock quantity cannot exceed the pharmacy's available quantity at reservation time.
- Bid acceptance and stock allocation are one atomic operation.
- A pharmacy cannot alter the commercial terms of an accepted bid through an update; any changes require a new bid or an explicitly approved amendment workflow.
- Once accepted, a bid cannot be withdrawn.
- When one bid is accepted, other active bids for the same request are closed as superseded.

## 4. Reservation lifecycle

### 4.1 States

| State | Meaning |
|---|---|
| `ACTIVE` | Stock is held for the patient until the expiry deadline |
| `DISPENSED` | Pharmacy completed pickup verification and dispensed the medication |
| `CANCELLED` | Reservation was cancelled under the approved policy |
| `EXPIRED` | Hold deadline passed without dispensing |

### 4.2 Transition table

| Current state | Command / event | Actor | Next state | Conditions |
|---|---|---|---|---|
| — | Accept bid | Patient / authorized caregiver | ACTIVE | Bid acceptance transaction succeeds |
| ACTIVE | Confirm pickup/dispense | Authorized pharmacist | DISPENSED | Physical prescription and pickup checks pass |
| ACTIVE | Cancel | Authorized actor under policy | CANCELLED | Cancellation allowed; stock release is atomic |
| ACTIVE | Expiry reached | Worker or API command | EXPIRED | Deadline reached; stock release is atomic |

### 4.3 Reservation invariants

- The reservation deadline is computed by the server from the approved hold policy; the client cannot choose it.
- The proposed hold window is 6–12 hours, but the final default and maximum must be confirmed with the project stakeholders and pharmacy workflow.
- Stock is held immediately when the reservation is created.
- A reservation can release its stock allocation only once.
- Expiry and cancellation must be idempotent.
- Dispensing consumes the reserved stock; it must not release it back to available stock.
- The reservation must preserve a snapshot of accepted bid terms (quantity, unit price, currency, pharmacy, and relevant product identifier).
- A reservation must not be marked dispensed without the required physical prescription/pickup verification.
- A worker may process expiry late; API commands must still enforce the deadline.

## 5. Inventory accounting for pharmacy stock

Use separate quantities for physical stock and held stock:

`availableQuantity = onHandQuantity - reservedQuantity`

The reservation transaction increases `reservedQuantity` only if sufficient available quantity remains.

### 5.1 Stock transitions

| Event | onHandQuantity | reservedQuantity | Available quantity |
|---|---:|---:|---:|
| Receive stock | Increases | No change | Increases |
| Create reservation | No change | Increases | Decreases |
| Cancel reservation | No change | Decreases | Increases |
| Expire reservation | No change | Decreases | Increases |
| Dispense reservation | Decreases | Decreases | No change |

The dispense transition decreases both on-hand and reserved quantities because the held physical stock leaves the pharmacy. The available quantity does not increase.

### 5.2 Concurrency requirement

Stock allocation must use a conditional database update or row lock inside a transaction. The update must succeed only when the available quantity is at least the requested quantity. If the update affects zero rows, reject the reservation with a conflict response.

Do not rely solely on reading stock into application memory and then writing a new value. That permits concurrent requests to oversell.

### 5.3 Units

Quantities must use an explicit unit and approved conversion rules. Do not assume all medicines are counted as tablets. Packaging, bottles, inhalers, and other units require a reviewed medication/stock model. Do not convert units without an explicit canonical conversion definition.

## 6. Cancellation and expiry policy

Before implementation, the team must agree:
- Who may cancel at each stage.
- Whether a pharmacy can cancel an active bid and under what conditions.
- Whether a patient can cancel after reservation.
- Whether a pharmacist can cancel a reservation after stock is held.
- What happens if the physical prescription fails verification.
- Whether failed verification is a distinct reservation outcome or a cancellation reason.
- Whether repeated expiry/cancellation attempts return the existing final state or a conflict.

Regardless of the policy, stock release and the final state transition must be atomic and idempotent.

## 7. Adherence event distinction

Medication adherence is a separate domain workflow and must not be inferred from pharmacy reservation states.

- A scheduled dose is an expected event, not proof of consumption.
- A missed or unconfirmed dose must not be recorded as taken.
- A patient-confirmed dose is an explicit event with a server timestamp and source.
- Prescription instructions determine expected schedule; the application must not invent dose/frequency rules.
- Any patient inventory deduction must follow a separately reviewed medication-unit and inventory-ledger policy.
- Clinical reporting must distinguish scheduled, confirmed taken, missed, skipped, and unknown states according to approved definitions.

The precise adherence state machine and clinical interpretation require review by the project client/clinical stakeholders before implementation.

## 8. Error and retry behavior

| Situation | Expected API behavior |
|---|---|
| Bid or reservation deadline passed | HTTP 409 with a stable error code |
| Request already reserved or closed | HTTP 409 |
| Insufficient available stock | HTTP 409 |
| Actor not authorized | HTTP 403, or 404 where resource concealment is appropriate |
| Same idempotency key and same request | Return the original outcome |
| Same idempotency key with different request body | HTTP 409 |
| Transaction fails | Roll back all state changes and stock updates |
| Worker processes an already-final reservation | No additional stock mutation; record/return idempotent outcome |

## 9. Review owners

| Domain | Required reviewer |
|---|---|
| Authentication and actor permissions | Abiy |
| Refill request, bids, reservation, stock invariants | Ahmed |
| Schema constraints, indexes, transaction support | Gabriella |
| Patient journey and offline command behavior | Ethan |
| Pharmacist bid, pickup, and caregiver journeys | Hale |
| Operational reporting and adherence interpretation | Abnet |
| Outbox events, notification triggers, Telegram behavior | Hilina |

## 10. Approval checklist

- [ ] Abiy confirms role and caregiver authorization requirements.
- [ ] Ahmed confirms request, bid, reservation, and stock transition rules.
- [ ] Gabriella confirms the database can enforce the required invariants safely.
- [ ] Ethan confirms patient-facing statuses and offline retry behavior.
- [ ] Hale confirms pharmacist/caregiver actions and pickup workflow.
- [ ] Abnet confirms reporting states and metric definitions.
- [ ] Hilina confirms event triggers and notification requirements.
- [ ] Clinical/client stakeholders review adherence definitions and prescription/pickup requirements where applicable.

Do not treat this proposal as final until affected owners have reviewed it.