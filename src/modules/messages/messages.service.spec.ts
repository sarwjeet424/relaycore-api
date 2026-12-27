import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppLoggerService } from '../../logger/logger.module';
import { MessagesRepository } from './messages.repository';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  let service: MessagesService;
  let repo: jest.Mocked<MessagesRepository>;
  let logger: jest.Mocked<AppLoggerService>;

  beforeEach(() => {
    repo = {
      create: jest.fn(),
      findByIdAndTenant: jest.fn(),
      findConversationPage: jest.fn(),
    } as unknown as jest.Mocked<MessagesRepository>;

    logger = {
      logStructured: jest.fn(),
      warnStructured: jest.fn(),
      errorStructured: jest.fn(),
    } as unknown as jest.Mocked<AppLoggerService>;

    service = new MessagesService(repo, logger);
  });

  it('creates a message with QUEUED status and generated id', async () => {
    const now = new Date('2026-10-16T08:00:00.000Z');
    repo.create.mockImplementation(async (data) => ({
      ...data,
      version: 0,
      sentAt: null,
      deliveredAt: null,
      readAt: null,
      failedAt: null,
      lastEventAt: null,
      createdAt: now,
      updatedAt: now,
    }));

    const result = await service.createMessage({
      tenantId: 'tenant-a',
      conversationId: 'conv-100',
      to: '+919876543210',
      text: 'Your Order has shipped',
    });

    expect(result.id).toMatch(/^msg_/);
    expect(result.status).toBe('QUEUED');
    expect(result.tenantId).toBe('tenant-a');
    expect(result.createdAt).toBe(now.toISOString());
    expect(logger.logStructured).toHaveBeenCalledTimes(1);
  });

  it('throws ForbiddenException when x-tenant-id header mismatches payload tenantId', async () => {
    await expect(
      service.createMessage(
        {
          tenantId: 'tenant-a',
          conversationId: 'conv-100',
          to: '+919876543210',
          text: 'Hello',
        },
        'tenant-b',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when message does not exist for tenant', async () => {
    repo.findByIdAndTenant.mockResolvedValue(null);

    await expect(
      service.getMessageById('msg_missing', 'tenant-a'),
    ).rejects.toThrow(NotFoundException);
  });

  it('paginates conversation messages stably with nextCursor', async () => {
    const base = new Date('2026-10-16T08:00:00.000Z');
    const makeMsg = (idx: number) => ({
      id: `msg_00${idx}`,
      tenantId: 'tenant-a',
      conversationId: 'conv-100',
      to: '+919876543210',
      text: `Message ${idx}`,
      status: 'QUEUED',
      version: 0,
      sentAt: null,
      deliveredAt: null,
      readAt: null,
      failedAt: null,
      lastEventAt: null,
      createdAt: new Date(base.getTime() + idx * 1000),
      updatedAt: new Date(base.getTime() + idx * 1000),
    });

    repo.findConversationPage.mockResolvedValue([makeMsg(1), makeMsg(2), makeMsg(3)]);

    const page = await service.getConversationMessages('conv-100', 'tenant-a', {
      limit: 2,
    });

    expect(page.items).toHaveLength(2);
    expect(page.pagination.hasMore).toBe(true);
    expect(page.pagination.nextCursor).toBeTruthy();
    expect(page.items[0].id).toBe('msg_001');
    expect(page.items[1].id).toBe('msg_002');
  });
});
