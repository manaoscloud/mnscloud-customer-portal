import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type {
  OauthConsentDecision,
  OauthConsentDecisionResult,
  OauthConsentRequest,
  OauthGrantPage,
  OauthGrantRevokeResult,
} from './oauth.model';

@Injectable({ providedIn: 'root' })
export class OauthService {
  private readonly api = inject(ApiService);

  async getConsentRequest(request: string): Promise<OauthConsentRequest> {
    const query = new URLSearchParams({ request });
    const res = await this.api.get<ApiEnvelope<OauthConsentRequest>>(
      `customer-portal/oauth/consent?${query}`,
    );
    return res.data;
  }

  async decideConsent(
    request: string,
    approve: boolean,
    write = false,
  ): Promise<OauthConsentDecisionResult> {
    const body: OauthConsentDecision = { request, approve, write };
    const res = await this.api.post<ApiEnvelope<OauthConsentDecisionResult>>(
      'customer-portal/oauth/consent',
      body,
    );
    return res.data;
  }

  async listGrants(limit = 20, offset = 0): Promise<OauthGrantPage> {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    const res = await this.api.get<ApiEnvelope<OauthGrantPage>>(
      `customer-portal/oauth/grants?${query}`,
    );
    return res.data ?? { items: [], total: 0, limit, offset };
  }

  async revokeGrant(uuid: string): Promise<OauthGrantRevokeResult> {
    const res = await this.api.delete<ApiEnvelope<OauthGrantRevokeResult>>(
      `customer-portal/oauth/grants/${encodeURIComponent(uuid)}`,
    );
    return res.data;
  }
}
