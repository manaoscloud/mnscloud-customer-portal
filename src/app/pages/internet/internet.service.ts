import { Injectable, inject } from '@angular/core';
import type { ApiEnvelope } from '../../models/session.model';
import { ApiService } from '../../services/api.service';
import type { CustomerPortalIspDiagnose } from './internet.model';

@Injectable({ providedIn: 'root' })
export class InternetService {
  private readonly api = inject(ApiService);

  async diagnose(uuid: string): Promise<CustomerPortalIspDiagnose> {
    const response = await this.api.get<
      ApiEnvelope<CustomerPortalIspDiagnose | { item: CustomerPortalIspDiagnose }>
    >(`customer-portal/isp/subscriptions/${uuid}/diagnose`);
    const payload = response.data as
      | (CustomerPortalIspDiagnose & { item?: CustomerPortalIspDiagnose })
      | undefined;
    if (payload && 'item' in payload && payload.item) {
      return payload.item;
    }
    return response.data as CustomerPortalIspDiagnose;
  }
}
