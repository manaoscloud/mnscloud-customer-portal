import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ApiError } from '../../services/api.service';
import { WebsiteService } from './website.service';
import type { WebsiteContent, WebsiteContentItem, WebsiteContentPage, WebsiteContentPromotion, WebsiteContentResponse, WebsiteContentSection, WebsiteLocaleContent } from './website.model';

const SOCIAL_NETWORKS = ['instagram', 'facebook', 'linkedin', 'youtube', 'x', 'tiktok', 'whatsapp'] as const;
const PAGE_KEYS = ['services', 'fleet', 'about', 'contact', 'ethics', 'careers'];
const emptyLocale = (): WebsiteLocaleContent => ({
  seo: { title: '', description: '' },
  hero: { eyebrow: '', title: '', text: '', primaryCta: { label: '', href: '' }, secondaryCta: { label: '', href: '' } },
  sections: [], footer: { text: '' }, legal: { privacy: '', terms: '' },
});
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

@Component({
  selector: 'mcp-website-editor-page',
  imports: [FormsModule, MatButtonModule, MatIconModule, RouterLink, TranslocoPipe],
  templateUrl: './website-editor-page.component.html',
  styleUrl: './website-editor-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebsiteEditorPageComponent {
  private readonly service = inject(WebsiteService);
  private readonly route = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);
  readonly data = signal<WebsiteContentResponse | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);
  readonly validationMessage = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});
  readonly activeLocale = signal('');
  readonly dirty = signal(false);
  content: WebsiteContent = { version: 1, theme: {}, contact: {}, social: [], locales: {} };

  constructor() { void this.load(); }
  get uuid(): string { return this.route.snapshot.paramMap.get('uuid') ?? ''; }
  localeContent(): WebsiteLocaleContent | null { return this.content.locales[this.activeLocale()] ?? null; }
  socialNetworks(): readonly string[] { return SOCIAL_NETWORKS; }
  pageKeys(): string[] { return PAGE_KEYS; }
  pageLabel(key: string): string { return `website.editor.page.${key}`; }
  availableNetwork(current: string): string[] { return SOCIAL_NETWORKS.filter((network) => network === current || !this.content.social?.some((item) => item.network === network)); }
  errorFor(path: string): string | null { return this.fieldErrors()[path] ?? null; }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const response = await this.service.getContent(this.uuid);
      const item = response.data?.item;
      if (!item) throw new Error('missing');
      this.data.set(item);
      this.content = this.normalize(item.content, item.locales);
      this.activeLocale.set(item.locales[0] ?? '');
      this.dirty.set(false);
      this.saved.set(false);
      this.validationMessage.set(null);
      this.fieldErrors.set({});
    } catch { this.error.set('website.editor.loadError'); }
    finally { this.loading.set(false); }
  }

  private normalize(value: WebsiteContent, locales: string[]): WebsiteContent {
    const result = clone(value ?? { locales: {} });
    result.theme ??= {}; result.contact ??= {}; result.social ??= []; result.locales ??= {};
    for (const locale of locales) {
      const current = result.locales[locale] ?? {};
      const base = emptyLocale();
      result.locales[locale] = {
        ...base, ...current,
        seo: { ...base.seo, ...current.seo },
        hero: { ...base.hero, ...current.hero, primaryCta: { ...base.hero?.primaryCta, ...current.hero?.primaryCta }, secondaryCta: { ...base.hero?.secondaryCta, ...current.hero?.secondaryCta } },
        footer: { ...base.footer, ...current.footer }, legal: { ...base.legal, ...current.legal },
        sections: (current.sections ?? []).map((section) => ({ ...section, id: section.id || this.newId('s') })),
      };
    }
    return result;
  }

  touch(): void { this.dirty.set(true); this.saved.set(false); this.error.set(null); }
  addSocial(): void {
    const network = SOCIAL_NETWORKS.find((candidate) => !this.content.social?.some((item) => item.network === candidate));
    if (!network || (this.content.social?.length ?? 0) >= 7) return;
    this.content.social!.push({ network, url: '' }); this.touch();
  }
  removeSocial(index: number): void { this.content.social?.splice(index, 1); this.touch(); }
  addSection(locale: WebsiteLocaleContent): void {
    if ((locale.sections?.length ?? 0) >= 20) return;
    locale.sections ??= []; locale.sections.push({ id: this.newId('s'), type: 'text', title: '', text: '', items: [] }); this.touch();
  }
  removeSection(locale: WebsiteLocaleContent, index: number): void { locale.sections?.splice(index, 1); this.touch(); }
  moveSection(locale: WebsiteLocaleContent, index: number, delta: number): void {
    const sections = locale.sections ?? []; const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    [sections[index], sections[target]] = [sections[target], sections[index]]; this.touch();
  }
  addItem(section: WebsiteContentSection): void { if ((section.items?.length ?? 0) >= 24) return; section.items ??= []; section.items.push({ title: '', text: '' }); this.touch(); }
  removeItem(section: WebsiteContentSection, index: number): void { section.items?.splice(index, 1); this.touch(); }
  addPromotion(locale: WebsiteLocaleContent): void { if (!locale.promotions || locale.promotions.length >= 12) return; locale.promotions.push({ id: this.newId('p'), title: '', text: '' }); this.touch(); }
  removePromotion(locale: WebsiteLocaleContent, index: number): void { locale.promotions?.splice(index, 1); this.touch(); }
  ensurePages(locale: WebsiteLocaleContent): Record<string, WebsiteContentPage> { return locale.pages ??= {}; }
  canDeactivate(): boolean { return !this.dirty() || window.confirm(this.transloco.translate('website.editor.unsavedConfirm')); }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent): void { if (this.dirty()) { event.preventDefault(); event.returnValue = ''; } }

  async save(): Promise<void> {
    const current = this.data(); if (!current) return;
    this.saving.set(true); this.error.set(null); this.validationMessage.set(null); this.fieldErrors.set({});
    try {
      const content = clone(this.content) as WebsiteContent & { integrations?: unknown };
      delete content.integrations;
      const response = await this.service.saveContent(this.uuid, current.revision, content);
      if (response.data?.item) this.data.set({ ...current, ...response.data.item, revision: response.data.item.revision });
      this.saved.set(true); this.dirty.set(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { this.error.set('website.editor.conflict'); await this.load(); }
      else if (error instanceof ApiError && error.status === 400) this.showValidation(error);
      else this.error.set('website.editor.saveError');
    } finally { this.saving.set(false); }
  }
  private showValidation(error: ApiError): void {
    this.validationMessage.set(error.message);
    const fields: unknown[] = error.path ? [error.path] : Array.isArray(error.fields) ? error.fields : error.fields ? [error.fields] : [];
    const mapped: Record<string, string> = {};
    for (const field of fields) {
      const path = typeof field === 'string' ? field : typeof field === 'object' && field !== null && 'path' in field ? String((field as { path: unknown }).path) : '';
      if (path) mapped[path] = error.message;
    }
    this.fieldErrors.set(mapped);
    const locale = Object.keys(mapped)[0]?.match(/locales\.([^\.]+)/)?.[1];
    if (locale && this.content.locales[locale]) this.activeLocale.set(locale);
  }
  private newId(prefix: string): string {
    const used = Object.values(this.content.locales).flatMap((locale) => [...(locale.sections ?? []), ...(locale.promotions ?? [])].map((item) => item.id));
    let id = ''; do { id = `${prefix}-${Math.random().toString(36).slice(2, 8)}`; } while (used.includes(id)); return id;
  }
}
