import { Injectable, inject } from '@angular/core';
import type { ApiEnvelope } from '../../models/session.model';
import { ApiService } from '../../services/api.service';
import {
  type IspSignupAddress,
  type IspSignupContract,
  type IspSignupCoverageResult,
  type IspSignupMode,
  type IspSignupPlan,
  type IspSignupResult,
  type PortalIspSignupRequest,
  type PublicIspSignupRequest,
  type PublicIspSignupResult,
  normalizeSignupContract,
  normalizeSignupCoverage,
  normalizeSignupPlan,
  normalizeSignupResult,
} from './isp-signup.model';

@Injectable({ providedIn: 'root' })
export class IspSignupService {
  private readonly api = inject(ApiService);

  async listPlans(mode: IspSignupMode): Promise<IspSignupPlan[]> {
    const endpoint =
      mode === 'portal' ? 'customer-portal/isp/signup/plans' : 'public/isp/plans';
    const response = await this.api.get<
      ApiEnvelope<unknown[] | { items?: unknown[] }> | { items?: unknown[] }
    >(endpoint);
    const data = 'data' in response ? response.data : response;
    let rawItems: unknown[] = [];
    if (Array.isArray(data)) {
      rawItems = data;
    } else if (data && typeof data === 'object' && Array.isArray(data.items)) {
      rawItems = data.items;
    }
    return rawItems
      .map((item) => normalizeSignupPlan(item))
      .filter((plan): plan is IspSignupPlan => plan !== null);
  }

  async checkCoverage(
    mode: IspSignupMode,
    address: IspSignupAddress,
    planUUID: string,
  ): Promise<IspSignupCoverageResult> {
    const endpoint =
      mode === 'portal' ? 'customer-portal/isp/signup/coverage' : 'public/isp/coverage';
    const response = await this.api.post<ApiEnvelope<unknown> | Record<string, unknown>>(
      endpoint,
      { planUUID, address },
    );
    const unwrapped = this.unwrapItem(response);
    return normalizeSignupCoverage(unwrapped);
  }

  async getPlanContract(mode: IspSignupMode, planUUID: string): Promise<IspSignupContract> {
    const endpoint =
      mode === 'portal'
        ? `customer-portal/isp/signup/plans/${planUUID}/contract`
        : `public/isp/plans/${planUUID}/contract`;
    const response = await this.api.get<ApiEnvelope<unknown> | Record<string, unknown>>(endpoint);
    const unwrapped = this.unwrapItem(response);
    const contract = normalizeSignupContract(unwrapped);
    if (!contract) {
      throw new Error('Contract template is empty');
    }
    return contract;
  }

  async submitPortalSignup(
    body: PortalIspSignupRequest,
    idempotencyKey: string,
  ): Promise<IspSignupResult> {
    const response = await this.api.post<ApiEnvelope<unknown> | Record<string, unknown>>(
      'customer-portal/isp/signup',
      body,
      undefined,
      { 'Idempotency-Key': idempotencyKey },
    );
    return normalizeSignupResult(this.unwrapItem(response));
  }

  async submitPublicSignup(
    body: PublicIspSignupRequest,
    idempotencyKey: string,
  ): Promise<PublicIspSignupResult> {
    const response = await this.api.post<ApiEnvelope<unknown> | Record<string, unknown>>(
      'public/isp/signup',
      body,
      undefined,
      { 'Idempotency-Key': idempotencyKey },
    );
    const item = this.unwrapItem(response);
    const state =
      item && typeof item === 'object' && typeof (item as Record<string, unknown>)['state'] === 'string'
        ? String((item as Record<string, unknown>)['state'])
        : 'received';
    return { state };
  }

  private unwrapItem(response: unknown): unknown {
    if (!response || typeof response !== 'object') return response;
    const rec = response as Record<string, unknown>;
    const inner = 'data' in rec ? rec['data'] : rec;
    if (inner && typeof inner === 'object' && 'item' in (inner as Record<string, unknown>)) {
      return (inner as Record<string, unknown>)['item'];
    }
    return inner;
  }
}
