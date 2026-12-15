import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../services/api.service';
import { makeDiagnose } from './internet-diagnose.fixture';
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
});
