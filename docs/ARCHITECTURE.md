# Architecture, Database Relationships, and Security Strategy

## 1. Monorepo Architecture

```
.
├── shared/   # Shared constants (roles, meal types, scan results, audit actions) & validators
├── server/   # Express.js REST API (MVC: routes -> middleware -> controllers -> services -> models)
├── client/   # React 18 + Vite + Material UI SPA (Admin Console, Staff Scanner, Public Pass)
└── docs/     # Architecture, API reference, and deployment guides
```

### Design Principles
- **Separation of Concerns**: Controllers remain thin HTTP adapters; all business logic, validation rules, atomic database updates, and exports reside in `server/src/services/`.
- **Stateless Horizontal Scalability**: QR codes are generated on demand in memory (`qrcode` PNG / DataURL) with zero local filesystem storage. Notifications use a MongoDB-backed persistent job queue with atomic job claiming (`findOneAndUpdate`) and exponential backoff retries.
- **Zero Trust Frontend**: Every scan validation, meal eligibility check, capacity check, and authorization boundary is enforced on the backend.

## 2. Database Collections & Relationships (MongoDB + Mongoose)

```
User (1) ──────< Event (N)          [createdBy]
User (M) ──────< Event (N)          [assignedEvents for staff]
Event (1) ─────< Attendee (N)       [unique {eventId, email}, {eventId, phone}, {eventId, attendeeCode}]
Attendee (1) ──< QRCodeToken (N)    [versioned; only 1 active at a time; unique tokenHash & passTokenHash]
Attendee (1) ──< FoodRedemption (N) [unique {eventId, attendeeId, mealType}]
Event (1) ─────< ScanLog (N)        [all SUCCESS, DUPLICATE, and rejected scan attempts]
Attendee (1) ──< Notification (N)   [Email & SMS queue jobs + delivery tracking]
User (1) ──────< AuditLog (N)       [immutable administrative & security actions]
```

### Critical Indexes
- `Attendees`: `{ eventId: 1, email: 1 }` (unique), `{ eventId: 1, phone: 1 }` (unique), `{ eventId: 1, attendeeCode: 1 }` (unique).
- `QRCodeTokens`: `{ tokenHash: 1 }` (unique), `{ passTokenHash: 1 }` (unique), `{ eventId: 1, attendeeId: 1, status: 1 }`.
- `FoodRedemptions`: **`{ eventId: 1, attendeeId: 1, mealType: 1 }` (unique)** — storage-engine guarantee against simultaneous double-redemption.
- `Notifications`: `{ status: 1, nextRetryAt: 1 }`, `{ eventId: 1, channel: 1, status: 1 }`.
- `ScanLogs`: `{ eventId: 1, result: 1, scannedAt: -1 }`.

## 3. Security & Anti-Misuse Strategy

1. **Opaque Zero-PII QR Tokens**:
   - Each QR contains `FQR1.<32-byte-CSPRNG-base64url>`. No attendee name, email, phone, or ID is embedded.
   - Lookup uses `SHA-256(token)` (`tokenHash`). Encrypted material (`AES-256-GCM`) is stored solely for backend on-demand PNG rendering (`email` CID attachment & `/pass/:passToken`).
   - Separate `passToken` is used for SMS public URLs; regenerating a QR immediately revokes both the old scan token and old pass URL.
2. **8-Step Backend Scan Validation + Atomic Redemption**:
   - Event access check (staff assigned to event)
   - Token format & existence (`tokenHash`)
   - Token active & unexpired (`status === 'active'`, `expiresAt > now`)
   - Event match (`qrDoc.eventId === selectedEventId`)
   - Attendee active (`attendee.isActive === true`)
   - Event active & live (`event.isActive && event.distributionEnabled`)
   - Meal eligibility (`event[mealType].enabled && attendee[mealEligible]`)
   - Distribution time window (`startTime <= now <= endTime`)
   - Atomic insert into `FoodRedemptions`; MongoDB duplicate key (`11000`) returns `409 Conflict` (`FOOD ALREADY COLLECTED`) with original redemption time & verifying staff.
3. **Capacity Atomicity**:
   - Attendee registration atomically increments `Event.registeredCount` only when `registeredCount + count <= maxAttendees` using `$expr` in `findOneAndUpdate`.
4. **API Hardening**:
   - `helmet`, strict `cors` allowlist, `bcrypt` (12 rounds), JWT bearer auth, role-based access control (`admin`, `staff`), `express-rate-limit` (dedicated auth, scan, and public pass limiters), recursive MongoDB `$` / `.` key sanitization, and Zod request validation.
