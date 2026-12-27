# Design Decisions

## 1. Idempotency Strategy
- Every incoming provider event has a unique `eventId`.
- `webhook_events.event_id` has a database-level **`UNIQUE` constraint**.
- Inside `prisma.$transaction`, the service first checks `findUnique({ where: { eventId } })`.
- If two identical webhooks race concurrently and both pass the initial check, PostgreSQL/SQLite rejects the second insert with Prisma error `P2002`, which `WebhooksService` catches and returns cleanly as `200 OK` with `{ duplicate: true, applied: false, outcome: 'DUPLICATE' }`.
- Events are persisted **before** returning HTTP success, guaranteeing at-least-once auditability and preventing duplicate side effects.

## 2. Status Transition Rules & Out-of-Order Handling
Allowed forward progression:
- `QUEUED (0) -> SENT (1) | DELIVERED (2) | READ (3) | FAILED`
- `SENT (1) -> DELIVERED (2) | READ (3) | FAILED`
- `DELIVERED (2) -> READ (3)`
- `READ (3) -> terminal`
- `FAILED -> terminal`

Key edge cases handled:
- **Out-of-order / backward events** (e.g., `READ` followed by delayed `SENT`): persisted with `outcome: 'IGNORED_OUT_OF_ORDER'` and acknowledged with `200 OK`, leaving message status unchanged.
- **Same status with a new `eventId`**: persisted with `outcome: 'NO_OP_SAME_STATUS'` without bumping message `version` or overwriting timestamps.
- **Skipping forward** (e.g., `QUEUED -> DELIVERED` when `SENT` was delayed): allowed so UI status isn't stalled; when delayed `SENT` arrives later, it is recorded and ignored.
- **Unknown `messageId`**: returns `404 Not Found` and persists the event with `messageId: null` and `outcome: 'UNMATCHED_MESSAGE'` (using `raw_message_id` for lookup and replay diagnostics).

## 3. Concurrency Control
- Every `Message` row carries an integer `version` column starting at `0`.
- Updates execute inside a transaction using optimistic concurrency:
  `updateMany({ where: { id, version: expectedVersion }, data: { status, version: { increment: 1 }, ... } })`.
- If `count === 0` (another worker updated the row first) or Prisma raises a write conflict (`P2034`), the service retries up to `WEBHOOK_MAX_RETRIES` times with short linear backoff.
- If retries are exhausted, the API returns `409 Conflict` so the provider can retry safely.

## 4. Tenant Isolation
- Assumption: For this exercise, the `x-tenant-id` HTTP header represents the authenticated tenant identity.
- `GET /api/v1/conversations/:conversationId/messages` and `GET /api/v1/messages/:messageId` are guarded by `TenantGuard`, returning `401 Unauthorized` when the header is missing and `400 Bad Request` when malformed.
- All tenant-scoped queries filter strictly by `{ tenantId }`.
- Accessing another tenant's message by ID returns **`404 Not Found`** (never `403`) to prevent cross-tenant message ID enumeration.
- On `POST /api/v1/messages`, if `x-tenant-id` is supplied and differs from `body.tenantId`, the request is rejected with `403 Forbidden`.
- **Production Note**: Replace `TenantGuard` header trust with cryptographically verified JWT/API-key/mTLS claims, and optionally enforce PostgreSQL Row-Level Security (RLS) as defense-in-depth.

## 5. Stable Chronological Pagination
- Uses keyset (cursor) pagination ordered by `(created_at ASC, id ASC)` instead of `OFFSET/LIMIT`.
- The cursor encodes `{ createdAt, id }` as base64url.
- Benefits: deterministic ordering even when multiple messages share the same millisecond timestamp, O(log n) index seek via `idx_messages_tenant_conv_cursor`, and no skipped/duplicated items during concurrent inserts.

## 6. Database Choice & Free Local Setup
- Zero paid services are required.
- Default `prisma/schema.prisma` uses **SQLite** (`file:./dev.db`) so anyone can clone, migrate, run, and execute every automated e2e test immediately with zero external dependencies.
- `prisma/schema.postgresql.prisma` and `docker-compose.yml` provide a ready-to-run **PostgreSQL 16** deployment using native enums.

## 7. Security & Logging Hygiene
- Strict DTO validation (`whitelist`, `forbidNonWhitelisted`, `transform`) prevents mass assignment and returns clear `4xx` errors instead of `500`s.
- Structured JSON logs include `correlationId`, `method`, `path`, `statusCode`, `durationMs`, and `tenantId`, while explicitly redacting `text`, `password`, `secret`, `token`, `DATABASE_URL`, and masking `to` (last 4 digits only).
