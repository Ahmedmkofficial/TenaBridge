# TenaBridge — System Architecture (v2)

> **Status:** Proposed architecture v2 (pending team review on `feat/architecture-v2`).  
> **Single source of truth for rules and decisions:** [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md)  
> **Canonical database schema:** [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma)

---

## 1. Architectural Summary

TenaBridge is a **modular monolith** REST API (`apps/api`), a decoupled background worker (`apps/worker`), and a single responsive Progressive Web App (`apps/web`), backed exclusively by **PostgreSQL 16** (no Redis, per Decision D-04).

Key architectural choices:

- **PostgreSQL-only coordination**: Transactional outbox (`outbox_events`) + worker polling via `SELECT ... FOR UPDATE SKIP LOCKED` + Postgres `LISTEN/NOTIFY` to push real-time notifications from the API via Socket.IO.
- **Atomic stock reservation**: Conditional `UPDATE` (`quantityTotal - quantityReserved >= quantity`) inside a single database transaction prevents double-booking under high concurrency.
- **Privacy by design**: Telegram reminders never carry medicine names or diagnoses (D-09); notification templates are rendered in the user's `preferredLocale` (`am` default, `en`, extensible via JSON) at send time (D-06).
- **Offline-capable adherence**: Patients can view loaded medications/reservations and log doses offline in IndexedDB with client-generated UUIDs, syncing idempotently via `POST /api/v1/doses/sync`.

---

## 2. System Context Diagram

```mermaid
flowchart LR
    Patient["Patient (Mobile / Desktop PWA)"]
    Pharmacist["Pharmacist (Desktop / Mobile PWA)"]
    Caregiver["Caregiver (PWA)"]
    Admin["Admin & Programme Manager (PWA)"]

    TenaBridge["TenaBridge Platform (Web PWA, API, Worker, PostgreSQL)"]
    Telegram["Telegram Bot API (Deep-link & Generic Reminders)"]
    Storage["File Storage Adapter (Local Disk in v1)"]

    Patient -->|"Search, reserve, prescriptions, doses, notifications"| TenaBridge
    Pharmacist -->|"Manage inventory, verify prescriptions, mark pickups"| TenaBridge
    Caregiver -->|"Request links, view approved adherence"| TenaBridge
    Admin -->|"Approve pharmacists, audit logs, aggregated reports"| TenaBridge

    TenaBridge -->|"Generic reminder & status messages"| Telegram
    Telegram -->|"Bot commands & link tokens (/start)"| TenaBridge
    TenaBridge -->|"Store & stream prescription files"| Storage
```

---

## 3. Container Diagram

```mermaid
flowchart TB
    subgraph Client["User Devices (Browser / Installed PWA)"]
        WebApp["apps/web — Next.js 16 + React 19 PWA (App Router, next-intl, IndexedDB, Service Worker)"]
    end

    subgraph Backend["Server Runtime (Node.js >= 24)"]
        API["apps/api — Express 5 Modular Monolith (/api/v1, Zod, Socket.IO, Argon2id, JWT)"]
        Worker["apps/worker — Background Worker (Outbox Poller, Cron Jobs, Expiry, Telegram Bot)"]
    end

    subgraph Data["Persistence & External Services"]
        PG[("PostgreSQL 16 (Prisma, pg_trgm, Outbox, LISTEN/NOTIFY)")]
        Disk["Prescription File Store (Private Local Disk)"]
        TG["Telegram Bot API"]
    end

    WebApp -->|"HTTPS REST + httpOnly Cookie + Socket.IO"| API
    API -->|"Prisma + Transactional SQL"| PG
    API -->|"LISTEN notifications channel"| PG
    API -->|"Read / Write encrypted-at-rest or private files"| Disk
    Worker -->|"Poll outbox & expired reservations (SKIP LOCKED)"| PG
    Worker -->|"NOTIFY on in-app notification creation"| PG
    Worker -->|"Send localized generic messages"| TG
    TG -->|"Long polling (dev) / Webhook (prod)"| Worker
```

---

