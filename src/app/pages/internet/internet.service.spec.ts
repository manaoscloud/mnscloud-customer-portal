import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiError, ApiService } from '../../services/api.service';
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

  describe('speed test endpoints', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('lists speed tests and contracted plan speeds', async () => {
      apiGet.mockResolvedValue({
        data: {
          downloadKbps: 500000,
          uploadKbps: 250000,
          items: [
            {
              speedTestUUID: 'st-1',
              latencyMs: 12.4,
              jitterMs: 1.8,
              downloadMbps: 420.5,
              uploadMbps: 210.2,
              downloadBytes: 10485760,
              uploadBytes: 8388608,
              durationMs: 2500,
              planDownloadKbps: 500000,
              planUploadKbps: 250000,
              userAgent: 'Mozilla/5.0',
              dateCreated: '2026-12-28T10:00:00Z',
            },
          ],
        },
      });
      const service = TestBed.inject(InternetService);

      const history = await service.listSpeedTests('sub-1');

      expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/speed-tests');
      expect(history.downloadKbps).toBe(500000);
      expect(history.uploadKbps).toBe(250000);
      expect(history.items).toHaveLength(1);
      expect(history.items[0].speedTestUUID).toBe('st-1');
    });

    it('creates a speed test record', async () => {
      const payload = {
        latencyMs: 10.5,
        jitterMs: 1.2,
        downloadMbps: 450,
        uploadMbps: 225,
        downloadBytes: 10485760,
        uploadBytes: 8388608,
        durationMs: 2100,
      };
      apiPost.mockResolvedValue({
        data: { item: { speedTestUUID: 'st-new', ...payload, dateCreated: '2026-12-28T10:05:00Z' } },
      });
      const service = TestBed.inject(InternetService);

      const controller = new AbortController();
      const created = await service.createSpeedTest('sub-1', payload, controller.signal);

      expect(apiPost).toHaveBeenCalledWith(
        'customer-portal/isp/subscriptions/sub-1/speed-tests',
        payload,
        controller.signal,
      );
      expect(created.speedTestUUID).toBe('st-new');
    });

    it('streams download chunks and reports progress without accumulating', async () => {
      const chunk1 = new Uint8Array(4096);
      const chunk2 = new Uint8Array(4096);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(chunk1);
          controller.enqueue(chunk2);
          controller.close();
        },
      });
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(stream, {
          status: 200,
          headers: { 'Content-Length': '8192' },
        }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const service = TestBed.inject(InternetService);
      const progressCalls: Array<[number, number]> = [];
      const result = await service.speedTestDownload(
        'sub-1',
        8192,
        undefined,
        (loaded, total) => progressCalls.push([loaded, total]),
      );

      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/customer-portal/isp/subscriptions/sub-1/speed-test/download?bytes=8192'),
        expect.objectContaining({ method: 'GET', cache: 'no-store' }),
      );
      expect(result.bytes).toBe(8192);
      expect(progressCalls).toEqual([
        [4096, 8192],
        [8192, 8192],
      ]);
    });

    it('fails explicitly without buffering when download response body is unavailable', async () => {
      const arrayBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(8));
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'Content-Length': '8' }),
        body: null,
        arrayBuffer,
      } as unknown as Response);
      vi.stubGlobal('fetch', fetchMock);

      const service = TestBed.inject(InternetService);
      await expect(service.speedTestDownload('sub-1', 8)).rejects.toMatchObject({
        code: 'STREAM_UNAVAILABLE',
      } satisfies Partial<ApiError>);
      expect(arrayBuffer).not.toHaveBeenCalled();
    });

    it('throws ApiError with status 413 when upload exceeds limit', async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'Payload too large' }), { status: 413 }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const service = TestBed.inject(InternetService);
      await expect(
        service.speedTestUpload('sub-1', new Blob([new Uint8Array(16)])),
      ).rejects.toMatchObject({ status: 413 } satisfies Partial<ApiError>);
    });
  });
});
