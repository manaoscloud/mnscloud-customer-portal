import { Injectable, inject } from '@angular/core';
import { PortalI18nService, type PortalLanguage } from '../../core/i18n/portal-i18n.service';
import type { ApiEnvelope } from '../../models/session.model';
import { ApiService } from '../../services/api.service';
import { type HelpArticle, normalizeHelpArticle } from './help.model';

@Injectable({ providedIn: 'root' })
export class HelpService {
  private readonly api = inject(ApiService);
  private readonly i18n = inject(PortalI18nService);

  async getArticle(
    slug: string,
    locale: PortalLanguage = this.i18n.language(),
  ): Promise<HelpArticle> {
    const cleanSlug = slug.trim();
    const response = await this.api.get<ApiEnvelope<unknown>>(
      `customer-portal/isp/help/${encodeURIComponent(cleanSlug)}?locale=${encodeURIComponent(locale)}`,
    );
    const payload = this.unwrapItem(response.data);
    const article = normalizeHelpArticle(payload, cleanSlug, locale);
    if (!article) {
      throw new Error('Help article payload is invalid.');
    }
    return article;
  }

  private unwrapItem(data: unknown): unknown {
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const record = data as Record<string, unknown>;
      if (record['item'] !== undefined) return record['item'];
      if (record['article'] !== undefined) return record['article'];
    }
    return data;
  }
}
