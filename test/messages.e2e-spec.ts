import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createTestApp, resetDatabase } from './test-helper';

describe('Messages & Health (e2e)', () => {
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

  it('GET /health returns ok with database up and no secrets', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('up');
    expect(res.body.meta.correlationId).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('DATABASE_URL');
  });

  it('POST /api/v1/messages creates QUEUED message and GET retrieves it', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-100',
        to: '+919876543210',
        text: 'Your Order has shipped',
      })
      .expect(201);

    expect(createRes.body.success).toBe(true);
    const created = createRes.body.data;
    expect(created.id).toMatch(/^msg_/);
    expect(created.status).toBe('QUEUED');

    const getRes = await request(app.getHttpServer())
      .get(`/api/v1/messages/${created.id}`)
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    expect(getRes.body.data.id).toBe(created.id);
    expect(getRes.body.data.text).toBe('Your Order has shipped');
  });

  it('rejects invalid payloads with 400 (never 500)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: '',
        to: 'not-a-phone',
        text: '',
        extraField: 'should-be-rejected',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('supports stable chronological cursor pagination across multiple pages', async () => {
    for (let i = 1; i <= 5; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/messages')
        .send({
          tenantId: 'tenant-a',
          conversationId: 'conv-page',
          to: '+919876543210',
          text: `Msg ${i}`,
        })
        .expect(201);
    }

    const page1 = await request(app.getHttpServer())
      .get('/api/v1/conversations/conv-page/messages?limit=2')
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination.hasMore).toBe(true);
    expect(page1.body.data.pagination.nextCursor).toBeTruthy();

    const page2 = await request(app.getHttpServer())
      .get(
        `/api/v1/conversations/conv-page/messages?limit=2&cursor=${encodeURIComponent(
          page1.body.data.pagination.nextCursor,
        )}`,
      )
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    expect(page2.body.data.items).toHaveLength(2);
    expect(page2.body.data.pagination.hasMore).toBe(true);

    const page3 = await request(app.getHttpServer())
      .get(
        `/api/v1/conversations/conv-page/messages?limit=2&cursor=${encodeURIComponent(
          page2.body.data.pagination.nextCursor,
        )}`,
      )
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    expect(page3.body.data.items).toHaveLength(1);
    expect(page3.body.data.pagination.hasMore).toBe(false);
    expect(page3.body.data.pagination.nextCursor).toBeNull();

    const allTexts = [
      ...page1.body.data.items,
      ...page2.body.data.items,
      ...page3.body.data.items,
    ].map((m: { text: string }) => m.text);
    expect(allTexts).toEqual(['Msg 1', 'Msg 2', 'Msg 3', 'Msg 4', 'Msg 5']);
  });

  it('returns 400 on tampered pagination cursor', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/conversations/conv-page/messages?limit=2&cursor=invalid_cursor')
      .set('x-tenant-id', 'tenant-a')
      .expect(400);
  });
});
