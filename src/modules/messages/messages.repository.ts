import { Injectable } from '@nestjs/common';
import { Message } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface CreateMessageRecord {
  id: string;
  tenantId: string;
  conversationId: string;
  to: string;
  text: string;
  status: string;
}

@Injectable()
export class MessagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: CreateMessageRecord): Promise<Message> {
    return this.prisma.message.create({ data });
  }

  async findByIdAndTenant(
    messageId: string,
    tenantId: string,
  ): Promise<Message | null> {
    return this.prisma.message.findFirst({
      where: {
        id: messageId,
        tenantId,
      },
    });
  }

  async findConversationPage(params: {
    tenantId: string;
    conversationId: string;
    limit: number;
    cursor?: { createdAt: Date; id: string };
  }): Promise<Message[]> {
    const { tenantId, conversationId, limit, cursor } = params;

    return this.prisma.message.findMany({
      where: {
        tenantId,
        conversationId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { gt: cursor.createdAt } },
                {
                  createdAt: cursor.createdAt,
                  id: { gt: cursor.id },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
  }
}
