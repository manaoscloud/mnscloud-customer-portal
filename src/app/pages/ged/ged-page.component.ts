import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import { GedViewerComponent } from './ged-viewer.component';
import { GedUploadSectionComponent } from './ged-upload-section.component';
import { GedSignatureSectionComponent } from './ged-signature-section.component';
import { GedSelfManagedComponent } from './ged-self-managed.component';

type PublishedDocument = {
  RdcUUID: string; RdcTitle: string; GacName: string; GdsName: string; RdvUUID: string | null;
  RdcIssueDate?: string | null; RdcExpiryDate?: string | null;
  GedAccountGacUUID?: string; GedDossierGdsUUID?: string; RegDocumentTypeRdtUUID?: string | null; RdtName?: string | null; RdvPageCount?: number;
  signature?: { state: 'sent' | 'completed'; level: 'simple' | 'qualified'; verificationCode: string; completedAt: string | null } | null;
};
type Facets = {
  accounts: { GedAccountGacUUID: string; GacName: string }[];
  dossiers: { GedDossierGdsUUID: string; GdsName: string; GedAccountGacUUID: string }[];
  types: { RegDocumentTypeRdtUUID: string; RdtName: string }[];
};
export type GedFilters = { search: string; accountUUID: string; dossierUUID: string; typeUUID: string; from: string; to: string; sort: 'title' | 'recent' };

/** Builds the list query; empty selections send no parameter. */
export function buildQuery(filters: GedFilters, offset: number, limit = 20): URLSearchParams {
  const query = new URLSearchParams();
  const entries: [string, string][] = [['search', filters.search.trim()], ['accountUUID', filters.accountUUID], ['dossierUUID', filters.dossierUUID],
    ['typeUUID', filters.typeUUID], ['from', filters.from], ['to', filters.to], ['sort', filters.sort]];
  for (const [key, value] of entries) if (value) query.set(key, value);
  query.set('limit', String(limit)); query.set('offset', String(offset));
  return query;
}

const EXTENSIONS: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };

