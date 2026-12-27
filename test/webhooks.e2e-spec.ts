import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createTestApp, resetDatabase } from './test-helper';

describe('Webhooks (e2e)', () => {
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

  it('handles duplicate eventId idempotently without creating duplicate records', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-1',
        to: '+919876543210',
        text: 'Order confirmed',
      })
      .expect(201);

    const messageId = createRes.body.data.id;

    const first = await request(app.getHttpServer())
      .post('/api/v1/webhooks/provider')
      .send({
        eventId: 'evt-dup-1',
        messageId,
        status: 'DELIVERED',
        occurredAt: '2026-10-16T08:30:00.000Z',
      })
      .expect(200);

    expect(first.body.data.outcome).toBe('APPLIED');
    expect(first.body.data.duplicate).toBe(false);
    expect(first.body.data.applied).toBe(true);

    const second = await request(app.getHttpServer())
      .post('/api/v1/webhooks/provider')
      .send({
        eventId: 'evt-dup-1',
        messageId,
        status: 'DELIVERED',
        occurredAt: '2026-10-16T08:30:00.000Z',
      })
      .expect(200);

    expect(second.body.data.outcome).toBe('DUPLICATE');
    expect(second.body.data.duplicate).toBe(true);
    expect(second.body.data.applied).toBe(false);

    const eventCount = await prisma.webhookEvent.count({
      where: { eventId: 'evt-dup-1' },
    });
    expect(eventCount).toBe(1);
  });

  it('prevents out-of-order events from moving status backwards (READ -> SENT)', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-ooo',
        to: '+919876543210',
        text: 'OTP: 123456',
      })
      .expect(201);

    const messageId = createRes.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/provider')
      .send({
        eventId: 'evt-read-1',
        messageId,
        status: 'READ',
        occurredAt: '2026-10-16T08:35:00.000Z',
      })
      .expect(200);

    const lateSent = await request(app.getHttpServer())
      .post('/api/v1/webhooks/provider')
      .send({
        eventId: 'evt-sent-late',
        messageId,
        status: 'SENT',
        occurredAt: '2026-10-16T08:30:00.000Z',
      })
      .expect(200);

    expect(lateSent.body.data.outcome).toBe('IGNORED_OUT_OF_ORDER');
    expect(lateSent.body.data.applied).toBe(false);
    expect(lateSent.body.data.currentStatus).toBe('READ');

    const msgRes = await request(app.getHttpServer())
      .get(`/api/v1/messages/${messageId}`)
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    expect(msgRes.body.data.status).toBe('READ');
    expect(msgRes.body.data.readAt).toBe('2026-10-16T08:35:00.000Z');
  });

  it('returns 404 for unknown messageId and records unmatched event', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/provider')
      .send({
        eventId: 'evt-unknown-1',
        messageId: 'msg-does-not-exist',
        status: 'DELIVERED',
        occurredAt: '2026-10-16T08:30:00.000Z',
      })
      .expect(404);

    const recorded = await prisma.webhookEvent.findUnique({
      where: { eventId: 'evt-unknown-1' },
    });
    expect(recorded).not.toBeNull();
    expect(recorded?.outcome).toBe('UNMATCHED_MESSAGE');
  });

  it('returns 400 on invalid webhook status or malformed occurredAt', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/provider')
      .send({
        eventId: 'evt-bad-1',
        messageId: 'msg-123',
        status: 'INVALID_STATUS',
        occurredAt: 'not-a-date',
      })
      .expect(400);
  });
});
