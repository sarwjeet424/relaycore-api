-- CreateTable
CREATE TABLE "messages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "version" INTEGER NOT NULL DEFAULT 0,
    "sent_at" DATETIME,
    "delivered_at" DATETIME,
    "read_at" DATETIME,
    "failed_at" DATETIME,
    "last_event_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "event_id" TEXT NOT NULL,
    "raw_message_id" TEXT NOT NULL,
    "message_id" TEXT,
    "status" TEXT NOT NULL,
    "occurred_at" DATETIME NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'APPLIED',
    "reason" TEXT,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "webhook_events_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "idx_messages_tenant_conv_cursor" ON "messages"("tenant_id", "conversation_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "idx_messages_tenant_id" ON "messages"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_event_id_key" ON "webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "idx_webhook_events_raw_message_id" ON "webhook_events"("raw_message_id");

-- CreateIndex
CREATE INDEX "idx_webhook_events_message_occurred" ON "webhook_events"("message_id", "occurred_at");
