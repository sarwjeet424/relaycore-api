import { Injectable } from '@nestjs/common';

export type MessageStatusType = 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export type TransitionDecision = {
  shouldApply: boolean;
  nextStatus: MessageStatusType;
  outcome: 'APPLIED' | 'IGNORED_OUT_OF_ORDER' | 'NO_OP_SAME_STATUS';
  reason: string;
};

/**
 * Forward progression ranks for message lifecycle statuses.
 *
 * Allowed transitions:
 *   QUEUED (0) -> SENT (1) | DELIVERED (2) | READ (3) | FAILED
 *   SENT   (1) -> DELIVERED (2) | READ (3) | FAILED
 *   DELIVERED (2) -> READ (3)
 *   READ   (3) -> (terminal; no regressions or failures)
 *   FAILED     -> (terminal; cannot be overwritten by delayed status events)
 */
const STATUS_RANK: Record<Exclude<MessageStatusType, 'FAILED'>, number> = {
  QUEUED: 0,
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
};

@Injectable()
export class StatusTransitionService {
  evaluate(
    currentStatusRaw: string,
    incomingStatus: Exclude<MessageStatusType, 'QUEUED'>,
  ): TransitionDecision {
    const currentStatus = currentStatusRaw as MessageStatusType;

    // Repeated status with a different eventId is a safe no-op
    if (currentStatus === incomingStatus) {
      return {
        shouldApply: false,
        nextStatus: currentStatus,
        outcome: 'NO_OP_SAME_STATUS',
        reason: `Message is already in status ${currentStatus}`,
      };
    }

    // FAILED is terminal — delayed SENT/DELIVERED/READ events must not undo failure
    if (currentStatus === 'FAILED') {
      return {
        shouldApply: false,
        nextStatus: currentStatus,
        outcome: 'IGNORED_OUT_OF_ORDER',
        reason: `Cannot transition from terminal status FAILED to ${incomingStatus}`,
      };
    }

    // Incoming FAILED is allowed only before delivery/read confirmation
    if (incomingStatus === 'FAILED') {
      if (currentStatus === 'DELIVERED' || currentStatus === 'READ') {
        return {
          shouldApply: false,
          nextStatus: currentStatus,
          outcome: 'IGNORED_OUT_OF_ORDER',
          reason: `Cannot regress message from ${currentStatus} to FAILED`,
        };
      }

      return {
        shouldApply: true,
        nextStatus: 'FAILED',
        outcome: 'APPLIED',
        reason: `Transitioned from ${currentStatus} to FAILED`,
      };
    }

    const currentRank = STATUS_RANK[currentStatus];
    const incomingRank = STATUS_RANK[incomingStatus];

    if (incomingRank > currentRank) {
      return {
        shouldApply: true,
        nextStatus: incomingStatus,
        outcome: 'APPLIED',
        reason: `Advanced status from ${currentStatus} to ${incomingStatus}`,
      };
    }

    return {
      shouldApply: false,
      nextStatus: currentStatus,
      outcome: 'IGNORED_OUT_OF_ORDER',
      reason: `Rejected backward transition from ${currentStatus} to ${incomingStatus}`,
    };
  }
}
