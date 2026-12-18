import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../services/api.service';
import { WebsiteService } from './website.service';
import type { WebsiteLead, WebsiteSite } from './website.model';

@Component({
  selector: 'mcp-website-page',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatPaginatorModule, TranslocoPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'website.title' | transloco }}</h1>
          <p>{{ 'website.description' | transloco }}</p>
        </div>
        <button matButton="outlined" type="button" (click)="load()" [disabled]="loading()">
          <mat-icon>refresh</mat-icon>{{ 'website.refresh' | transloco }}
        </button>
      </header>

      @if (notice(); as message) { <p class="card notice" role="alert">{{ message | transloco }}</p> }
      @if (loading() && sites().length === 0) {
        <p role="status">{{ 'website.loading' | transloco }}</p>
      } @else if (!loading() && sites().length === 0) {
        <div class="card empty-state"><mat-icon>web</mat-icon><p>{{ 'website.empty' | transloco }}</p></div>
      }

      <div class="layout">
        <div class="sites">
          @for (site of sites(); track site.uuid) {
            <article class="card site" [class.selected]="selected()?.uuid === site.uuid">
              <button class="site-select" type="button" (click)="select(site)">
                <span class="site-heading"><mat-icon>web</mat-icon><strong>{{ site.name }}</strong></span>
                <span class="chip">{{ site.status }}</span>
              </button>
              <div class="addresses">
                @for (address of addresses(site); track address) {
                  <a [href]="address" target="_blank" rel="noopener">{{ address }}</a>
                }
              </div>
              @if (site.hasUnpublishedChanges) { <span class="changes">{{ 'website.unpublished' | transloco }}</span> }
              <small>{{ 'website.lastPublished' | transloco }}: {{ site.publishedAt ? (site.publishedAt | date: 'short') : ('website.never' | transloco) }}</small>
            </article>
          }
        </div>

        @if (selected(); as site) {
          <article class="card detail">
            <div class="detail-heading"><div><h2>{{ site.name }}</h2><p>{{ site.segment || ('website.noSegment' | transloco) }}</p></div><span class="chip">{{ site.status }}</span></div>
            <dl>
              <div><dt>{{ 'website.locale' | transloco }}</dt><dd>{{ site.defaultLocale || '—' }}@if (site.locales.length) { · {{ site.locales.join(', ') }} }</dd></div>
              <div><dt>{{ 'website.dns' | transloco }}</dt><dd>{{ site.dnsState || '—' }}</dd></div>
              <div><dt>{{ 'website.revision' | transloco }}</dt><dd>{{ site.revision }}</dd></div>
            </dl>
            @if (site.canPublish) {
              <div class="actions">
                @if (site.hasUnpublishedChanges) {
                  <button matButton="filled" type="button" (click)="publish(site)" [disabled]="actionLoading()"><mat-icon>publish</mat-icon>{{ 'website.publish' | transloco }}</button>
                } @else {
                  <button matButton="outlined" type="button" (click)="unpublish(site)" [disabled]="actionLoading()"><mat-icon>unpublished</mat-icon>{{ 'website.unpublish' | transloco }}</button>
                }
              </div>
            }
            @if (site.canEdit) {
              <div class="actions">
                <a matButton="outlined" [routerLink]="['/website', site.uuid, 'edit']"><mat-icon>edit</mat-icon>{{ 'website.editContent' | transloco }}</a>
              </div>
            }
            @if (site.canReadLeads) {
              <div class="leads-heading"><h3>{{ 'website.leads' | transloco }}</h3><button matButton="text" type="button" (click)="loadLeads(site)">{{ 'website.loadLeads' | transloco }}</button></div>
              @if (leadsLoading()) { <p role="status">{{ 'website.loading' | transloco }}</p> }
              @if (leads().length) {
                <div class="table-wrap"><table><thead><tr><th>{{ 'website.leadName' | transloco }}</th><th>{{ 'website.leadEmail' | transloco }}</th><th>{{ 'website.leadStatus' | transloco }}</th><th>{{ 'website.leadDate' | transloco }}</th></tr></thead><tbody>
                  @for (lead of leads(); track lead.uuid) { <tr><td>{{ lead.name || '—' }}</td><td>{{ lead.email || '—' }}</td><td>{{ lead.status || '—' }}</td><td>{{ lead.createdAt | date: 'short' }}</td></tr> }
                </tbody></table></div>
              } @else if (leadsLoaded()) { <p class="hint">{{ 'website.noLeads' | transloco }}</p> }
              @if (leadsLoaded() && leadsTotal() > 0) {
                <mat-paginator
                  [length]="leadsTotal()"
                  [pageIndex]="leadsOffset() / leadsLimit"
                  [pageSize]="leadsLimit"
                  [pageSizeOptions]="[10, 20, 50]"
                  (page)="pageLeads(site, $event)"
                  [attr.aria-label]="'website.leadsPagination' | transloco"
                />
              }
            }
          </article>
        }
      </div>
    </section>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(240px, .8fr) minmax(0, 1.2fr); gap: 16px; align-items: start; }
    .sites, .detail { display: grid; gap: 12px; }
    .site { padding: 16px; display: grid; gap: 10px; border-inline-start: 3px solid transparent; }
    .site.selected { border-inline-start-color: var(--tenant-primary-color, var(--mat-sys-primary)); }
    .site-select { border: 0; background: transparent; color: inherit; text-align: start; padding: 0; display: flex; justify-content: space-between; gap: 8px; cursor: pointer; font: inherit; }
    .site-heading, .detail-heading, .actions, .leads-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .site-heading { justify-content: flex-start; } h2, h3 { margin: 0; } h2 { font-size: 20px; }
    .chip, .changes { border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 600; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); white-space: nowrap; }
    .changes { width: fit-content; background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container); }
    .addresses { display: grid; gap: 4px; overflow-wrap: anywhere; } small, .hint, .detail-heading p { color: var(--muted); margin: 0; }
    .detail { padding: 20px; gap: 18px; } dl { display: grid; gap: 12px; margin: 0; } dl div { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--mat-sys-outline-variant); padding-bottom: 8px; } dt { color: var(--muted); } dd { margin: 0; text-align: end; } .notice { padding: 12px 16px; }
    .table-wrap { overflow-x: auto; } table { width: 100%; border-collapse: collapse; } th, td { padding: 10px 8px; text-align: start; border-bottom: 1px solid var(--mat-sys-outline-variant); white-space: nowrap; } th { color: var(--muted); font-size: 12px; }
    mat-paginator { background: transparent; }
    @media (max-width: 760px) { .layout { grid-template-columns: 1fr; } .detail { order: -1; } }
  `,
})
export class WebsitePageComponent {
  private readonly website = inject(WebsiteService);
  private readonly i18n = inject(TranslocoService);
  readonly sites = signal<WebsiteSite[]>([]);
  readonly selected = signal<WebsiteSite | null>(null);
  readonly leads = signal<WebsiteLead[]>([]);
  readonly loading = signal(false);
  readonly actionLoading = signal(false);
  readonly leadsLoading = signal(false);
  readonly leadsLoaded = signal(false);
  readonly notice = signal<string | null>(null);

  readonly leadsTotal = signal(0);
  readonly leadsLimit = 20;
  readonly leadsOffset = signal(0);

  constructor() { void this.load(false); }

  async load(clearNotice = true): Promise<void> {
    this.loading.set(true);
    if (clearNotice) this.notice.set(null);
    try {
      const response = await this.website.list();
      const items = response.data?.items ?? [];
      this.sites.set(items);
      const current = this.selected();
      if (current) this.selected.set(items.find((item) => item.uuid === current.uuid) ?? null);
    } catch { this.notice.set('website.error'); }
    finally { this.loading.set(false); }
  }

  async select(site: WebsiteSite): Promise<void> {
    this.notice.set(null);
    this.leads.set([]);
    this.leadsTotal.set(0);
    this.leadsOffset.set(0);
    this.leadsLoaded.set(false);
    try { const response = await this.website.get(site.uuid); this.selected.set(response.data?.item ?? site); }
    catch { this.notice.set('website.error'); }
  }

  addresses(site: WebsiteSite): string[] { return [site.automaticDomain, site.customDomain].filter((value): value is string => !!value); }

  async publish(site: WebsiteSite): Promise<void> { await this.changePublication(site, true); }
  async unpublish(site: WebsiteSite): Promise<void> { await this.changePublication(site, false); }

  private async changePublication(site: WebsiteSite, publish: boolean): Promise<void> {
    const action = publish ? 'website.confirmPublish' : 'website.confirmUnpublish';
    if (!window.confirm(this.i18n.translate(action))) return;
    this.actionLoading.set(true); this.notice.set(null);
    try {
      const response = publish ? await this.website.publish(site.uuid, site.revision) : await this.website.unpublish(site.uuid, site.revision);
      this.selected.set(response.data?.item ?? site); await this.load(false);
    } catch (error) {
      this.notice.set(this.publicationErrorKey(error));
      if (error instanceof ApiError && error.status === 409) await this.load(false);
    } finally { this.actionLoading.set(false); }
  }

  async loadLeads(site: WebsiteSite, offset = this.leadsOffset()): Promise<void> {
    this.notice.set(null);
    this.leadsLoading.set(true); this.leadsLoaded.set(false);
    this.leadsOffset.set(offset);
    try {
      const response = await this.website.leads(site.uuid, this.leadsLimit, offset);
      this.leads.set(response.data?.items ?? []);
      this.leadsTotal.set(response.data?.total ?? 0);
      this.leadsLoaded.set(true);
    }
    catch { this.notice.set('website.leadsError'); }
    finally { this.leadsLoading.set(false); }
  }

  async pageLeads(site: WebsiteSite, event: PageEvent): Promise<void> {
    await this.loadLeads(site, event.pageIndex * event.pageSize);
  }

  private publicationErrorKey(error: unknown): string {
    if (!(error instanceof ApiError) || error.status !== 409) return 'website.actionError';
    const code = error.code ?? error.message;
    if (code === 'WEBSITE_REVISION_CONFLICT') return 'website.revisionConflict';
    if (code === 'WEBSITE_SUSPENDED') return 'website.suspended';
    return 'website.actionError';
  }
}