## 4. Reserve Flow Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor P as Patient (PWA)
    participant API as apps/api (Reservations)
    participant DB as PostgreSQL
    participant W as apps/worker (Outbox Poller)
    participant TG as Telegram Bot API
    participant SIO as API Socket.IO (LISTEN/NOTIFY)

    P->>API: POST /api/v1/reservations (Bearer JWT, Idempotency-Key)
    API->>DB: BEGIN TRANSACTION
    API->>DB: Check existing (patientId, idempotencyKey)
    alt Key already exists
        DB-->>API: Existing Reservation
        API-->>P: 200 OK (same reservation)
    else New request
        API->>DB: Verify patient ACTIVE, active count < maxActivePerPatient, prescription valid if required
        API->>DB: UPDATE pharmacy_inventory SET quantityReserved = quantityReserved + q WHERE id = :id AND quantityTotal - quantityReserved >= q
        alt 0 rows updated
            API->>DB: ROLLBACK
            API-->>P: 409 Conflict (STOCK_UNAVAILABLE)
        else 1 row updated
            API->>DB: INSERT Reservation (ACTIVE or PENDING_REVIEW, price snapshot, pickup code)
            API->>DB: INSERT StockMovement (type = RESERVE)
            API->>DB: INSERT OutboxEvent (eventType = reservation.created)
            API->>DB: COMMIT
            API-->>P: 201 Created (reservation + pickup code)
        end
    end

    loop Worker poll interval
        W->>DB: SELECT ... FROM outbox_events WHERE status='PENDING' AND availableAt <= now() FOR UPDATE SKIP LOCKED
        DB-->>W: Claimed batch
        W->>DB: INSERT Notification (IN_APP, type + params, dedupeKey)
        W->>DB: SELECT pg_notify('notifications', payload)
        DB-->>SIO: LISTEN notification event
        SIO-->>P: Socket.IO emit to user room
        opt User has active TelegramLink
            W->>DB: INSERT Notification (TELEGRAM, dedupeKey)
            W->>TG: Send generic localized message (no medicine name)
        end
        W->>DB: UPDATE outbox_events SET status = 'DONE'
    end
```

---

## 5. How the Reservation Transaction Prevents Double Booking

Imagine only **1 box** of Metformin is available at a pharmacy (`quantityTotal = 5`, `quantityReserved = 4`, so `available = 1`), and **50 patients tap Reserve at the exact same millisecond**.

If the API read `quantityTotal - quantityReserved` in JavaScript first and then updated the row in a separate query, multiple requests would read `available = 1` before any of them wrote back, resulting in overselling.

TenaBridge prevents this in three coordinated steps inside a single PostgreSQL transaction:

1. **Idempotency check first**: If the patient's app retries a slow request with the same `Idempotency-Key` header (`@@unique([patientId, idempotencyKey])`), the API returns the original reservation instead of reserving stock a second time.
2. **One atomic conditional `UPDATE`**: Instead of "read then write", the API asks PostgreSQL to check and reserve in one indivisible statement:
   ```sql
   UPDATE pharmacy_inventory
   SET quantity_reserved = quantity_reserved + $quantity
   WHERE id = $inventory_id
     AND quantity_total - quantity_reserved >= $quantity;
   ```
   PostgreSQL acquires a row-level lock on that `pharmacy_inventory` row for the duration of the transaction. The 49 competing transactions wait in line behind the first one. Once the winner increments `quantity_reserved` from `4` to `5` and commits (or even while held before commit—other transactions re-evaluate the `WHERE` predicate against the updated committed row), the remaining 49 transactions see `5 - 5 >= 1` is **false** and update **0 rows**.
3. **Zero rows updated = immediate rollback**: When `0 rows` are affected, the API rolls back and returns `409 Conflict` with error code `STOCK_UNAVAILABLE`. Database `CHECK` constraints (`0 <= quantity_reserved <= quantity_total`, `quantity_total >= 0`, `price >= 0`, `quantity > 0`) act as a final safety net inside PostgreSQL itself.

**Racing pickup vs. expiry:** When a pharmacist marks a reservation `COLLECTED` at the same instant the background worker tries to mark it `EXPIRED`, both transactions lock the `Reservation` row first (`FOR UPDATE` / `FOR UPDATE SKIP LOCKED`), re-check `status = 'ACTIVE'`, and only the first one transitions the state and adjusts `quantityReserved` (`COLLECT` decrements both `quantityTotal` and `quantityReserved`; `EXPIRE` decrements only `quantityReserved`).

---

## 6. Reservation State Machine

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : "Default mode (requireApproval = false)"
    [*] --> PENDING_REVIEW : "Approval mode (requireApproval = true)"

    PENDING_REVIEW --> ACTIVE : "Pharmacist approves (stock held)"
    PENDING_REVIEW --> REJECTED : "Pharmacist rejects"

    ACTIVE --> COLLECTED : "Pharmacist verifies pickup code & prescription"
    ACTIVE --> CANCELLED : "Patient cancels (stock released)"
    ACTIVE --> EXPIRED : "Worker expiry job past expiresAt (stock released, noShowCount +1)"

    COLLECTED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
    REJECTED --> [*]
```

Terminal states (`COLLECTED`, `CANCELLED`, `EXPIRED`, `REJECTED`) never transition again.

---

## 7. Entity-Relationship Diagram (from `apps/api/prisma/schema.prisma`)

