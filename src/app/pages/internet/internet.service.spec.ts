import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../services/api.service';
import { makeDiagnose } from './internet-diagnose.fixture';
import { makeUsage, makeUsageDayPoints } from './internet-usage.fixture';
import { InternetService } from './internet.service';

describe('InternetService', () => {
  const apiGet = vi.fn();
  const apiPost = vi.fn();

  beforeEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
    TestBed.configureTestingModule({
      providers: [
        InternetService,
        { provide: ApiService, useValue: { get: apiGet, post: apiPost } },
      ],
    });
  });

  it('calls diagnose endpoint and returns the unwrapped diagnose payload', async () => {
    const sample = makeDiagnose();
    apiGet.mockResolvedValue({ data: sample });
    const service = TestBed.inject(InternetService);

    const result = await service.diagnose('sub-1');

    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/diagnose');
    expect(result).toEqual(sample);
  });

  it.each([
    {
      name: 'default month granularity',
      granularity: undefined,
      month: undefined,
      expectedPath: 'customer-portal/isp/subscriptions/sub-1/usage?granularity=month',
      wrapped: false,
      sample: makeUsage(),
    },
    {
      name: 'day granularity with month and item wrapper',
      granularity: 'day' as const,
      month: '2026-12',
      expectedPath: 'customer-portal/isp/subscriptions/sub-1/usage?granularity=day&month=2026-12',
      wrapped: true,
      sample: makeUsage({
        granularity: 'day',
        month: '2026-12',
        estimated: 1,
        points: makeUsageDayPoints(),
      }),
    },
  ])('calls usage endpoint for $name', async ({ granularity, month, expectedPath, wrapped, sample }) => {
    apiGet.mockResolvedValue({ data: wrapped ? { item: sample } : sample });
    const service = TestBed.inject(InternetService);

    const result = await service.usage('sub-1', granularity, month);

    expect(apiGet).toHaveBeenCalledWith(expectedPath);
    expect(result).toEqual(sample);
  });

  it('lists subscription requests from items envelope or raw array', async () => {
    const sample = [
      {
        requestUUID: 'req-1',
        kind: 'address',
        status: 'pending',
        protocolCode: '20261215-0001',
        requested: { street: 'Rua Nova', number: '42', district: 'Centro', city: 'SP', state: 'SP', zip: '01001000' },
        decisionNote: null,
        dateCreated: '2026-12-15T10:00:00Z',
        dateDecided: null,
      },
    ];
    apiGet.mockResolvedValueOnce({ data: { items: sample } }).mockResolvedValueOnce({ data: sample });
    const service = TestBed.inject(InternetService);

    expect(await service.listRequests('sub-1')).toEqual(sample);
    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/requests');
    expect(await service.listRequests('sub-1')).toEqual(sample);
  });

  it('creates an address or contact request and unwraps the created item', async () => {
    const created = {
      requestUUID: 'req-2',
      kind: 'contact',
      status: 'pending',
      protocolCode: '20261215-0002',
      workOrderUUID: null,
      dateCreated: '2026-12-15T11:00:00Z',
    };
    apiPost.mockResolvedValueOnce({ data: { item: created } }).mockResolvedValueOnce({ data: created });
    const service = TestBed.inject(InternetService);

    const body = { kind: 'contact' as const, contact: { email: 'user@example.com' } };
    const first = await service.createRequest('sub-1', body);
    expect(apiPost).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/requests', body);
    expect(first).toEqual(created);

    const second = await service.createRequest('sub-1', body);
    expect(second).toEqual(created);
  });

  it('lists subscription work orders from items envelope or raw array', async () => {
    const sample = [
      {
        workOrderUUID: 'wo-1',
        kind: 'ADDRESS_CHANGE',
        status: 'OPEN',
        scheduledAt: null,
        dateCreated: '2026-12-15T10:00:00Z',
      },
    ];
    apiGet.mockResolvedValueOnce({ data: { items: sample } }).mockResolvedValueOnce({ data: sample });
    const service = TestBed.inject(InternetService);

    expect(await service.listWorkOrders('sub-1')).toEqual(sample);
    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/work-orders');
    expect(await service.listWorkOrders('sub-1')).toEqual(sample);
  });
});
