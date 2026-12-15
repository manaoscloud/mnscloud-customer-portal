import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../services/api.service';
import type { CustomerPortalIspDiagnose } from './internet.model';
import { InternetService } from './internet.service';

const DIAGNOSE_SAMPLE: CustomerPortalIspDiagnose = {
  subscriptionUUID: 'sub-1',
  subscriptionID: "ISB000101",
  checkedAt: '2026-12-15T10:00:00Z',
  outcome: 'normal',
  serviceState: 'active',
  connection: {
    metricsAvailable: 1,
    isOnline: 1,
    lastObservedAt: '2026-12-15T09:59:00Z',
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
};

describe('InternetService', () => {
  const apiGet = vi.fn();

  beforeEach(() => {
    apiGet.mockReset();
    TestBed.configureTestingModule({
      providers: [InternetService, { provide: ApiService, useValue: { get: apiGet } }],
    });
  });

  it('calls diagnose endpoint and returns the unwrapped diagnose payload', async () => {
    apiGet.mockResolvedValue({ data: DIAGNOSE_SAMPLE });
    const service = TestBed.inject(InternetService);

    const result = await service.diagnose('sub-1');

    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/diagnose');
    expect(result).toEqual(DIAGNOSE_SAMPLE);
  });
});