```mermaid
erDiagram
    User {
        uuid id PK
        string phone UK
        string email UK
        string passwordHash
        string firstName
        string lastName
        enum role
        enum status
        string preferredLocale
        datetime lastLoginAt
        datetime deletedAt
    }

    RefreshToken {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        string userAgent
        datetime expiresAt
        datetime revokedAt
    }

    PatientProfile {
        uuid id PK
        uuid userId FK
        string subCity
        date dateOfBirth
        int noShowCount
    }

    PharmacistProfile {
        uuid id PK
        uuid userId FK
        uuid pharmacyId FK
        boolean isOwner
    }

    Pharmacy {
        uuid id PK
        string name
        string licenseNumber UK
        string subCity
        string woreda
        string address
        float latitude
        float longitude
        string phone
        json openingHours
        enum verificationStatus
        datetime verifiedAt
    }

    Medicine {
        uuid id PK
        string genericName
        string brandName
        string strength
        enum form
        boolean requiresPrescription
        json localizedNames
        boolean isActive
    }

    PharmacyInventory {
        uuid id PK
        uuid pharmacyId FK
        uuid medicineId FK
        int quantityTotal
        int quantityReserved
        decimal price
        boolean isListed
    }

    StockMovement {
        bigint id PK
        uuid inventoryId FK
        enum type
        int totalDelta
        int reservedDelta
        uuid reservationId FK
        uuid actorUserId
        string note
    }

    Prescription {
        uuid id PK
        uuid patientId FK
        string label
        string storageKey
        string mimeType
        int sizeBytes
        string checksum
        enum status
        datetime validUntil
        uuid verifiedById FK
        datetime verifiedAt
        string rejectionReason
        datetime deletedAt
    }

    Reservation {
        uuid id PK
        string code UK
        uuid patientId FK
        uuid pharmacyId FK
        uuid inventoryId FK
        uuid prescriptionId FK
        int quantity
        decimal unitPrice
        enum status
        string idempotencyKey
        datetime expiresAt
        datetime collectedAt
        uuid collectedById FK
        datetime cancelledAt
        string cancelReason
    }

    Medication {
        uuid id PK
        uuid patientId FK
        uuid medicineId FK
        string customName
        string strengthNote
        string unit
        int currentQuantity
        int dosePerTake
        string_array scheduleTimes
        date startDate
        date endDate
        int lowSupplyThresholdDays
        boolean isActive
        string notes
    }

    DoseRecord {
        uuid id PK
        uuid patientId FK
        uuid medicationId FK
        datetime scheduledAt
        datetime takenAt
        enum status
        enum source
        datetime clientRecordedAt
        datetime syncedAt
    }

    CaregiverLink {
        uuid id PK
        uuid patientId FK
        uuid caregiverId FK
        enum status
        datetime requestedAt
        datetime approvedAt
        datetime revokedAt
    }

    TelegramLinkToken {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        datetime expiresAt
        datetime usedAt
    }

    TelegramLink {
        uuid id PK
        uuid userId FK
        string chatId UK
        boolean isActive
        datetime linkedAt
    }

    Notification {
        uuid id PK
        uuid userId FK
        enum channel
        string type
        json params
        enum status
        string dedupeKey UK
        int attempts
        string lastError
        datetime sentAt
        datetime readAt
    }

    OutboxEvent {
        bigint id PK
        string aggregateType
        string aggregateId
        string eventType
        json payload
        enum status
        int attempts
        datetime availableAt
        datetime processedAt
        string lastError
    }

    AuditLog {
        bigint id PK
        uuid actorId
        string action
        string entityType
        string entityId
        json metadata
        string ipAddress
        datetime createdAt
    }

    SystemSetting {
        string key PK
        json value
        datetime updatedAt
    }

    User ||--o{ RefreshToken : "has"
    User ||--o| PatientProfile : "has"
    User ||--o| PharmacistProfile : "has"
    User ||--o{ CaregiverLink : "caregiver"
    User ||--o| TelegramLink : "linked"
    User ||--o{ TelegramLinkToken : "requests"
    User ||--o{ Notification : "receives"

    Pharmacy ||--o{ PharmacistProfile : "employs"
    Pharmacy ||--o{ PharmacyInventory : "stocks"
    Pharmacy ||--o{ Reservation : "receives"

    Medicine ||--o{ PharmacyInventory : "listed_in"
    Medicine ||--o{ Medication : "referenced_by"

    PharmacyInventory ||--o{ Reservation : "holds"
    PharmacyInventory ||--o{ StockMovement : "logs"

    PatientProfile ||--o{ Prescription : "uploads"
    PatientProfile ||--o{ Reservation : "places"
    PatientProfile ||--o{ Medication : "tracks"
    PatientProfile ||--o{ DoseRecord : "records"
    PatientProfile ||--o{ CaregiverLink : "grants"

    PharmacistProfile ||--o{ Prescription : "verifies"
    PharmacistProfile ||--o{ Reservation : "collects"

    Prescription ||--o{ Reservation : "authorizes"
    Reservation ||--o{ StockMovement : "triggers"
    Medication ||--o{ DoseRecord : "schedules"
```

> **Note:** `AuditLog.actorId` and `StockMovement.actorUserId` store user UUIDs without strict foreign-key relations in Prisma so audit/stock trails survive account deletion or system-actor jobs. `OutboxEvent` and `SystemSetting` are standalone infrastructure/configuration tables.
