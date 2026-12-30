import { Injectable, inject } from '@angular/core';
import { RuntimeConfigService } from '../../core/runtime/runtime-config.service';
import type { ApiEnvelope } from '../../models/session.model';
import { ApiError, ApiService } from '../../services/api.service';
import {
  type CustomerPortalIspCreateRequestBody,
  type CustomerPortalIspCreateRequestResult,
  type CustomerPortalIspCreateSpeedTestBody,
  type CustomerPortalIspDiagnose,
  type CustomerPortalIspSpeedTestHistory,
  type CustomerPortalIspSpeedTestResult,
  type CustomerPortalIspSpeedTestUploadResult,
  type CustomerPortalIspSubscriptionRequest,
  type CustomerPortalIspUsage,
  type CustomerPortalIspUsageGranularity,
  type CustomerPortalIspWorkOrder,
  SPEED_TEST_DOWNLOAD_BYTES,
  SPEED_TEST_HISTORY_LIMIT,
  normalizeSpeedTestResult,
} from './internet.model';

@Injectable({ providedIn: 'root' })
export class InternetService {
  private readonly api = inject(ApiService);
  private readonly runtime = inject(RuntimeConfigService);

  async diagnose(uuid: string): Promise<CustomerPortalIspDiagnose> {
    const response = await this.api.get<
      ApiEnvelope<CustomerPortalIspDiagnose | { item: CustomerPortalIspDiagnose }>
    >(`customer-portal/isp/subscriptions/${uuid}/diagnose`);
    return this.unwrapItem(response.data);
  }

  async usage(
    uuid: string,
    granularity: CustomerPortalIspUsageGranularity = 'month',
    month?: string,
  ): Promise<CustomerPortalIspUsage> {
    const params = new URLSearchParams({ granularity });
    if (month) {
      params.set('month', month);
    }
    const response = await this.api.get<
      ApiEnvelope<CustomerPortalIspUsage | { item: CustomerPortalIspUsage }>
    >(`customer-portal/isp/subscriptions/${uuid}/usage?${params.toString()}`);
    return this.unwrapItem(response.data);
  }

  async listRequests(uuid: string): Promise<CustomerPortalIspSubscriptionRequest[]> {
    const response = await this.api.get<
      ApiEnvelope<
        CustomerPortalIspSubscriptionRequest[] | { items: CustomerPortalIspSubscriptionRequest[] }
      >
    >(`customer-portal/isp/subscriptions/${uuid}/requests`);
    return this.unwrapItems(response.data);
  }

  async createRequest(
    uuid: string,
    body: CustomerPortalIspCreateRequestBody,
  ): Promise<CustomerPortalIspCreateRequestResult> {
    const response = await this.api.post<
      ApiEnvelope<
        CustomerPortalIspCreateRequestResult | { item: CustomerPortalIspCreateRequestResult }
      >
    >(`customer-portal/isp/subscriptions/${uuid}/requests`, body);
    return this.unwrapItem(response.data);
  }

  async listWorkOrders(uuid: string): Promise<CustomerPortalIspWorkOrder[]> {
    const response = await this.api.get<
      ApiEnvelope<CustomerPortalIspWorkOrder[] | { items: CustomerPortalIspWorkOrder[] }>
    >(`customer-portal/isp/subscriptions/${uuid}/work-orders`);
    return this.unwrapItems(response.data);
  }

  async listSpeedTests(uuid: string): Promise<CustomerPortalIspSpeedTestHistory> {
    const response = await this.api.get<
      ApiEnvelope<
        | CustomerPortalIspSpeedTestResult[]
        | {
            items?: unknown[];
            speedTests?: unknown[];
            downloadKbps?: number | null;
            uploadKbps?: number | null;
          }
      >
    >(`customer-portal/isp/subscriptions/${uuid}/speed-tests`);
    const data = response.data;
    const rawItems = Array.isArray(data)
      ? data
      : data && typeof data === 'object'
        ? Array.isArray(data.items)
          ? data.items
          : Array.isArray(data.speedTests)
            ? data.speedTests
            : []
        : [];
    const items = rawItems
      .map((item, idx) => normalizeSpeedTestResult(item, idx))
      .filter((item): item is CustomerPortalIspSpeedTestResult => item !== null)
      .slice(0, SPEED_TEST_HISTORY_LIMIT);

    const record = data && !Array.isArray(data) ? data : null;
    return {
      items,
      downloadKbps:
        record && typeof record.downloadKbps === 'number' ? record.downloadKbps : null,
      uploadKbps: record && typeof record.uploadKbps === 'number' ? record.uploadKbps : null,
    };
  }

