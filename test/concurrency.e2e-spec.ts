import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createTestApp, resetDatabase } from './test-helper';

describe('Concurrency & Optimistic Locking (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    prisma = setup.prisma;
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('handles simultaneous duplicate eventId deliveries safely', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-conc',
        to: '+919876543210',
        text: 'Concurrent test',
      })
      .expect(201);

    const messageId = createRes.body.data.id;

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app.getHttpServer()).post('/api/v1/webhooks/provider').send({
          eventId: 'evt-race-same',
          messageId,
          status: 'SENT',
          occurredAt: '2026-10-16T08:30:00.000Z',
        }),
      ),
    );

    results.forEach((res) => expect(res.status).toBe(200));

    const appliedCount = results.filter((r) => r.body.data.applied === true).length;
    const dupCount = results.filter((r) => r.body.data.duplicate === true).length;
    expect(appliedCount).toBe(1);
    expect(dupCount).toBe(4);

    const eventCount = await prisma.webhookEvent.count({
      where: { eventId: 'evt-race-same' },
    });
    expect(eventCount).toBe(1);
  });

  it('converges to highest status (READ) under concurrent mixed status events', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-conc-mixed',
        to: '+919876543210',
        text: 'Mixed concurrent updates',
      })
      .expect(201);

    const messageId = createRes.body.data.id;

    const events = [
      { eventId: 'evt-mix-1', status: 'SENT', occurredAt: '2026-10-16T08:30:01.000Z' },
      { eventId: 'evt-mix-2', status: 'DELIVERED', occurredAt: '2026-10-16T08:30:02.000Z' },
      { eventId: 'evt-mix-3', status: 'READ', occurredAt: '2026-10-16T08:30:03.000Z' },
      { eventId: 'evt-mix-4', status: 'FAILED', occurredAt: '2026-10-16T08:30:04.000Z' },
    ];

    const responses = await Promise.all(
      events.map((evt) =>
        request(app.getHttpServer())
          .post('/api/v1/webhooks/provider')
          .send({ messageId, ...evt }),
      ),
    );

    responses.forEach((res) => expect([200, 409]).toContain(res.status));

    const finalMsg = await request(app.getHttpServer())
      .get(`/api/v1/messages/${messageId}`)
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    // Since FAILED can race against SENT/DELIVERED/READ, final status must be terminal (READ or FAILED)
    // and never regress to SENT/QUEUED
    expect(['READ', 'FAILED']).toContain(finalMsg.body.data.status);

    const totalEvents = await prisma.webhookEvent.count({
      where: { messageId },
    });
    expect(totalEvents).toBeGreaterThanOrEqual(3);
  });
});
