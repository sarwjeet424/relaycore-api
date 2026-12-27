import { StatusTransitionService } from './status-transition.service';

describe('StatusTransitionService', () => {
  const service = new StatusTransitionService();

  it('allows normal forward progression QUEUED -> SENT -> DELIVERED -> READ', () => {
    expect(service.evaluate('QUEUED', 'SENT')).toMatchObject({
      shouldApply: true,
      nextStatus: 'SENT',
      outcome: 'APPLIED',
    });
    expect(service.evaluate('SENT', 'DELIVERED')).toMatchObject({
      shouldApply: true,
      nextStatus: 'DELIVERED',
      outcome: 'APPLIED',
    });
    expect(service.evaluate('DELIVERED', 'READ')).toMatchObject({
      shouldApply: true,
      nextStatus: 'READ',
      outcome: 'APPLIED',
    });
  });

  it('allows skipping forward when intermediate event arrives late', () => {
    expect(service.evaluate('QUEUED', 'DELIVERED')).toMatchObject({
      shouldApply: true,
      nextStatus: 'DELIVERED',
      outcome: 'APPLIED',
    });
    expect(service.evaluate('QUEUED', 'READ')).toMatchObject({
      shouldApply: true,
      nextStatus: 'READ',
      outcome: 'APPLIED',
    });
  });

  it('rejects backward transitions (out-of-order events)', () => {
    expect(service.evaluate('READ', 'SENT')).toMatchObject({
      shouldApply: false,
      nextStatus: 'READ',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
    expect(service.evaluate('READ', 'DELIVERED')).toMatchObject({
      shouldApply: false,
      nextStatus: 'READ',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
    expect(service.evaluate('DELIVERED', 'SENT')).toMatchObject({
      shouldApply: false,
      nextStatus: 'DELIVERED',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
  });

  it('treats same status with a new eventId as NO_OP_SAME_STATUS', () => {
    expect(service.evaluate('DELIVERED', 'DELIVERED')).toMatchObject({
      shouldApply: false,
      nextStatus: 'DELIVERED',
      outcome: 'NO_OP_SAME_STATUS',
    });
  });

  it('allows FAILED from QUEUED or SENT, but prevents FAILED from regressing DELIVERED or READ', () => {
    expect(service.evaluate('QUEUED', 'FAILED')).toMatchObject({
      shouldApply: true,
      nextStatus: 'FAILED',
      outcome: 'APPLIED',
    });
    expect(service.evaluate('SENT', 'FAILED')).toMatchObject({
      shouldApply: true,
      nextStatus: 'FAILED',
      outcome: 'APPLIED',
    });
    expect(service.evaluate('DELIVERED', 'FAILED')).toMatchObject({
      shouldApply: false,
      nextStatus: 'DELIVERED',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
    expect(service.evaluate('READ', 'FAILED')).toMatchObject({
      shouldApply: false,
      nextStatus: 'READ',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
  });

  it('treats FAILED as terminal and blocks late SENT/DELIVERED/READ events', () => {
    expect(service.evaluate('FAILED', 'SENT')).toMatchObject({
      shouldApply: false,
      nextStatus: 'FAILED',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
    expect(service.evaluate('FAILED', 'DELIVERED')).toMatchObject({
      shouldApply: false,
      nextStatus: 'FAILED',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
    expect(service.evaluate('FAILED', 'READ')).toMatchObject({
      shouldApply: false,
      nextStatus: 'FAILED',
      outcome: 'IGNORED_OUT_OF_ORDER',
    });
  });
});
