# RelayCore System Architecture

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
        │  Response Interceptor   │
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
      │      │ Optimistic    │    │
      │      │ Concurrency   │    │
      │      └──────┬────────┘    │
      │             │             │
      └─────────────┼─────────────┘
                    ▼
           ┌────────────────┐
           │   Prisma ORM   │
           └────────┬───────┘
                    ▼
           ┌────────────────┐
           │  PostgreSQL /  │
           │     SQLite     │
           │                │
           │ messages       │
           │ webhook_events │
           └────────────────┘
```

## Module Responsibilities

- **`MessagesModule`**: Message creation (`QUEUED`), tenant-isolated lookup by ID, and stable chronological cursor pagination (`createdAt ASC, id ASC`).
- **`WebhooksModule`**: Receives provider delivery-status events, enforces idempotency via unique `event_id`, evaluates strict transition rules, persists events before acknowledging success, and handles unmatched message IDs intentionally (`404` + persisted `UNMATCHED_MESSAGE` audit record).
- **`HealthModule`**: Exposes `GET /health` with safe database connectivity ping (`SELECT 1`) and lightweight webhook processing metrics (no secrets exposed).
- **`PrismaModule`**: Global database access layer with clean lifecycle hooks (`onModuleInit` / `onModuleDestroy`).
- **`LoggerModule`**: Structured JSON logger that propagates `x-correlation-id` and redacts sensitive fields (`text`, `password`, `secret`, `token`, `DATABASE_URL`) while masking recipient phone numbers.

## High-Throughput Evolution

When scaling beyond a single instance:
1. **Webhook Ingestion**: Decouple HTTP acknowledgment from processing by persisting raw events to a transactional outbox or publishing immediately to a durable broker (**Kafka**, **RabbitMQ**, or **AWS SQS**) with exponential retry/backoff and a **Dead-Letter Queue (DLQ)**.
2. **Partitioning**: Partition broker topics by `messageId` (or `tenantId:messageId`) so updates for the same message are naturally serialized, reducing optimistic lock contention.
3. **Database Scaling**: Run PostgreSQL with connection pooling (PgBouncer), read replicas for conversation history, table partitioning by `created_at` (or `tenant_id` hash), and consider **CockroachDB / Citus** for multi-region horizontal write scaling.
4. **Observability**: Export structured logs to Loki/ELK, Prometheus metrics (`/metrics`), and OpenTelemetry traces keyed by `x-correlation-id`.
