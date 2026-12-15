import { Injectable, inject } from '@angular/core';
import type { ApiEnvelope } from '../../models/session.model';
import { ApiService } from '../../services/api.service';
import type {
  CustomerPortalIspDiagnose,
  CustomerPortalIspUsage,
  CustomerPortalIspUsageGranularity,
} from './internet.model';

@Injectable({ providedIn: 'root' })
export class InternetService {
  private readonly api = inject(ApiService);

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

  private unwrapItem<T>(data: T | { item?: T } | undefined): T {
    const payload = data as (T & { item?: T }) | undefined;
    if (payload && typeof payload === 'object' && 'item' in payload && payload.item !== undefined) {
      return payload.item;
    }
    return data as T;
  }
}