  async createSpeedTest(
    uuid: string,
    body: CustomerPortalIspCreateSpeedTestBody,
    signal?: AbortSignal,
  ): Promise<CustomerPortalIspSpeedTestResult> {
    const response = await this.api.post<
      ApiEnvelope<unknown | { item?: unknown }>
    >(`customer-portal/isp/subscriptions/${uuid}/speed-tests`, body, signal);
    const unwrapped = this.unwrapItem(response.data);
    return (
      normalizeSpeedTestResult(unwrapped) ?? {
        speedTestUUID: 'latest',
        latencyMs: body.latencyMs,
        jitterMs: body.jitterMs,
        downloadMbps: body.downloadMbps,
        uploadMbps: body.uploadMbps,
        downloadBytes: body.downloadBytes,
        uploadBytes: body.uploadBytes,
        durationMs: body.durationMs,
        planDownloadKbps: null,
        planUploadKbps: null,
        userAgent: body.userAgent ?? null,
        dateCreated: new Date().toISOString(),
      }
    );
  }

  async speedTestPing(uuid: string, signal?: AbortSignal): Promise<void> {
    const response = await fetch(
      this.endpointUrl(`customer-portal/isp/subscriptions/${uuid}/speed-test/ping`),
      {
        method: 'GET',
        headers: this.authHeaders(),
        cache: 'no-store',
        signal,
      },
    );
    if (!response.ok) {
      throw await this.buildFetchError(response);
    }
    await response.arrayBuffer();
  }

  async speedTestDownload(
    uuid: string,
    bytes = SPEED_TEST_DOWNLOAD_BYTES,
    signal?: AbortSignal,
    onProgress?: (loadedBytes: number, totalBytes: number) => void,
  ): Promise<{ bytes: number }> {
    const response = await fetch(
      this.endpointUrl(`customer-portal/isp/subscriptions/${uuid}/speed-test/download?bytes=${bytes}`),
      {
        method: 'GET',
        headers: this.authHeaders(),
        cache: 'no-store',
        signal,
      },
    );
    if (!response.ok) {
      throw await this.buildFetchError(response);
    }
    const contentLengthHeader = response.headers.get('content-length');
    const parsedLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;
    const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : bytes;

    if (!response.body) {
      throw new ApiError('Streaming response body is unavailable.', 500, 'STREAM_UNAVAILABLE');
    }

    const reader = response.body.getReader();
    let loadedBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          loadedBytes += value.byteLength;
          onProgress?.(loadedBytes, totalBytes);
        }
      }
    } finally {
      reader.releaseLock();
    }
    return { bytes: loadedBytes };
  }

  async speedTestUpload(
    uuid: string,
    body: Blob,
    signal?: AbortSignal,
  ): Promise<CustomerPortalIspSpeedTestUploadResult> {
    const response = await fetch(
      this.endpointUrl(`customer-portal/isp/subscriptions/${uuid}/speed-test/upload`),
      {
        method: 'POST',
        headers: {
          ...this.authHeaders(),
          'Content-Type': 'application/octet-stream',
        },
        cache: 'no-store',
        body,
        signal,
      },
    );
    if (!response.ok) {
      throw await this.buildFetchError(response);
    }
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const data =
      payload['data'] && typeof payload['data'] === 'object'
        ? (payload['data'] as Record<string, unknown>)
        : payload;
    const bytesReceived =
      typeof data['bytesReceived'] === 'number' ? data['bytesReceived'] : body.size;
    const durationMs = typeof data['durationMs'] === 'number' ? data['durationMs'] : 0;
    return { bytesReceived, durationMs };
  }

  private endpointUrl(endpoint: string): string {
    return `${this.runtime.apiBaseUrl}/${endpoint.replace(/^\/+/, '')}`;
  }

  private authHeaders(): Record<string, string> {
    try {
      const token = localStorage.getItem('mnscloud_customer_portal_jwt');
      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch {
      return {};
    }
  }

  private async buildFetchError(response: Response): Promise<ApiError> {
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const message =
      typeof payload['error'] === 'string'
        ? payload['error']
        : typeof payload['message'] === 'string'
          ? payload['message']
          : 'Request failed.';
    const code = typeof payload['code'] === 'string' ? payload['code'] : undefined;
    return new ApiError(message, response.status, code);
  }

  private unwrapItem<T>(data: T | { item?: T } | undefined): T {
    const payload = data as (T & { item?: T }) | undefined;
    if (payload && typeof payload === 'object' && 'item' in payload && payload.item !== undefined) {
      return payload.item;
    }
    return data as T;
  }

  private unwrapItems<T>(data: T[] | { items?: T[] } | undefined): T[] {
    if (Array.isArray(data)) {
      return data;
    }
    if (data && typeof data === 'object' && Array.isArray(data.items)) {
      return data.items;
    }
    return [];
  }
}
