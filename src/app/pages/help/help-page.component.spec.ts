import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import { PortalI18nService, type PortalLanguage } from '../../core/i18n/portal-i18n.service';
import { ApiError } from '../../services/api.service';
import { HelpPageComponent } from './help-page.component';
import { HelpService } from './help.service';

describe('HelpPageComponent', () => {
  const paramMap$ = new BehaviorSubject(convertToParamMap({ slug: 'internet-status' }));
  const language = signal<PortalLanguage>('en-US');
  const getArticle = vi.fn();

  beforeEach(() => {
    paramMap$.next(convertToParamMap({ slug: 'internet-status' }));
    language.set('en-US');
    getArticle.mockReset();

    TestBed.configureTestingModule({
      imports: [
        HelpPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        { provide: PortalI18nService, useValue: { language } },
        { provide: HelpService, useValue: { getArticle } },
      ],
    });
  });

  it('loads the article for the route slug and language and renders body as plain text', async () => {
    getArticle.mockResolvedValue({
      slug: 'internet-status',
      locale: 'en-US',
      title: 'Connection status',
      body: 'Line 1\n<b>not bold</b>',
      audience: 'customer-portal',
      module: 'isp',
      updatedAt: null,
    });

    const fixture = TestBed.createComponent(HelpPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getArticle).toHaveBeenCalledWith('internet-status', 'en-US');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Connection status');
    const bodyEl = el.querySelector('[data-testid="help-article-body"]') as HTMLElement;
    expect(bodyEl.textContent).toBe('Line 1\n<b>not bold</b>');
    expect(bodyEl.querySelector('b')).toBeNull();
    const backLink = el.querySelector('a[href="/internet"]');
    expect(backLink).not.toBeNull();
  });

  it('reloads the article when the portal language changes', async () => {
    getArticle
      .mockResolvedValueOnce({
        slug: 'internet-status',
        locale: 'en-US',
        title: 'Connection status',
        body: 'English body',
        audience: 'customer-portal',
        module: 'isp',
        updatedAt: null,
      })
      .mockResolvedValueOnce({
        slug: 'internet-status',
        locale: 'pt-BR',
        title: 'Status da conexão',
        body: 'Texto em português',
        audience: 'customer-portal',
        module: 'isp',
        updatedAt: null,
      });

    const fixture = TestBed.createComponent(HelpPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    language.set('pt-BR');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getArticle).toHaveBeenNthCalledWith(1, 'internet-status', 'en-US');
    expect(getArticle).toHaveBeenNthCalledWith(2, 'internet-status', 'pt-BR');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Status da conexão');
  });

  it('shows not-found and unavailable messages for 404 and 403 responses', async () => {
    getArticle.mockRejectedValueOnce(new ApiError('Not found', 404));
    const fixture = TestBed.createComponent(HelpPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(en['help.notFound']);

    getArticle.mockRejectedValueOnce(new ApiError('Forbidden', 403));
    paramMap$.next(convertToParamMap({ slug: 'pay-invoice' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(en['help.unavailable']);
  });
});
