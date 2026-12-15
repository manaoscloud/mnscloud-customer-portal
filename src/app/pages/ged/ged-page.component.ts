import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import { GedViewerComponent } from './ged-viewer.component';
import { GedUploadSectionComponent } from './ged-upload-section.component';
import { GedSignatureSectionComponent } from './ged-signature-section.component';
import { GedSelfManagedComponent } from './ged-self-managed.component';
import { GedAccessPanelComponent } from './ged-access-panel.component';
import { GedSignatureRequestDialogComponent } from './ged-signature-request-dialog.component';
import { isReadyForSignature } from './ged-signature-requests';
import { GedManageService } from './ged-manage.service';
import { GedAccount, ManagedDocument, ZIP_MAX_DOCUMENTS, downloadName, gedErrorKey, reviewChip, isCustomerMode, isOn, selectAll, toggleSelection } from './ged-manage';

type PublishedDocument = {
  RdcUUID: string; RdcTitle: string; GacName: string; GdsName: string; RdvUUID: string | null;
  RdcIssueDate?: string | null; RdcExpiryDate?: string | null;
  GedAccountGacUUID?: string; GedDossierGdsUUID?: string; RegDocumentTypeRdtUUID?: string | null; RdtName?: string | null; RdvPageCount?: number;
  RdcRevision?: number; RdcNotes?: string | null; OperationMode?: string; CanManage?: number | boolean; CanDelete?: number | boolean;
  signature?: { state: 'sent' | 'completed'; level: 'simple' | 'qualified'; verificationCode: string; completedAt: string | null } | null;
  RdcReviewState?: string | null; RdcReviewNotes?: string | null; RdvMimeType?: string | null;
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

export { downloadName };
type DocumentPage = { items: PublishedDocument[]; total: number; limit: number; offset: number };

@Component({
  selector: 'mcp-ged-page',
  imports: [DatePipe, FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTooltipModule, TranslocoPipe, GedUploadSectionComponent, GedSignatureSectionComponent, GedSelfManagedComponent, GedAccessPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header"><div><h1>{{ 'ged.title' | transloco }}</h1><p>{{ 'ged.description' | transloco }}</p></div></header>
      <mcp-ged-signature-section (changed)="load(offset())" />
      @if (accounts().length > 1) {
        <mat-form-field class="account"><mat-label>{{ 'ged.manage.account' | transloco }}</mat-label>
          <mat-select [value]="selectedAccount()?.AccountUUID" (valueChange)="setAccount($event)">
            @for (item of accounts(); track item.AccountUUID) { <mat-option [value]="item.AccountUUID">{{ item.Name }}</mat-option> }
          </mat-select></mat-form-field>
      }
      @if (customerAccount(); as account) {
        <mcp-ged-self-managed [account]="account" [dossierUUID]="dossierUUID()" [selection]="selected()" [(trash)]="trash"
          (dossierChange)="setFilter('dossierUUID', $event)" (changed)="afterChange()" />
        <mcp-ged-access-panel [account]="account" (changed)="afterChange()" />
      } @else { <mcp-ged-upload-section /> }
      <form class="search" (ngSubmit)="load(0)">
        <mat-form-field><mat-label>{{ 'ged.search' | transloco }}</mat-label><input matInput name="search" [(ngModel)]="search" maxlength="200" /></mat-form-field>
        <button matButton="filled" type="submit" [disabled]="loading()">{{ 'ged.search' | transloco }}</button>
      </form>
      <div class="filters">
        @if (accounts().length === 0) { <mat-form-field><mat-label>{{ 'ged.filter.account' | transloco }}</mat-label>
          <mat-select [value]="accountUUID()" (valueChange)="setAccount($event)">
            <mat-option value="">{{ 'ged.filter.all' | transloco }}</mat-option>
            @for (item of facets().accounts; track item.GedAccountGacUUID) { <mat-option [value]="item.GedAccountGacUUID">{{ item.GacName }}</mat-option> }
          </mat-select></mat-form-field> }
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
      @if (actionError(); as e) { <p class="card" role="alert">{{ e.key | transloco: e.params }}</p> }
      @if (loading()) { <p role="status">{{ 'ged.loading' | transloco }}</p> }
      @else if (!error() && documents().length === 0) { <p class="card">{{ 'ged.empty' | transloco }}</p> }
      @if (customerAccount() && documents().length > 0 && !trash()) {
        <mat-checkbox [checked]="allSelected()" (change)="toggleAll($event.checked)">{{ 'ged.manage.selectAll' | transloco }}</mat-checkbox>
        @if (selectionLimited()) { <p class="card" role="status">{{ 'ged.manage.zipLimit' | transloco: { max: maxZip } }}</p> }
      }
      @if (!trash()) {
      <div class="documents">
        @for (document of documents(); track document.RdcUUID) {
          <article class="card document">
            @if (customerAccount()) {
              <mat-checkbox [checked]="selected().includes(document.RdcUUID)" (change)="toggle(document.RdcUUID)" [attr.aria-label]="document.RdcTitle"></mat-checkbox>
            }
            <div><h2>{{ document.RdcTitle }}</h2><p>{{ document.GacName }} · {{ document.GdsName }}</p>
            @if (document.RdtName) { <p class="meta">{{ 'ged.type' | transloco }}: {{ document.RdtName }}</p> }
            @if (chip(document); as state) {
              <p class="meta"><span class="chip" [class.rejected]="state === 'rejected'" [matTooltip]="document.RdcReviewNotes ?? ''" [matTooltipDisabled]="!document.RdcReviewNotes" tabindex="0">
                <mat-icon inline>{{ state === 'rejected' ? 'cancel' : 'pending_actions' }}</mat-icon>{{ ('ged.review.status.' + state) | transloco }}</span></p>
            }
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
            </button>
            @if (canManage(document)) {
              @if (readyForSignature(document)) { <button matButton="outlined" type="button" (click)="requestSignature(document)"><mat-icon>draw</mat-icon>{{ 'ged.signatureRequests.request' | transloco }}</button> }
              <button matButton="outlined" type="button" (click)="newVersion(document)"><mat-icon>upload_file</mat-icon>{{ 'ged.manage.newVersion' | transloco }}</button>
              <button matButton="outlined" type="button" (click)="edit(document)"><mat-icon>edit</mat-icon>{{ 'ged.manage.edit' | transloco }}</button>
              <button matButton="outlined" type="button" (click)="move(document)"><mat-icon>drive_file_move</mat-icon>{{ 'ged.manage.move.title' | transloco }}</button>
            }
            @if (canDelete(document)) {
              <button matButton="outlined" type="button" (click)="remove(document)"><mat-icon>delete</mat-icon>{{ 'ged.manage.delete' | transloco }}</button>
            }</div>
          </article>
        }
      </div>
      }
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
    .account { max-width: 360px; }
    .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: 12px; background: var(--mat-sys-tertiary-container, #ffd8e4); }
    .chip.rejected { background: var(--mat-sys-error-container, #f9dedc); }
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
  private readonly manage = inject(GedManageService);
  private readonly panel = viewChild(GedSelfManagedComponent);
  readonly accounts = signal<GedAccount[]>([]);
  readonly selectedAccount = computed(() => this.accounts().find((a) => a.AccountUUID === this.accountUUID()) ?? this.accounts()[0] ?? null);
  /** The selected account when its owner manages it (customer mode); resellers keep the review flow. */
  readonly customerAccount = computed(() => { const a = this.selectedAccount(); return isCustomerMode(a) ? a : null; });
  readonly selected = signal<string[]>([]);
  readonly selectionLimited = signal(false);
  readonly trash = signal(false);
  readonly actionError = signal<{ key: string; params?: Record<string, string> } | null>(null);
  readonly maxZip = ZIP_MAX_DOCUMENTS;
  readonly allSelected = computed(() => this.documents().length > 0 && this.documents().every((d) => this.selected().includes(d.RdcUUID)));
  search = '';
  private request = 0;
  constructor() { void this.loadFacets(); void this.loadAccounts().then(() => this.load(0)); }
  async loadAccounts() {
    try {
      const accounts = await this.manage.accounts();
      this.accounts.set(accounts);
      if (accounts.length > 0 && !this.accountUUID()) this.accountUUID.set(accounts[0].AccountUUID);
    } catch { /* no account list: the page keeps the read and review-upload flow */ }
  }
  async loadFacets() {
    try { this.facets.set((await this.api.get<ApiEnvelope<Facets>>('customer-portal/ged/facets')).data); } catch { /* filters stay empty; the list still works */ }
  }
  setAccount(value: string) {
    this.accountUUID.set(value); this.trash.set(false);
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
    this.loading.set(true); this.error.set(false); this.documents.set([]); this.selected.set([]); this.selectionLimited.set(false);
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

  chip(document: PublishedDocument) { return reviewChip(document.RdcReviewState); }

  canManage(document: PublishedDocument): boolean {
    const account = this.customerAccount();
    return !!account && document.OperationMode === 'customer' && isOn(document.CanManage) && isOn(account.ServiceAvailable);
  }
  canDelete(document: PublishedDocument): boolean {
    const account = this.customerAccount();
    return !!account && document.OperationMode === 'customer' && isOn(document.CanDelete) && isOn(account.ServiceAvailable);
  }
  readyForSignature(document: PublishedDocument): boolean { return isReadyForSignature(document) && (!document.RdvMimeType || document.RdvMimeType === 'application/pdf'); }
  requestSignature(document: PublishedDocument) {
    if (!this.readyForSignature(document)) return;
    this.dialog.open(GedSignatureRequestDialogComponent, { width: '720px', maxWidth: '95vw', autoFocus: 'dialog', data: { documentUUID: document.RdcUUID, title: document.RdcTitle, providerLabel: this.customerAccount()?.SignatureProviderLabel } }).afterClosed().subscribe((created) => { if (created) void this.load(this.offset()); });
  }
  toggle(uuid: string) {
    const result = toggleSelection(this.selected(), uuid);
    this.selected.set(result.selected); this.selectionLimited.set(result.limited);
  }
  toggleAll(checked: boolean) {
    const result = checked ? selectAll(this.documents().map((d) => d.RdcUUID)) : { selected: [], limited: false };
    this.selected.set(result.selected); this.selectionLimited.set(result.limited);
  }
  /** Reloads documents, folder counts and the account storage after a change. */
  async afterChange() {
    await this.loadAccounts();
    void this.panel()?.reloadFolders();
    await this.load(this.offset());
  }
  private async act(task: () => Promise<boolean>) {
    this.actionError.set(null);
    try { if (await task()) await this.afterChange(); } catch (error) { this.actionError.set(gedErrorKey(error)); }
  }
  newVersion(document: ManagedDocument) { const a = this.customerAccount(); if (a) return this.act(() => this.manage.send(a, undefined, document)); return undefined; }
  edit(document: ManagedDocument) { return this.act(() => this.manage.editDocument(document)); }
  move(document: ManagedDocument) { const a = this.customerAccount(); if (a) return this.act(() => this.manage.moveDocument(document, a.AccountUUID)); return undefined; }
  remove(document: ManagedDocument) { return this.act(() => this.manage.deleteDocument(document)); }
}
