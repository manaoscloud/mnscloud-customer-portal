import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PortalI18nService, type PortalLanguage } from '../../core/i18n/portal-i18n.service';
import { ApiService } from '../../services/api.service';
import { HelpService } from './help.service';

describe('HelpService', () => {
  const apiGet = vi.fn();
  const language = signal<PortalLanguage>('pt-BR');

  beforeEach(() => {
    apiGet.mockReset();
    language.set('pt-BR');
    TestBed.configureTestingModule({
      providers: [
        HelpService,
        { provide: ApiService, useValue: { get: apiGet } },
        { provide: PortalI18nService, useValue: { language } },
      ],
    });
  });

  it('requests the article using the current portal language by default and unwraps item', async () => {
    apiGet.mockResolvedValue({
      data: {
        item: {
          slug: 'internet-status',
          locale: 'pt-BR',
          title: 'Status da internet',
          body: 'Linha 1\nLinha 2',
          audience: 'customer-portal',
          module: 'isp',
        },
      },
    });
    const service = TestBed.inject(HelpService);

    const article = await service.getArticle('internet-status');

    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/help/internet-status?locale=pt-BR');
    expect(article).toEqual({
      slug: 'internet-status',
      locale: 'pt-BR',
      title: 'Status da internet',
      body: 'Linha 1\nLinha 2',
      audience: 'customer-portal',
      module: 'isp',
      updatedAt: null,
    });
  });

  it('normalizes PascalCase payloads and supports an explicit locale', async () => {
    apiGet.mockResolvedValue({
      data: {
        SkaSlug: 'pay-invoice',
        SkaLocale: 'es-ES',
        SkaTitle: 'Pagar factura',
        SkaBody: 'Paso 1\nPaso 2',
        SkaAudience: 'customer-portal',
        SkaModule: 'isp',
        SkaDateUpdated: '2027-01-01T10:00:00Z',
      },
    });
    const service = TestBed.inject(HelpService);

    const article = await service.getArticle('pay-invoice', 'es-ES');

    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/help/pay-invoice?locale=es-ES');
    expect(article.title).toBe('Pagar factura');
    expect(article.body).toBe('Paso 1\nPaso 2');
    expect(article.updatedAt).toBe('2027-01-01T10:00:00Z');
  });

  it('throws when the article payload is missing title or body', async () => {
    apiGet.mockResolvedValue({ data: { item: { slug: 'internet-status' } } });
    const service = TestBed.inject(HelpService);

    await expect(service.getArticle('internet-status')).rejects.toThrow(
      'Help article payload is invalid.',
    );
  });
});
