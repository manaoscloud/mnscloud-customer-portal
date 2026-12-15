import type { CustomerPortalIspDiagnose } from './internet.model';

export function makeDiagnose(
  overrides: Partial<CustomerPortalIspDiagnose> = {},
): CustomerPortalIspDiagnose {
  return {
    subscriptionUUID: 'sub-1',
    subscriptionID: 'ISB000101',
    checkedAt: '2026-12-15T10:00:00Z',
    outcome: 'normal',
    serviceState: 'active',
    connection: {
      metricsAvailable: 1,
      isOnline: 1,
      lastObservedAt: '2026-12-15T09:58:00Z',
    },
    payment: {
      blocked: 0,
      reduced: 0,
      openCharges: 0,
      overdueCharges: 0,
      oldestDueDate: null,
      billingBlockFrom: null,
    },
    trustUnlock: {
      active: 0,
      endsAt: null,
      available: 0,
    },
    suspension: {
      active: 0,
      kind: null,
      startsAt: null,
      endsAt: null,
      canEnd: 0,
    },
    outage: {
      active: 0,
      since: null,
      subject: null,
      message: null,
    },
    canOpenTicket: 1,
    ...overrides,
  };
}
