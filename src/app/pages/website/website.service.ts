import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { WebsiteLead, WebsiteSite } from './website.model';

type Page<T> = { items: T[]; total?: number };

@Injectable({ providedIn: 'root' })
export class WebsiteService {
  private readonly api = inject(ApiService);

  list(limit = 50, offset = 0) {
    return this.api.get<ApiEnvelope<Page<WebsiteSite>>>(
      `customer-portal/website/sites?limit=${limit}&offset=${offset}`,
    );
  }

  get(uuid: string) {
    return this.api.get<ApiEnvelope<{ item: WebsiteSite }>>(
      `customer-portal/website/sites/${encodeURIComponent(uuid)}`,
    );
  }

  publish(uuid: string, revision: number) {
    return this.api.post<ApiEnvelope<{ item: WebsiteSite }>>(
      `customer-portal/website/sites/${encodeURIComponent(uuid)}/publish`,
      { revision },
    );
  }

  unpublish(uuid: string, revision: number) {
    return this.api.post<ApiEnvelope<{ item: WebsiteSite }>>(
      `customer-portal/website/sites/${encodeURIComponent(uuid)}/unpublish`,
      { revision },
    );
  }

  leads(uuid: string, limit = 20, offset = 0) {
    return this.api.get<ApiEnvelope<Page<WebsiteLead>>>(
      `customer-portal/website/sites/${encodeURIComponent(uuid)}/leads?limit=${limit}&offset=${offset}`,
    );
  }
}
