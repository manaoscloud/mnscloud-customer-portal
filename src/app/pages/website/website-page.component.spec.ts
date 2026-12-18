import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ActivatedRoute } from '@angular/router';
import { ApiError } from '../../services/api.service';
import { PageEvent } from '@angular/material/paginator';
import { WebsitePageComponent } from './website-page.component';
import { WebsiteService } from './website.service';
import type { WebsiteSite } from './website.model';

const SITE: WebsiteSite = {
  uuid: 'site-1', name: 'Loja exemplo', status: 'published', segment: 'retail',
  defaultLocale: 'pt-BR', locales: ['pt-BR'], automaticDomain: 'https://site.example.com',
  customDomain: null, publishedVersion: 3, publishedAt: '2026-12-16T10:00:00Z',
  hasUnpublishedChanges: true, revision: 7, dnsState: 'published', canPublish: true,
  canReadLeads: false, canEdit: false,
};

const LEAD_SITE: WebsiteSite = { ...SITE, canReadLeads: true };

describe('WebsitePageComponent', () => {
  const list = vi.fn();
  const get = vi.fn();
  const publish = vi.fn();
  const unpublish = vi.fn();
  const leads = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    list.mockResolvedValue({ data: { items: [SITE] } });
    get.mockResolvedValue({ data: { item: SITE } });
    publish.mockResolvedValue({ data: { item: SITE } });
    unpublish.mockResolvedValue({ data: { item: SITE } });
    leads.mockResolvedValue({ data: { items: [], total: 0 } });
    TestBed.configureTestingModule({
      imports: [WebsitePageComponent, TranslocoTestingModule.forRoot({
        langs: { 'en-US': en }, translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' }, preloadLangs: true,
      })],
      providers: [
        { provide: WebsiteService, useValue: { list, get, publish, unpublish, leads } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {} } } },
      ],
    });
  });

  it('renders the site and hides leads when the capability is absent', async () => {
    const fixture = TestBed.createComponent(WebsitePageComponent);
    await fixture.componentInstance.load();
    await fixture.componentInstance.select(SITE);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loja exemplo');
    expect(fixture.nativeElement.textContent).toContain('Publish');
    expect(fixture.nativeElement.textContent).not.toContain('Load leads');
  });

  it('hides the content editor action without edit capability', async () => {
    const fixture = TestBed.createComponent(WebsitePageComponent);
    await fixture.componentInstance.select(SITE);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Edit content');
    fixture.destroy();
  });

  it('shows the content editor action with edit capability', async () => {
    const fixture = TestBed.createComponent(WebsitePageComponent);
    const editableSite = { ...SITE, canEdit: true };
    get.mockResolvedValueOnce({ data: { item: editableSite } });
    await fixture.componentInstance.select(editableSite);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Edit content');
    expect(fixture.nativeElement.querySelector('a[href="/website/site-1/edit"]')).not.toBeNull();
    fixture.destroy();
  });

  it('publishes with the current revision after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(WebsitePageComponent);
    await fixture.componentInstance.publish(SITE);
    expect(publish).toHaveBeenCalledWith('site-1', 7);
  });

  it('keeps distinct revision and suspended messages after refreshing on 409', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(WebsitePageComponent);
    const page = fixture.componentInstance;

    publish.mockRejectedValueOnce(new ApiError('WEBSITE_REVISION_CONFLICT', 409, 'WEBSITE_REVISION_CONFLICT'));
    await page.publish(SITE);
    expect(page.notice()).toBe('website.revisionConflict');

    publish.mockRejectedValueOnce(new ApiError('WEBSITE_SUSPENDED', 409, 'WEBSITE_SUSPENDED'));
    await page.publish(SITE);
    expect(page.notice()).toBe('website.suspended');
    expect(list).toHaveBeenCalled();
    fixture.destroy();
  });

  it('paginates leads using the response total and the new offset', async () => {
    const fixture = TestBed.createComponent(WebsitePageComponent);
    const page = fixture.componentInstance;
    leads.mockResolvedValue({ data: { items: [{ uuid: 'lead-1', name: 'Ana', email: 'ana@example.com', status: 'new', createdAt: '2026-12-17T10:00:00Z' }], total: 41 } });

    await page.select(LEAD_SITE);
    await page.loadLeads(LEAD_SITE);
    expect(leads).toHaveBeenLastCalledWith('site-1', 20, 0);
    expect(page.leadsTotal()).toBe(41);

    await page.pageLeads(LEAD_SITE, { previousPageIndex: 0, pageIndex: 1, pageSize: 20, length: 41 } as PageEvent);
    expect(leads).toHaveBeenLastCalledWith('site-1', 20, 20);
    expect(page.leadsOffset()).toBe(20);
    fixture.destroy();
  });
});
