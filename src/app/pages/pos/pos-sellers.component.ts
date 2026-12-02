import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { PosShop } from './pos-page.component';

export type PosSeller = {
  sellerUUID: string;
  accountUUID: string;
  accountName: string;
  employeeUUID: string;
  employeeName: string;
  code: string;
  profile: 'seller' | 'cashier' | 'supervisor';
  maxDiscountPercent: number;
  commissionPercent: number;
  status: number;
  hasPin: boolean;
  pinLocked: boolean;
  pinMustChange: boolean;
  lastSignInAt: string | null;
  revision?: string;
};
type Employee = { employeeUUID: string; employeeName: string };
type SellerForm = Pick<PosSeller, 'accountUUID' | 'employeeUUID' | 'code' | 'profile' |
  'maxDiscountPercent' | 'commissionPercent' | 'status' | 'revision'>;

@Component({
  selector: 'mcp-pos-sellers',
  imports: [DatePipe, FormsModule, MatButtonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card sellers">
      <h2>{{ 'pos.sellers.title' | transloco }}</h2>
      <button matButton type="button" [disabled]="busy() || loading()" (click)="load()">{{ 'pos.sellers.refresh' | transloco }}</button>
      <button matButton type="button" [disabled]="busy() || availableShops().length === 0" (click)="startEdit()">{{ 'pos.sellers.create' | transloco }}</button>
      @if (loading()) { <p role="status">{{ 'pos.sellers.loading' | transloco }}</p> }
      @if (error()) { <p role="alert">{{ 'pos.sellers.error' | transloco }}</p> }
      @if (!loading() && !error() && sellers().length === 0) { <p>{{ 'pos.sellers.empty' | transloco }}</p> }
      @if (pin(); as issued) {
        <section class="pin" role="status" data-report-mask>
          <h3>{{ 'pos.sellers.pinTitle' | transloco: { name: issued.name } }}</h3>
          <p>{{ 'pos.sellers.pinOnce' | transloco }}</p>
          <strong>{{ issued.value }}</strong>
          <button matButton type="button" (click)="pin.set(null)">{{ 'pos.dismiss' | transloco }}</button>
        </section>
      }
      @for (seller of sellers(); track seller.sellerUUID) {
        <article class="seller">
          <h3>{{ seller.code }} — {{ seller.employeeName }}</h3>
          <dl>
            <div><dt>{{ 'pos.sellers.shop' | transloco }}</dt><dd>{{ seller.accountName }}</dd></div>
            <div><dt>{{ 'pos.sellers.profile' | transloco }}</dt><dd>{{ ('pos.sellers.profile.' + seller.profile) | transloco }}</dd></div>
            <div><dt>{{ 'pos.sellers.discount' | transloco }}</dt><dd>{{ seller.maxDiscountPercent }}%</dd></div>
            <div><dt>{{ 'pos.sellers.commission' | transloco }}</dt><dd>{{ seller.commissionPercent }}%</dd></div>
            <div><dt>{{ 'pos.sellers.status' | transloco }}</dt><dd>{{ (seller.status === 1 ? 'pos.sellers.active' : 'pos.sellers.inactive') | transloco }}</dd></div>
            <div><dt>{{ 'pos.sellers.hasPin' | transloco }}</dt><dd>{{ (seller.hasPin ? 'pos.sellers.yes' : 'pos.sellers.no') | transloco }}</dd></div>
            <div><dt>{{ 'pos.sellers.pinLocked' | transloco }}</dt><dd>{{ (seller.pinLocked ? 'pos.sellers.yes' : 'pos.sellers.no') | transloco }}</dd></div>
            <div><dt>{{ 'pos.sellers.pinMustChange' | transloco }}</dt><dd>{{ (seller.pinMustChange ? 'pos.sellers.yes' : 'pos.sellers.no') | transloco }}</dd></div>
            <div><dt>{{ 'pos.sellers.lastSignIn' | transloco }}</dt><dd>{{ seller.lastSignInAt ? (seller.lastSignInAt | date: 'short') : ('pos.sellers.never' | transloco) }}</dd></div>
          </dl>
          <button matButton type="button" [disabled]="busy()" (click)="startEdit(seller)">{{ 'pos.sellers.edit' | transloco }}</button>
          <button matButton type="button" [disabled]="busy()" (click)="requestAction('delete', seller)">{{ 'pos.sellers.delete' | transloco }}</button>
          <button matButton type="button" [disabled]="busy()" (click)="requestAction('pin', seller)">{{ 'pos.sellers.generatePin' | transloco }}</button>
        </article>
      }
      @if (pending(); as action) {
        <section role="alert">
          <p>{{ (action.kind === 'delete' ? 'pos.sellers.deleteConfirm' : 'pos.sellers.pinConfirm') | transloco: { name: action.seller.employeeName } }}</p>
          <button matButton type="button" [disabled]="busy()" (click)="confirmAction()">{{ 'pos.sellers.confirm' | transloco }}</button>
          <button matButton type="button" [disabled]="busy()" (click)="pending.set(null)">{{ 'pos.sellers.cancel' | transloco }}</button>
        </section>
      }
      @if (form; as draft) {
        <form #sellerForm="ngForm" (ngSubmit)="sellerForm.valid && save()">
          <h3>{{ (editing ? 'pos.sellers.edit' : 'pos.sellers.create') | transloco }}</h3>
          <fieldset [disabled]="busy()">
            <label>{{ 'pos.sellers.shop' | transloco }}
              <select name="shop" required [ngModel]="draft.accountUUID" (ngModelChange)="changeShop($event)" [disabled]="!!editing">
                <option value="">{{ 'pos.sellers.select' | transloco }}</option>
                @for (shop of availableShops(); track shop.accountUUID) { <option [value]="shop.accountUUID">{{ shop.accountName }}</option> }
              </select>
            </label>
            <label>{{ 'pos.sellers.employee' | transloco }}
              <select name="employee" required [(ngModel)]="draft.employeeUUID" [disabled]="employeesLoading() || employeesError()">
                <option value="">{{ 'pos.sellers.select' | transloco }}</option>
                @for (employee of employees(); track employee.employeeUUID) { <option [value]="employee.employeeUUID">{{ employee.employeeName }}</option> }
              </select>
            </label>
            <label>{{ 'pos.sellers.code' | transloco }}<input name="code" [(ngModel)]="draft.code" pattern="[1-9][0-9]{2,7}" maxlength="8" inputmode="numeric" /></label>
            <label>{{ 'pos.sellers.profile' | transloco }}
              <select name="profile" required [(ngModel)]="draft.profile">
                @for (profile of profiles; track profile) { <option [value]="profile">{{ ('pos.sellers.profile.' + profile) | transloco }}</option> }
              </select>
            </label>
            <label>{{ 'pos.sellers.discount' | transloco }}<input name="discount" type="number" required min="0" max="100" step="0.0001" [(ngModel)]="draft.maxDiscountPercent" /></label>
            <label>{{ 'pos.sellers.commission' | transloco }}<input name="commission" type="number" required min="0" max="100" step="0.0001" [(ngModel)]="draft.commissionPercent" /></label>
            <label>{{ 'pos.sellers.status' | transloco }}
              <select name="status" required [(ngModel)]="draft.status">
                <option [ngValue]="1">{{ 'pos.sellers.active' | transloco }}</option>
                <option [ngValue]="0">{{ 'pos.sellers.inactive' | transloco }}</option>
              </select>
            </label>
          </fieldset>
          @if (employeesLoading()) { <p role="status">{{ 'pos.sellers.loading' | transloco }}</p> }
          @if (employeesError()) { <p role="alert">{{ 'pos.sellers.employeesError' | transloco }}</p>
            <button matButton type="button" (click)="loadEmployees(draft.accountUUID)">{{ 'pos.sellers.refresh' | transloco }}</button>
          }
          @if (sellerForm.submitted && sellerForm.invalid) { <p role="alert">{{ 'pos.sellers.invalid' | transloco }}</p> }
          <button matButton type="submit" [disabled]="busy() || employeesLoading() || employeesError()">{{ 'pos.sellers.save' | transloco }}</button>
          <button matButton type="button" [disabled]="busy()" (click)="closeForm()">{{ 'pos.sellers.cancel' | transloco }}</button>
        </form>
      }
    </section>
  `,
  styles: [`
    .sellers { padding: 20px; margin-top: 20px; }
    .seller, form, .pin { border-top: 1px solid var(--border-color, #eee); padding: 16px 0; overflow-wrap: anywhere; }
    dl, fieldset { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 12px; }
    dt { color: var(--text-secondary, #666); } dd { margin: 4px 0; }
    fieldset { border: 0; padding: 0; margin: 0 0 16px; min-width: 0; }
    label { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    input, select { padding: 10px; font: inherit; min-width: 0; }
    form.ng-submitted .ng-invalid { outline: 2px solid var(--mat-sys-error, #b3261e); }
  `],
})
export class PosSellersComponent {
  private readonly api = inject(ApiService);
  readonly shops = input<PosShop[]>([]);
  readonly sellers = signal<PosSeller[]>([]);
  readonly availableShops = computed(() => {
    const shops = new Map(this.shops().map(s => [s.accountUUID, s]));
    for (const seller of this.sellers()) {
      if (!shops.has(seller.accountUUID)) shops.set(seller.accountUUID, { accountUUID: seller.accountUUID, accountName: seller.accountName, terminals: [] });
    }
    return [...shops.values()];
  });
  readonly profiles = ['seller', 'cashier', 'supervisor'] as const;
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly busy = signal(false);
  readonly employees = signal<Employee[]>([]);
  readonly employeesLoading = signal(false);
  readonly employeesError = signal(false);
  readonly pin = signal<{ name: string; value: string } | null>(null);
  readonly pending = signal<{ kind: 'delete' | 'pin'; seller: PosSeller } | null>(null);
  form: SellerForm | null = null;
  editing: string | null = null;
  private employeeRequest = 0;

  constructor() { void this.load(); }

  async load() {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<{ items: PosSeller[] }>>('customer-portal/pos/sellers');
      this.sellers.set(response.data?.items ?? []);
    } catch {
      this.sellers.set([]);
      this.error.set(true);
    } finally { this.loading.set(false); }
  }

  startEdit(seller?: PosSeller) {
    if (this.busy()) return;
    this.pin.set(null);
    this.pending.set(null);
    this.error.set(false);
    this.editing = seller?.sellerUUID ?? null;
    // Explicit public fields only; never round-trip a server object into a write.
    this.form = {
      accountUUID: seller?.accountUUID ?? this.availableShops()[0]?.accountUUID ?? '',
      employeeUUID: seller?.employeeUUID ?? '', code: seller?.code ?? '',
      profile: seller?.profile ?? 'seller', maxDiscountPercent: seller?.maxDiscountPercent ?? 0,
      commissionPercent: seller?.commissionPercent ?? 0, status: seller?.status ?? 1,
      revision: seller?.revision,
    };
    void this.loadEmployees(this.form.accountUUID);
  }

  closeForm() {
    this.form = null;
    this.editing = null;
    ++this.employeeRequest;
    this.employees.set([]);
    this.employeesLoading.set(false);
  }

  changeShop(accountUUID: string) {
    if (!this.form || this.editing || this.busy()) return;
    this.form.accountUUID = accountUUID;
    this.form.employeeUUID = '';
    void this.loadEmployees(accountUUID);
  }

  async loadEmployees(accountUUID: string) {
    const request = ++this.employeeRequest;
    this.employees.set([]);
    this.employeesError.set(false);
    this.employeesLoading.set(!!accountUUID);
    if (!accountUUID) return;
    try {
      const response = await this.api.get<ApiEnvelope<{ items: Employee[] }>>(
        `customer-portal/pos/employees?accountUUID=${encodeURIComponent(accountUUID)}`,
      );
      if (request === this.employeeRequest) this.employees.set(response.data?.items ?? []);
    } catch {
      if (request === this.employeeRequest) this.employeesError.set(true);
    } finally {
      if (request === this.employeeRequest) this.employeesLoading.set(false);
    }
  }

  async save() {
    const draft = this.form;
    if (!draft || this.busy() || this.employeesLoading() || this.employeesError()) return;
    if (!draft.accountUUID || !this.employees().some(e => e.employeeUUID === draft.employeeUUID) ||
      (draft.code !== '' && !/^[1-9][0-9]{2,7}$/.test(draft.code)) ||
      !this.profiles.includes(draft.profile) || ![0, 1].includes(draft.status) ||
      ![draft.maxDiscountPercent, draft.commissionPercent].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100)) {
      this.error.set(true);
      return;
    }
    this.busy.set(true);
    this.error.set(false);
    this.pin.set(null);
    try {
      const body = { ...draft };
      if (this.editing) await this.api.put(`customer-portal/pos/sellers/${encodeURIComponent(this.editing)}`, body);
      else await this.api.post('customer-portal/pos/sellers', body);
      this.closeForm();
      await this.load();
    } catch { this.error.set(true); }
    finally { this.busy.set(false); }
  }

  requestAction(kind: 'delete' | 'pin', seller: PosSeller) {
    if (this.busy()) return;
    this.closeForm();
    this.pin.set(null);
    this.pending.set({ kind, seller });
  }

  async confirmAction() {
    const action = this.pending();
    if (!action || this.busy()) return;
    this.busy.set(true);
    this.error.set(false);
    this.pin.set(null);
    try {
      const url = `customer-portal/pos/sellers/${encodeURIComponent(action.seller.sellerUUID)}`;
      if (action.kind === 'delete') await this.api.delete(url);
      else {
        const response = await this.api.post<ApiEnvelope<{ Pin: string }>>(`${url}/pin`, {});
        if (!response.data?.Pin || !/^\d{6}$/.test(response.data.Pin)) throw new Error('Invalid PIN response');
        this.pin.set({ name: action.seller.employeeName, value: response.data.Pin });
      }
      this.pending.set(null);
      await this.load();
    } catch { this.error.set(true); }
    finally { this.busy.set(false); }
  }
}
