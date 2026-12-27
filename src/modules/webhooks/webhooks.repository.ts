import { Injectable } from '@nestjs/common';
import { Prisma, WebhookEvent } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class WebhooksRepository {
  constructor(private readonly prisma: PrismaService) {}

  findEventByEventId(
    eventId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<WebhookEvent | null> {
    return tx.webhookEvent.findUnique({ where: { eventId } });
  }

  createEvent(
    data: Prisma.WebhookEventUncheckedCreateInput,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<WebhookEvent> {
    return tx.webhookEvent.create({ data });
  }

  findMessageById(
    messageId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    return tx.message.findUnique({ where: { id: messageId } });
  }

  updateMessageWithOptimisticLock(
    params: {
      messageId: string;
      expectedVersion: number;
      nextStatus: string;
      occurredAt: Date;
    },
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const { messageId, expectedVersion, nextStatus, occurredAt } = params;

    const timestampUpdates: Prisma.MessageUpdateManyMutationInput = {
      status: nextStatus,
      version: { increment: 1 },
      lastEventAt: occurredAt,
    };

    if (nextStatus === 'SENT') timestampUpdates.sentAt = occurredAt;
    if (nextStatus === 'DELIVERED') timestampUpdates.deliveredAt = occurredAt;
    if (nextStatus === 'READ') timestampUpdates.readAt = occurredAt;
    if (nextStatus === 'FAILED') timestampUpdates.failedAt = occurredAt;

    return tx.message.updateMany({
      where: {
        id: messageId,
        version: expectedVersion,
      },
      data: timestampUpdates,
    });
  }

  runInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }
}
