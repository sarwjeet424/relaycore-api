import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { AppLoggerService } from '../../logger/logger.module';
import { HealthService } from '../health/health.service';
import { ProviderWebhookDto } from './dto/provider-webhook.dto';
import { StatusTransitionService } from './status-transition.service';
import { WebhooksRepository } from './webhooks.repository';

export interface WebhookResult {
  eventId: string;
  messageId: string;
  duplicate: boolean;
  applied: boolean;
  outcome:
    | 'APPLIED'
    | 'DUPLICATE'
    | 'IGNORED_OUT_OF_ORDER'
    | 'NO_OP_SAME_STATUS'
    | 'UNMATCHED_MESSAGE';
  currentStatus: string | null;
  attemptedStatus: string;
  reason: string;
}

const OPTIMISTIC_LOCK_CONFLICT = 'OPTIMISTIC_LOCK_CONFLICT';

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
  );
}

function isWriteConflictError(err: unknown): boolean {
  if (err instanceof Error && err.message === OPTIMISTIC_LOCK_CONFLICT) {
    return true;
  }
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034'
  );
}

@Injectable()
export class WebhooksService {
  private readonly maxRetries: number;

  constructor(
    private readonly webhooksRepository: WebhooksRepository,
    private readonly statusTransitionService: StatusTransitionService,
    private readonly healthService: HealthService,
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
  ) {
    this.maxRetries = this.configService.get<number>('app.webhookMaxRetries', 5);
  }

  async processProviderWebhook(dto: ProviderWebhookDto): Promise<WebhookResult> {
    const occurredAt = new Date(dto.occurredAt);

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const result = await this.webhooksRepository.runInTransaction(
          async (tx) => {
            // 1. Check idempotency key first
            const existing = await this.webhooksRepository.findEventByEventId(
              dto.eventId,
              tx,
            );
            if (existing) {
              const message = existing.messageId
                ? await this.webhooksRepository.findMessageById(
                    existing.messageId,
                    tx,
                  )
                : null;

              return {
                eventId: dto.eventId,
                messageId: dto.messageId,
                duplicate: true,
                applied: false,
                outcome: 'DUPLICATE' as const,
                currentStatus: message?.status ?? null,
                attemptedStatus: dto.status,
                reason: `Event '${dto.eventId}' was already processed`,
              };
            }

            // 2. Lookup target message
            const message = await this.webhooksRepository.findMessageById(
              dto.messageId,
              tx,
            );

            if (!message) {
              // Persist unmatched event BEFORE returning 404 so audit/dedupe is intact
              await this.webhooksRepository.createEvent(
                {
                  eventId: dto.eventId,
                  rawMessageId: dto.messageId,
                  messageId: null,
                  status: dto.status,
                  occurredAt,
                  outcome: 'UNMATCHED_MESSAGE',
                  reason: `Message '${dto.messageId}' not found`,
                },
                tx,
              );

              return {
                eventId: dto.eventId,
                messageId: dto.messageId,
                duplicate: false,
                applied: false,
                outcome: 'UNMATCHED_MESSAGE' as const,
                currentStatus: null,
                attemptedStatus: dto.status,
                reason: `Message '${dto.messageId}' not found`,
              };
            }

            // 3. Evaluate status transition rules
            const decision = this.statusTransitionService.evaluate(
              message.status,
              dto.status,
            );

            // 4. Persist webhook event record BEFORE acknowledging success
            await this.webhooksRepository.createEvent(
              {
                eventId: dto.eventId,
                rawMessageId: dto.messageId,
                messageId: message.id,
                status: dto.status,
                occurredAt,
                outcome: decision.outcome,
                reason: decision.reason,
              },
              tx,
            );

            // 5. Apply message status update with optimistic concurrency check
            if (decision.shouldApply) {
              const updated =
                await this.webhooksRepository.updateMessageWithOptimisticLock(
                  {
                    messageId: message.id,
                    expectedVersion: message.version,
                    nextStatus: decision.nextStatus,
                    occurredAt,
                  },
                  tx,
                );

              if (updated.count === 0) {
                throw new Error(OPTIMISTIC_LOCK_CONFLICT);
              }
            }

            return {
              eventId: dto.eventId,
              messageId: message.id,
              duplicate: false,
              applied: decision.shouldApply,
              outcome: decision.outcome,
              currentStatus: decision.nextStatus,
              attemptedStatus: dto.status,
              reason: decision.reason,
            };
          },
        );

        this.recordAndLog(result);

        if (result.outcome === 'UNMATCHED_MESSAGE') {
          throw new NotFoundException(
            `Message '${dto.messageId}' not found; unmatched event '${dto.eventId}' recorded`,
          );
        }

        return result;
      } catch (err) {
        if (err instanceof NotFoundException) {
          throw err;
        }

        // Concurrent duplicate eventId raced past findUnique -> treat cleanly as duplicate
        if (isUniqueConstraintError(err)) {
          const existing = await this.webhooksRepository.findEventByEventId(
            dto.eventId,
          );
          const message = existing?.messageId
            ? await this.webhooksRepository.findMessageById(existing.messageId)
            : null;

          const duplicateResult: WebhookResult = {
            eventId: dto.eventId,
            messageId: dto.messageId,
            duplicate: true,
            applied: false,
            outcome: 'DUPLICATE',
            currentStatus: message?.status ?? null,
            attemptedStatus: dto.status,
            reason: `Event '${dto.eventId}' was already processed concurrently`,
          };
          this.recordAndLog(duplicateResult);
          return duplicateResult;
        }

        // Optimistic lock or DB serialization conflict -> retry up to maxRetries
        if (isWriteConflictError(err)) {
          if (attempt < this.maxRetries) {
            this.logger.warnStructured({
              event: 'webhook_concurrency_retry',
              eventId: dto.eventId,
              messageId: dto.messageId,
              attempt,
              maxRetries: this.maxRetries,
            });
            await new Promise((resolve) => setTimeout(resolve, 10 * attempt));
            continue;
          }
          throw new ConflictException(
            'Concurrent update conflict; please retry webhook event',
          );
        }

        throw err;
      }
    }

    throw new ConflictException(
      'Unable to process webhook due to concurrent updates',
    );
  }

  private recordAndLog(result: WebhookResult): void {
    if (result.outcome === 'APPLIED') this.healthService.recordWebhook('applied');
    if (result.outcome === 'DUPLICATE') this.healthService.recordWebhook('duplicate');
    if (
      result.outcome === 'IGNORED_OUT_OF_ORDER' ||
      result.outcome === 'NO_OP_SAME_STATUS'
    ) {
      this.healthService.recordWebhook('ignored');
    }
    if (result.outcome === 'UNMATCHED_MESSAGE') {
      this.healthService.recordWebhook('unmatched');
    }

    this.logger.logStructured({
      event: 'webhook_processed',
      eventId: result.eventId,
      messageId: result.messageId,
      outcome: result.outcome,
      duplicate: result.duplicate,
      applied: result.applied,
      attemptedStatus: result.attemptedStatus,
      currentStatus: result.currentStatus,
    });
  }
}