/** Safe download name from the document title and the served content type. */
export function downloadName(title: string, type: string): string {
  const base = (title || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'document';
  return `${base}.${EXTENSIONS[type] ?? 'bin'}`;
}
type DocumentPage = { items: PublishedDocument[]; total: number; limit: number; offset: number };

@Component({
  selector: 'mcp-ged-page',
  imports: [DatePipe, FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslocoPipe, GedUploadSectionComponent, GedSignatureSectionComponent, GedSelfManagedComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header"><div><h1>{{ 'ged.title' | transloco }}</h1><p>{{ 'ged.description' | transloco }}</p></div></header>
      <mcp-ged-signature-section (changed)="load(offset())" />
      <mcp-ged-self-managed />
      <mcp-ged-upload-section />
      <form class="search" (ngSubmit)="load(0)">
        <mat-form-field><mat-label>{{ 'ged.search' | transloco }}</mat-label><input matInput name="search" [(ngModel)]="search" maxlength="200" /></mat-form-field>
        <button matButton="filled" type="submit" [disabled]="loading()">{{ 'ged.search' | transloco }}</button>
      </form>
      <div class="filters">
        <mat-form-field><mat-label>{{ 'ged.filter.account' | transloco }}</mat-label>
          <mat-select [value]="accountUUID()" (valueChange)="setAccount($event)">
            <mat-option value="">{{ 'ged.filter.all' | transloco }}</mat-option>
            @for (item of facets().accounts; track item.GedAccountGacUUID) { <mat-option [value]="item.GedAccountGacUUID">{{ item.GacName }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.dossier' | transloco }}</mat-label>
          <mat-select [value]="dossierUUID()" (valueChange)="setFilter('dossierUUID', $event)">
            <mat-option value="">{{ 'ged.filter.all' | transloco }}</mat-option>
            @for (item of dossierOptions(); track item.GedDossierGdsUUID) { <mat-option [value]="item.GedDossierGdsUUID">{{ item.GdsName }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.type' | transloco }}</mat-label>
          <mat-select [value]="typeUUID()" (valueChange)="setFilter('typeUUID', $event)">
            <mat-option value="">{{ 'ged.filter.all' | transloco }}</mat-option>
            @for (item of facets().types; track item.RegDocumentTypeRdtUUID) { <mat-option [value]="item.RegDocumentTypeRdtUUID">{{ item.RdtName }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.from' | transloco }}</mat-label>
          <input matInput type="date" [value]="from()" (change)="setFilter('from', $any($event.target).value)" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.to' | transloco }}</mat-label>
          <input matInput type="date" [value]="to()" (change)="setFilter('to', $any($event.target).value)" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.sort' | transloco }}</mat-label>
          <mat-select [value]="sort()" (valueChange)="setFilter('sort', $event)">
            <mat-option value="title">{{ 'ged.filter.sortTitle' | transloco }}</mat-option>
            <mat-option value="recent">{{ 'ged.filter.sortRecent' | transloco }}</mat-option>
          </mat-select></mat-form-field>
      </div>
      @if (error()) { <p class="card" role="alert">{{ 'ged.error' | transloco }}</p> }
      @if (downloadError()) { <p class="card" role="alert">{{ 'ged.downloadError' | transloco }}</p> }
      @if (loading()) { <p role="status">{{ 'ged.loading' | transloco }}</p> }
      @else if (!error() && documents().length === 0) { <p class="card">{{ 'ged.empty' | transloco }}</p> }
      <div class="documents">
        @for (document of documents(); track document.RdcUUID) {
          <article class="card document"><div><h2>{{ document.RdcTitle }}</h2><p>{{ document.GacName }} · {{ document.GdsName }}</p>
            @if (document.RdtName) { <p class="meta">{{ 'ged.type' | transloco }}: {{ document.RdtName }}</p> }
            @if (document.RdcIssueDate) { <p class="meta">{{ 'ged.issued' | transloco }}: {{ document.RdcIssueDate | date: 'shortDate' : 'UTC' }}</p> }
            @if (document.RdcExpiryDate) { <p class="meta">{{ 'ged.expires' | transloco }}: {{ document.RdcExpiryDate | date: 'shortDate' : 'UTC' }}</p> }
            @if (document.signature; as signature) {
              <p class="meta signature"><mat-icon inline>{{ signature.state === 'completed' ? 'verified' : 'pending' }}</mat-icon>
                @if (signature.state === 'completed') { {{ 'ged.signature.signed' | transloco }} ({{ ('ged.signature.level.' + signature.level) | transloco }}) } @else { {{ 'ged.signature.pending' | transloco }} }
                · {{ 'ged.signature.code' | transloco }}: <code>{{ signature.verificationCode }}</code></p>
            }</div>
            <div class="actions">
            @if ((document.RdvPageCount ?? 0) > 0 && document.RdvUUID) {
              <button matButton="outlined" type="button" (click)="view(document)"><mat-icon>visibility</mat-icon>{{ 'ged.view' | transloco }}</button>
            }
            <button matButton="outlined" type="button" (click)="download(document)" [disabled]="!document.RdvUUID || downloading() !== null">
              <mat-icon>download</mat-icon>{{ 'ged.download' | transloco }}
            </button></div>
          </article>
        }
      </div>
      <nav class="pagination" [attr.aria-label]="'ged.pagination' | transloco">
        <button matButton type="button" [disabled]="loading() || offset() === 0" (click)="load(offset() - 20)">{{ 'ged.previous' | transloco }}</button>
        <button matButton type="button" [disabled]="loading() || offset() + 20 >= total()" (click)="load(offset() + 20)">{{ 'ged.next' | transloco }}</button>
      </nav>
    </section>
  `,
  styles: [`
    .search, .pagination { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
    .search mat-form-field { flex: 1; min-width: 180px; }
    .filters { display: flex; flex-wrap: wrap; gap: 12px; } .filters mat-form-field { flex: 1 1 180px; min-width: 160px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .documents { display: grid; gap: 16px; }
    .document { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 20px; }
    .document > div { min-width: 0; flex: 1 1 220px; overflow-wrap: anywhere; }
    h2 { font-size: 1.1rem; margin: 0; } .meta { margin: 4px 0 0; opacity: .8; } .pagination { justify-content: flex-end; margin-top: 16px; }
  `],
})
export class GedPageComponent {
  private readonly api = inject(ApiService);
  readonly documents = signal<PublishedDocument[]>([]);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly downloadError = signal(false);
  readonly downloading = signal<string | null>(null);
  readonly total = signal(0);
  readonly offset = signal(0);
  readonly facets = signal<Facets>({ accounts: [], dossiers: [], types: [] });
  readonly accountUUID = signal(''); readonly dossierUUID = signal(''); readonly typeUUID = signal('');
  readonly from = signal(''); readonly to = signal(''); readonly sort = signal<'title' | 'recent'>('title');
  readonly dossierOptions = computed(() => this.facets().dossiers.filter((d) => !this.accountUUID() || d.GedAccountGacUUID === this.accountUUID()));
  private readonly dialog = inject(MatDialog);
  search = '';
  private request = 0;
  constructor() { void this.loadFacets(); void this.load(0); }
  async loadFacets() {
    try { this.facets.set((await this.api.get<ApiEnvelope<Facets>>('customer-portal/ged/facets')).data); } catch { /* filters stay empty; the list still works */ }
  }
  setAccount(value: string) {
    this.accountUUID.set(value);
    if (this.dossierUUID() && !this.dossierOptions().some((d) => d.GedDossierGdsUUID === this.dossierUUID())) this.dossierUUID.set('');
    return this.load(0);
  }
  setFilter(key: 'dossierUUID' | 'typeUUID' | 'from' | 'to' | 'sort', value: string) {
    if (key === 'sort') this.sort.set(value === 'recent' ? 'recent' : 'title'); else this[key].set(value ?? '');
    return this.load(0);
  }
  filters(): GedFilters {
    return { search: this.search, accountUUID: this.accountUUID(), dossierUUID: this.dossierUUID(), typeUUID: this.typeUUID(), from: this.from(), to: this.to(), sort: this.sort() };
  }
  view(document: PublishedDocument) {
    if (!document.RdvUUID) return;
    this.dialog.open(GedViewerComponent, { width: '900px', maxWidth: '95vw', autoFocus: 'dialog',
      data: { documentUUID: document.RdcUUID, versionUUID: document.RdvUUID, title: document.RdcTitle, pageCount: Math.min(document.RdvPageCount ?? 0, 20) } });
  }
  async load(offset: number) {
    const request = ++this.request;
    this.loading.set(true); this.error.set(false); this.documents.set([]);
    try {
      const query = buildQuery(this.filters(), offset);
      const response = await this.api.get<ApiEnvelope<DocumentPage>>(`customer-portal/ged/documents?${query}`);
      if (request !== this.request) return;
      this.documents.set(response.data.items); this.total.set(response.data.total); this.offset.set(offset);
    } catch { if (request === this.request) { this.error.set(true); this.total.set(0); } }
    finally { if (request === this.request) this.loading.set(false); }
  }
  async download(document: PublishedDocument) {
    if (!document.RdvUUID || this.downloading()) return;
    this.downloading.set(document.RdcUUID); this.downloadError.set(false);
    try {
      const blob = await this.api.getBlob(`customer-portal/ged/documents/${encodeURIComponent(document.RdcUUID)}/versions/${encodeURIComponent(document.RdvUUID)}/content`);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url; link.download = downloadName(document.RdcTitle, blob.type); link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { this.downloadError.set(true); }
    finally { this.downloading.set(null); }
  }
}
