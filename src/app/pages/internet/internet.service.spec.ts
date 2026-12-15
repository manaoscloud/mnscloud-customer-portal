import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../services/api.service';
import { makeDiagnose } from './internet-diagnose.fixture';
import { makeUsage, makeUsageDayPoints } from './internet-usage.fixture';
import { InternetService } from './internet.service';

describe('InternetService', () => {
  const apiGet = vi.fn();

  beforeEach(() => {
    apiGet.mockReset();
    TestBed.configureTestingModule({
      providers: [InternetService, { provide: ApiService, useValue: { get: apiGet } }],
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
});
