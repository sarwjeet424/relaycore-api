import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createTestApp, resetDatabase } from './test-helper';

describe('Tenant Isolation (e2e)', () => {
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

  it('requires x-tenant-id header on tenant-scoped read endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/conversations/conv-shared/messages')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/messages/msg_any')
      .expect(401);
  });

  it('isolates messages between tenants even when sharing the same conversationId', async () => {
    const msgA = await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-shared',
        to: '+919876543210',
        text: 'Secret for tenant A',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/messages')
      .send({
        tenantId: 'tenant-b',
        conversationId: 'conv-shared',
        to: '+919876543211',
        text: 'Secret for tenant B',
      })
      .expect(201);

    const listA = await request(app.getHttpServer())
      .get('/api/v1/conversations/conv-shared/messages')
      .set('x-tenant-id', 'tenant-a')
      .expect(200);

    expect(listA.body.data.items).toHaveLength(1);
    expect(listA.body.data.items[0].tenantId).toBe('tenant-a');
    expect(listA.body.data.items[0].text).toBe('Secret for tenant A');

    // Tenant B cannot read Tenant A's message by ID
    await request(app.getHttpServer())
      .get(`/api/v1/messages/${msgA.body.data.id}`)
      .set('x-tenant-id', 'tenant-b')
      .expect(404);
  });

  it('rejects POST /api/v1/messages when x-tenant-id header mismatches body tenantId', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/messages')
      .set('x-tenant-id', 'tenant-b')
      .send({
        tenantId: 'tenant-a',
        conversationId: 'conv-1',
        to: '+919876543210',
        text: 'Spoof attempt',
      })
      .expect(403);
  });
});
