import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { ActivatedRoute } from '@angular/router';
import en from '../../../../public/i18n/en-US.json';
import { ApiError } from '../../services/api.service';
import { WebsiteEditorPageComponent } from './website-editor-page.component';
import { WebsiteService } from './website.service';
import type { WebsiteContentResponse } from './website.model';

const CONTENT = {
  version: 1,
  theme: { primaryColor: '#112233', accentColor: '#445566' },
  contact: {},
  social: [],
  locales: {
    'pt-BR': {
      seo: { title: 'Título', description: 'Descrição' },
      hero: {
        eyebrow: '',
        title: 'Bem-vindo',
        text: '',
        primaryCta: { label: 'Conheça', href: 'https://example.com/saiba' },
        secondaryCta: { label: '', href: '' },
      },
      sections: [],
      footer: { text: '' },
      legal: { privacy: '', terms: '' },
    },
  },
};

const RESPONSE: WebsiteContentResponse = {
  uuid: 'site-1',
  name: 'Loja exemplo',
  segment: 'retail',
  defaultLocale: 'pt-BR',
  locales: ['pt-BR'],
  revision: 7,
  status: 'published',
  content: CONTENT,
};

describe('WebsiteEditorPageComponent', () => {
  const getContent = vi.fn();
  const saveContent = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getContent.mockResolvedValue({ data: { item: RESPONSE } });
    saveContent.mockResolvedValue({ data: { item: { revision: 8 } } });
    TestBed.configureTestingModule({
      imports: [
        WebsiteEditorPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: {
            availableLangs: ['en-US'],
            defaultLang: 'en-US',
          },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: WebsiteService, useValue: { getContent, saveContent } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'site-1' } } },
        },
      ],
    });
  });

  it('loads the draft content', async () => {
    const fixture = TestBed.createComponent(WebsiteEditorPageComponent);
    await fixture.componentInstance.load();

    expect(getContent).toHaveBeenCalledWith('site-1');
    expect(fixture.componentInstance.data()?.name).toBe('Loja exemplo');
    expect(fixture.componentInstance.content.locales['pt-BR'].hero?.title).toBe('Bem-vindo');
    fixture.destroy();
  });

  it('saves the revision and content with href and without integrations', async () => {
    const fixture = TestBed.createComponent(WebsiteEditorPageComponent);
    const page = fixture.componentInstance;
    await page.load();
    (page.content as typeof page.content & { integrations?: unknown }).integrations = { chat: true };
    page.touch();

    await page.save();

    expect(saveContent).toHaveBeenCalledWith(
      'site-1',
      7,
      expect.objectContaining({
        locales: expect.objectContaining({
          'pt-BR': expect.objectContaining({
            hero: expect.objectContaining({
              primaryCta: { label: 'Conheça', href: 'https://example.com/saiba' },
            }),
          }),
        }),
      }),
    );
    expect(saveContent.mock.calls[0][2]).not.toHaveProperty('integrations');
    fixture.destroy();
  });

  it('shows a field error and switches to its locale', async () => {
    const fixture = TestBed.createComponent(WebsiteEditorPageComponent);
    const page = fixture.componentInstance;
    await page.load();
    saveContent.mockRejectedValueOnce(
      // Real API shape: `fields` keeps the request key, `path` names the exact content key.
      new ApiError('Title is required', 400, 'VALIDATION_FAILED', ['content'], 'content.locales.pt-BR.hero.title'),
    );
    page.touch();
    await page.save();
    fixture.detectChanges();

    expect(page.activeLocale()).toBe('pt-BR');
    expect(page.errorFor('content.locales.pt-BR.hero.title')).toBe('Title is required');
    expect(fixture.nativeElement.textContent).toContain('Title is required');
    expect(fixture.nativeElement.querySelectorAll('.field-error').length).toBe(1);
    fixture.destroy();
  });

  it('reloads the draft after a revision conflict', async () => {
    const fixture = TestBed.createComponent(WebsiteEditorPageComponent);
    const page = fixture.componentInstance;
    await page.load();
    getContent.mockClear();
    saveContent.mockRejectedValueOnce(new ApiError('WEBSITE_REVISION_CONFLICT', 409, 'WEBSITE_REVISION_CONFLICT'));
    page.touch();
    await page.save();

    expect(getContent).toHaveBeenCalledTimes(1);
    expect(page.error()).toBe('website.editor.conflict');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('The website changed.');
    fixture.destroy();
  });

  it('creates a unique valid id when adding a section', async () => {
    const fixture = TestBed.createComponent(WebsiteEditorPageComponent);
    const page = fixture.componentInstance;
    await page.load();
    const locale = page.content.locales['pt-BR'];

    page.addSection(locale);
    page.addSection(locale);
    const ids = locale.sections?.map((section) => section.id) ?? [];

    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((id) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(id))).toBe(true);
    fixture.destroy();
  });
});
