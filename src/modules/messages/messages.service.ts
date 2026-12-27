import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Message } from '@prisma/client';
import { randomUUID } from 'crypto';
import { decodeCursor, encodeCursor } from '../../common/utils/cursor.util';
import { AppLoggerService } from '../../logger/logger.module';
import { CreateMessageDto } from './dto/create-message.dto';
import { PaginationDto } from './dto/pagination.dto';
import { MessagesRepository } from './messages.repository';

export interface MessageResponse {
  id: string;
  tenantId: string;
  conversationId: string;
  to: string;
  text: string;
  status: string;
  version: number;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failedAt: string | null;
  lastEventAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedMessagesResponse {
  items: MessageResponse[];
  pagination: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
}

@Injectable()
export class MessagesService {
  constructor(
    private readonly messagesRepository: MessagesRepository,
    private readonly logger: AppLoggerService,
  ) {}

  async createMessage(
    dto: CreateMessageDto,
    headerTenantId?: string,
  ): Promise<MessageResponse> {
    if (headerTenantId && headerTenantId.trim() !== dto.tenantId) {
      throw new ForbiddenException(
        'x-tenant-id header does not match payload tenantId',
      );
    }

    const messageId = `msg_${randomUUID()}`;
    const created = await this.messagesRepository.create({
      id: messageId,
      tenantId: dto.tenantId,
      conversationId: dto.conversationId,
      to: dto.to,
      text: dto.text,
      status: 'QUEUED',
    });

    this.logger.logStructured({
      event: 'message_created',
      messageId: created.id,
      tenantId: created.tenantId,
      conversationId: created.conversationId,
      to: created.to,
      status: created.status,
    });

    return this.toResponse(created);
  }

  async getMessageById(
    messageId: string,
    tenantId: string,
  ): Promise<MessageResponse> {
    const message = await this.messagesRepository.findByIdAndTenant(
      messageId,
      tenantId,
    );

    if (!message) {
      // Same 404 for unknown message and cross-tenant access to prevent ID enumeration
      throw new NotFoundException(`Message '${messageId}' not found`);
    }

    return this.toResponse(message);
  }

  async getConversationMessages(
    conversationId: string,
    tenantId: string,
    query: PaginationDto,
  ): Promise<PaginatedMessagesResponse> {
    const limit = query.limit ?? 20;
    const decodedCursor = query.cursor ? decodeCursor(query.cursor) : undefined;

    const rows = await this.messagesRepository.findConversationPage({
      tenantId,
      conversationId,
      limit,
      cursor: decodedCursor,
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const lastItem = items[items.length - 1];

    const nextCursor =
      hasMore && lastItem
        ? encodeCursor({
            createdAt: lastItem.createdAt.toISOString(),
            id: lastItem.id,
          })
        : null;

    return {
      items: items.map((row) => this.toResponse(row)),
      pagination: {
        limit,
        hasMore,
        nextCursor,
      },
    };
  }

  private toResponse(message: Message): MessageResponse {
    return {
      id: message.id,
      tenantId: message.tenantId,
      conversationId: message.conversationId,
      to: message.to,
      text: message.text,
      status: message.status,
      version: message.version,
      sentAt: message.sentAt ? message.sentAt.toISOString() : null,
      deliveredAt: message.deliveredAt ? message.deliveredAt.toISOString() : null,
      readAt: message.readAt ? message.readAt.toISOString() : null,
      failedAt: message.failedAt ? message.failedAt.toISOString() : null,
      lastEventAt: message.lastEventAt ? message.lastEventAt.toISOString() : null,
      createdAt: message.createdAt.toISOString(),
      updatedAt: message.updatedAt.toISOString(),
    };
  }
}
