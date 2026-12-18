import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { WebsiteContent, WebsiteContentResponse, WebsiteLead, WebsiteSite } from './website.model';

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

  getContent(uuid: string) {
    return this.api.get<ApiEnvelope<{ item: WebsiteContentResponse }>>(
      `customer-portal/website/sites/${encodeURIComponent(uuid)}/content`,
    );
  }

  saveContent(uuid: string, revision: number, content: WebsiteContent) {
    return this.api.put<ApiEnvelope<{ item: WebsiteSite }>>(
      `customer-portal/website/sites/${encodeURIComponent(uuid)}/content`,
      { revision, content: withoutIntegrations(content) },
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

function withoutIntegrations(content: WebsiteContent): WebsiteContent {
  const copy = JSON.parse(JSON.stringify(content)) as WebsiteContent & { integrations?: unknown };
  delete copy.integrations;
  return copy;
}
