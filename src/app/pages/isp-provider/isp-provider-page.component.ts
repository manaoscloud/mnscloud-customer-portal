import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService, ApiError } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import { ACTION_FIELDS, COLUMNS, IDS, LOOKUP_KEYS, PLAN_FIELDS, SECTIONS, SUBSCRIPTION_FIELDS,
  SUMMARY_FIELDS, actions, canRead, canWrite, enabled, errorKey, formPayload, formValues,
  type Account, type Action, type Field, type Page, type Row, type Section } from './isp-provider.model';

const BASE = 'customer-portal/isp/accounts';
@Component({
  selector: 'mcp-isp-provider-page',
  imports: [FormsModule, MatDialogModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './isp-provider-page.component.html',
  styleUrl: './isp-provider-page.component.scss',
})
export class IspProviderPageComponent {
  private readonly api = inject(ApiService);
  private readonly dialogs = inject(MatDialog);
  @ViewChild('editor') editor!: TemplateRef<unknown>;
  private dialog?: MatDialogRef<unknown>;
  private generation = 0;
  private accountGeneration = 0;
  private editorGeneration = 0;
  private lookupGeneration = new Map<string, number>();
  private editAccount: Account | null = null;
  private editSection: Section = 'plans';
  readonly sections = SECTIONS;
  readonly summaryFields = SUMMARY_FIELDS;
  readonly columns = COLUMNS;
  readonly ids = IDS;
  readonly lookupKeys = LOOKUP_KEYS;
  readonly accounts = signal<Account[]>([]);
  readonly accountTotal = signal(0);
  readonly accountOffset = signal(0);
  readonly account = signal<Account | null>(null);
  readonly summary = signal<Row | null>(null);
  readonly section = signal<Section>('summary');
  readonly rows = signal<Row[]>([]);
  readonly total = signal(0);
  readonly offset = signal(0);
  readonly loadingAccounts = signal(false);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly brandSaving = signal(false);
  readonly brandError = signal('');
  brandName = '';
  brandLogoUrl = '';
  brandPrimaryColor = '';
  readonly lookups = signal<Record<string, Row[]>>({});
  readonly lookupTotals = signal<Record<string, number>>({});
  readonly lookupLoading = signal<Record<string, boolean>>({});
  readonly enabled = enabled;
  readonly actions = actions;
  search = '';
  filter = '';
  form: Row = {};
  fields: Field[] = [];
  original: Row | null = null;
  action: Action | null = null;
  lookupSearch: Record<string, string> = {};

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      ++this.generation; ++this.accountGeneration; ++this.editorGeneration;
      this.dialog?.close();
    });
    void this.loadAccounts();
  }
  async loadAccounts(offset = 0) {
    if (this.saving()) return;
    offset = Math.max(0, offset);
    this.invalidate();
    const generation = ++this.accountGeneration;
    this.loadingAccounts.set(true);
    this.error.set('');
    try {
      const response = await this.api.get<ApiEnvelope<Page<Account>>>(`${BASE}?limit=25&offset=${offset}`);
      if (generation !== this.accountGeneration) return;
      this.accounts.set(response.data.items);
      this.accountTotal.set(response.data.total);
      this.accountOffset.set(offset);
    } catch (error) {
      if (generation !== this.accountGeneration) return;
      this.accounts.set([]);
      this.accountTotal.set(0);
      this.invalidate();
      this.error.set(errorKey(error));
    } finally {
      if (generation === this.accountGeneration) this.loadingAccounts.set(false);
    }
  }
  readable(section: Section) { return canRead(this.account(), section); }
  writable() { return canWrite(this.account(), this.section()); }
  async selectAccount(uuid: string) {
    if (this.saving()) return;
    this.close();
    this.account.set(this.accounts().find(row => row.IanUUID === uuid) ?? null);
    this.summary.set(null);
    this.section.set('summary');
    this.search = ''; this.filter = '';
    await this.loadRecords();
  }
  async selectSection(section: Section) {
    if (this.saving() || !this.readable(section)) return;
    this.close();
    this.section.set(section);
    this.search = ''; this.filter = '';
    await this.loadRecords();
  }
  private endpoint(account: Account) { return `${BASE}/${encodeURIComponent(account.IanUUID)}`; }
  private invalidate() {
    ++this.generation; ++this.editorGeneration;
    this.account.set(null); this.summary.set(null); this.rows.set([]); this.total.set(0);
    this.brandName = ''; this.brandLogoUrl = ''; this.brandPrimaryColor = ''; this.brandError.set('');
    this.loading.set(false); this.dialog?.close();
  }
  async loadRecords(offset = 0) {
    const generation = ++this.generation;
    const account = this.account(); const section = this.section();
    this.rows.set([]); this.total.set(0); this.summary.set(null);
    this.offset.set(Math.max(0, offset)); this.error.set('');
    if (!account || !canRead(account, section)) { this.loading.set(false); return; }
    this.loading.set(true);
    const query = new URLSearchParams({ limit: '25', offset: String(this.offset()) });
    if (['network', 'plans', 'subscriptions'].includes(section)) {
      if (this.search.trim()) query.set('search', this.search.trim());
      if (this.filter) query.set(section === 'network' ? 'kind' : 'status', this.filter);
    }
    try {
      if (section === 'summary') {
        const response = await this.api.get<ApiEnvelope<{ item: Account }>>(`${this.endpoint(account)}/summary`);
        if (generation !== this.generation) return;
        this.summary.set(response.data.item);
        this.account.set(response.data.item);
        this.readBrand(response.data.item);
      } else {
        const response = await this.api.get<ApiEnvelope<Page<Row>>>(`${this.endpoint(account)}/${section}?${query}`);
        if (generation !== this.generation) return;
        this.rows.set(response.data.items); this.total.set(response.data.total);
      }
    } catch (error) {
      if (generation !== this.generation) return;
      if (error instanceof ApiError && [403, 404].includes(error.status)) this.invalidate();
      this.error.set(errorKey(error));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  canWriteBrand(account = this.account()): boolean {
    return !!account && (enabled(account['CanWriteBrand']) || enabled(account['CanWriteAccount']));
  }

  private readBrand(row: Row): void {
    this.brandName = String(row['IanBrandName'] ?? '');
    this.brandLogoUrl = String(row['IanBrandLogoUrl'] ?? '');
    this.brandPrimaryColor = String(row['IanBrandPrimaryColor'] ?? '');
  }

  async saveBrand(form: HTMLFormElement): Promise<void> {
    const account = this.account();
    if (!account || !this.canWriteBrand() || this.brandSaving() || !form.reportValidity()) return;
    this.brandSaving.set(true); this.brandError.set('');
    try {
      const response = await this.api.put<ApiEnvelope<{ item: Row }>>(
        `${BASE}/${encodeURIComponent(account.IanUUID)}/brand`, {
          name: this.brandName.trim() || null,
          logoUrl: this.brandLogoUrl.trim() || null,
          primaryColor: this.brandPrimaryColor.trim() || null,
          revision: account['IanRevision'],
        });
      const updated = response.data.item;
      this.account.set({ ...account, ...updated });
      this.summary.set({ ...this.summary(), ...updated });
      this.readBrand(updated);
    } catch (error) {
      this.brandError.set(errorKey(error));
    } finally { this.brandSaving.set(false); }
  }
  open(row: Row | null = null, action: Action | null = null) {
    if (this.saving() || !this.writable() || (action && (!row || !actions(row).includes(action)))) return;
    if (row && !action && this.section() !== 'plans') return;
    if (row && !this.validRevision(row)) return;
    this.close();
    const generation = ++this.editorGeneration;
    this.editAccount = this.account(); this.editSection = this.section();
    this.original = row; this.action = action;
    this.fields = action ? ACTION_FIELDS[action] : this.editSection === 'plans' ? PLAN_FIELDS : SUBSCRIPTION_FIELDS;
    this.form = formValues(this.fields, row);
    this.formError.set(''); this.lookups.set({}); this.lookupTotals.set({});
    this.lookupLoading.set({}); this.lookupSearch = {}; this.lookupGeneration.clear();
    this.dialog = this.dialogs.open(this.editor, { width: '900px', maxWidth: '95vw', maxHeight: '92dvh' });
    this.dialog.afterClosed().subscribe(() => { if (generation === this.editorGeneration) ++this.editorGeneration; });
    for (const field of this.fields) if (field.lookup) void this.loadLookup(field);
  }
  validRevision(row: Row) {
    const value = Number(row[this.section() === 'plans' ? 'IpnRevision' : 'IsbRevision']);
    return Number.isSafeInteger(value) && value > 0;
  }
  close() {
    if (this.saving()) return;
    ++this.editorGeneration;
    this.dialog?.close();
  }
  async loadLookup(field: Field, more = false) {
    const account = this.editAccount; const lookup = field.lookup;
    if (!account || !lookup) return;
    const generation = this.editorGeneration;
    const version = (this.lookupGeneration.get(field.key) ?? 0) + 1;
    this.lookupGeneration.set(field.key, version);
    const current = () => generation === this.editorGeneration && this.lookupGeneration.get(field.key) === version;
    const offset = more ? (this.lookups()[field.key]?.length ?? 0) : 0;
    if (!more) this.lookups.update(all => ({ ...all, [field.key]: [] }));
    this.lookupLoading.update(all => ({ ...all, [field.key]: true }));
    const query = new URLSearchParams({ limit: '50', offset: String(offset) });
    if (lookup !== 'profiles' && this.lookupSearch[field.key]?.trim()) query.set('search', this.lookupSearch[field.key].trim());
    try {
      const response = await this.api.get<ApiEnvelope<Page<Row>>>(`${this.endpoint(account)}/${lookup}?${query}`);
      if (!current()) return;
      this.lookups.update(all => ({ ...all, [field.key]: more ? [...(all[field.key] ?? []), ...response.data.items] : response.data.items }));
      this.lookupTotals.update(all => ({ ...all, [field.key]: response.data.total }));
    } catch (error) {
      if (current()) this.formError.set(errorKey(error));
    } finally {
      if (current()) this.lookupLoading.update(all => ({ ...all, [field.key]: false }));
    }
  }
  selectedMissing(field: Field) {
    return !!field.lookup && !!this.form[field.key] && !(this.lookups()[field.key] ?? [])
      .some(row => row[LOOKUP_KEYS[field.lookup!][0]] === this.form[field.key]);
  }
  async save(element: HTMLFormElement) {
    const account = this.editAccount;
    if (!account || account.IanUUID !== this.account()?.IanUUID || !canWrite(this.account(), this.editSection) ||
      this.saving() || !element.reportValidity()) return;
    if (this.fields.some(field => field.lookup && this.selectedMissing(field))) {
      this.formError.set('ispProvider.selectAvailable'); return;
    }
    const revision = this.original?.[this.editSection === 'plans' ? 'IpnRevision' : 'IsbRevision'];
    if (this.original && (!Number.isSafeInteger(Number(revision)) || Number(revision) < 1)) return;
    const body = formPayload(this.fields, this.form, this.original ? revision : undefined);
    const base = `${this.endpoint(account)}/${this.editSection}`;
    const id = this.original?.[IDS[this.editSection]];
    this.saving.set(true); this.formError.set('');
    if (this.dialog) this.dialog.disableClose = true;
    try {
      if (this.action) await this.api.post(`${base}/${encodeURIComponent(String(id))}/${this.action}`, body);
      else if (this.original) await this.api.put(`${base}/${encodeURIComponent(String(id))}`, body);
      else await this.api.post(base, body);
      this.dialog?.close();
      await this.loadRecords(this.offset());
    } catch (error) {
      if (error instanceof ApiError && [403, 404].includes(error.status)) {
        this.invalidate(); this.error.set(errorKey(error));
      } else this.formError.set(errorKey(error));
    } finally {
      this.saving.set(false);
      if (this.dialog) this.dialog.disableClose = false;
    }
  }
  valueKey(column: string, value: unknown): string | null {
    if (['IdentityComplete', 'Published'].includes(column)) return enabled(value) ? 'ispProvider.yes' : 'ispProvider.no';
    if (column === 'IpnStatus' || (column === 'Status' && this.section() === 'network'))
      return enabled(value) ? 'ispProvider.value.active' : 'ispProvider.value.inactive';
    if (['ContractStatus', 'IsbStatus', 'EffectiveState', 'Kind', 'IpnTechnology', 'Status'].includes(column)) {
      const known = ['open', 'none', 'pending', 'active', 'suspended', 'cancelled', 'reduced', 'blocked',
        'pop', 'nas', 'olt', 'FTTH', 'RADIO', 'CABLE', 'DSL', 'OTHER', 'published', 'observed', 'draft', 'measuring', 'billed'];
      return `ispProvider.value.${known.includes(String(value)) ? value : 'unknown'}`;
    }
    return null;
  }
}
