# RelayCore API

A simplified multi-tenant messaging platform REST API built with **NestJS**, **Prisma ORM**, and **SQLite / PostgreSQL** (100% free open-source stack, zero paid services).

Handles message queuing, stable chronological cursor pagination, tenant isolation, idempotent provider webhooks, strict status-transition enforcement, out-of-order events, optimistic concurrency locking, structured logging with correlation IDs, and Swagger documentation.

---

## Architecture

```text
          Postman / Swagger / curl
                     │
                     ▼
        ┌─────────────────────────┐
        │      NestJS REST API    │
        │                         │
        │  Validation Pipes       │
        │  Tenant Guard           │
        │  Exception Filters      │
        │  Logging Interceptors   │
        └────────────┬────────────┘
                     │
       ┌─────────────┼─────────────┐
       ▼             ▼             ▼
 ┌──────────┐  ┌──────────┐  ┌──────────┐
 │ Messages │  │ Webhooks │  │  Health  │
 │  Module  │  │  Module  │  │  Module  │
 └────┬─────┘  └────┬─────┘  └────┬─────┘
      │             │             │
      │      ┌──────▼────────┐    │
      │      │ Status Rules  │    │
      │      │ Idempotency   │    │
      │      │ Transactions  │    │
      │      └──────┬────────┘    │
      │             │             │
      └─────────────┼─────────────┘
                    ▼
           ┌────────────────┐
           │   Prisma ORM   │
           └────────┬───────┘
                    ▼
           ┌────────────────┐
           │ SQLite (local) │
           │ / PostgreSQL   │
           │                │
           │ messages       │
           │ webhook_events │
           └────────────────┘
```

See [docs/architecture.md](docs/architecture.md) and [docs/design-decisions.md](docs/design-decisions.md) for deeper notes.

---

## Database Schema

Two tables managed with reproducible Prisma migrations:

- **`messages`**: `id` (PK), `tenant_id`, `conversation_id`, `to`, `text`, `status` (`QUEUED` | `SENT` | `DELIVERED` | `READ` | `FAILED`), `version` (optimistic concurrency), `sent_at`, `delivered_at`, `read_at`, `failed_at`, `last_event_at`, `created_at`, `updated_at`.
  - Indexed on `(tenant_id, conversation_id, created_at, id)` for fast keyset pagination.
- **`webhook_events`**: `id` (PK), `event_id` (**UNIQUE**), `raw_message_id`, `message_id` (nullable FK to `messages.id`), `status`, `occurred_at`, `outcome` (`APPLIED` | `IGNORED_OUT_OF_ORDER` | `NO_OP_SAME_STATUS` | `UNMATCHED_MESSAGE`), `reason`, `received_at`, `processed_at`.

Default local setup uses **SQLite** (`file:./dev.db`). For **PostgreSQL 16** (Docker Compose or local), copy `prisma/schema.postgresql.prisma` over `prisma/schema.prisma` and update `DATABASE_URL` in `.env`.

---

## Quick Start (Local)

```bash
cd relaycore-api
npm install
cp .env.example .env          # On PowerShell: Copy-Item .env.example .env
npx prisma generate
npx prisma migrate dev --name init
npm run start:dev
```

- **API Base URL**: `http://localhost:3000/api/v1`
- **Health Check**: `http://localhost:3000/health`
- **Swagger Docs**: `http://localhost:3000/api/docs`

### Build & Production Run

```bash
npm run build
npm run start:prod
```

### Run with Docker Compose (PostgreSQL 16)

```bash
docker compose up --build
```

*(Note: replace `prisma/schema.prisma` with `prisma/schema.postgresql.prisma` before building the PostgreSQL image.)*

---

## API Reference & Sample Requests

All responses use a consistent JSON envelope:
- Success: `{ "success": true, "data": { ... }, "meta": { "correlationId": "...", "timestamp": "..." } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] }, "meta": { "correlationId": "...", "timestamp": "...", "path": "..." } }`

### 1. Create Message — `POST /api/v1/messages`

```bash
curl -X POST http://localhost:3000/api/v1/messages \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"tenant-a","conversationId":"conv-100","to":"+919876543210","text":"Your Order has shipped"}'
```

### 2. Get Conversation Messages — `GET /api/v1/conversations/:conversationId/messages?limit=20&cursor=...`

```bash
curl "http://localhost:3000/api/v1/conversations/conv-100/messages?limit=20" \
  -H "x-tenant-id: tenant-a"
```

### 3. Get Message Status — `GET /api/v1/messages/:messageId`

```bash
curl http://localhost:3000/api/v1/messages/msg_<id> \
  -H "x-tenant-id: tenant-a"
```

### 4. Provider Webhook — `POST /api/v1/webhooks/provider`

```bash
curl -X POST http://localhost:3000/api/v1/webhooks/provider \
  -H "Content-Type: application/json" \
  -d '{"eventId":"evt-001","messageId":"msg_<id>","status":"DELIVERED","occurredAt":"2026-10-16T08:30:00.000Z"}'
```

### 5. Health Check — `GET /health`

```bash
curl http://localhost:3000/health
```

A ready-to-import Postman collection is located at [postman/RelayCore.postman_collection.json](postman/RelayCore.postman_collection.json).

---

## Automated Tests

```bash
# Unit tests
npm test

# End-to-end tests (messages, webhooks, tenant isolation, concurrency)
npm run test:e2e
```

---

## Assumptions, Trade-offs & Limitations

- **Tenant Auth Simulation**: `x-tenant-id` header represents the authenticated tenant for this exercise. Production deployments must validate a signed JWT/API key/mTLS identity claim.
- **Synchronous Durable Ingestion**: Webhooks are persisted and processed atomically inside a database transaction before returning `200 OK` (or `404` for unknown messages). At very high throughput, replace with a broker (Kafka/RabbitMQ/SQS) + worker queue + DLQ.
- **Metrics**: Lightweight in-memory counters are exposed under `GET /health` for demonstration; they reset on restart. Use Prometheus for persistent metrics in production.
- **SQLite vs PostgreSQL**: SQLite enables zero-dependency local execution; switch to PostgreSQL for concurrent multi-node production traffic.
