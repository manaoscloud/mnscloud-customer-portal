import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiError, ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';

export type VoipAccount = {
  VpaUUID: string;
  VpaName: string;
  VpaKind: string;
  VpaNotes: string | null;
  ExtensionsCount: number;
  TrunksCount: number;
  QueuesCount: number;
  CreatedAt: string;
};

export type VoipExtension = {
  VpeUUID: string;
  VpeExtension: string;
  VpeName: string;
  VpeKind: string;
  VpeStatus: number;
  VpeCallerIdExternal: string | null;
  VpeCallerIdInternal: string | null;
};

export type VoipCdr = {
  VcdUUID: string;
  VcdDirection: string;
  VcdSource: string;
  VcdDestination: string;
  VcdDurationSeconds: number;
  VcdBillsec: number;
  VcdDisposition: string;
  VcdStartTime: string;
  VcdEndTime: string | null;
};

export type VoipPortalNumber = {
  VddUUID: string;
  VddNumber: string;
  Available: number;
  AccountUUID: string | null;
  AccountName: string | null;
  RouteType: string | null;
  RouteTargetName: string | null;
};

export type VoipPortabilityNumberItem = {
  VpiNumber: string;
  VpiStatus: string;
};

export type VoipPortalPortabilityOrder = {
  VpoUUID: string;
  VpoID: string;
  VpoDirection: string;
  VpoStatus: string;
  VpoRequestedAt: string | null;
  VpoScheduledWindowStartAt: string | null;
  VpoScheduledWindowEndAt: string | null;
  VpoCompletedAt: string | null;
  Numbers: VoipPortabilityNumberItem[];
};

type AccountsResponse = {
  items: VoipAccount[];
};

type ExtensionsResponse = {
  items: VoipExtension[];
};

type CdrsResponse = {
  items: VoipCdr[];
};

type NumbersResponse = {
  items: VoipPortalNumber[];
};

type PortabilityOrdersResponse = {
  items: VoipPortalPortabilityOrder[];
};

type Tab = 'extensions' | 'cdrs' | 'numbers' | 'portability';

const ROUTE_TYPE_KEYS = new Set(['extension', 'ivr', 'queue', 'group', 'custom']);
const PORTABILITY_STATUS_KEYS = new Set([
  'requested',
  'scheduled',
  'confirmed',
  'completed',
  'rejected',
  'cancelled',
]);

function isUnavailableError(err: unknown): boolean {
  return (
    (err instanceof ApiError && (err.status === 404 || err.status === 403)) ||
    (typeof err === 'object' && err !== null && 'status' in err &&
      ((err as { status: unknown }).status === 404 || (err as { status: unknown }).status === 403))
  );
}

@Component({
  selector: 'mcp-voip-page',
  standalone: true,
  imports: [CommonModule, DatePipe, MatButtonModule, MatCardModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'voip.title' | transloco }}</h1>
          <p>{{ 'voip.description' | transloco }}</p>
        </div>
      </header>

      @if (error()) {
        <p class="card" role="alert">{{ 'voip.error' | transloco }}</p>
      }
      @if (loading()) {
        <p role="status">{{ 'voip.loading' | transloco }}</p>
      } @else if (!error() && accounts().length === 0 && numbersForbidden() && portabilityForbidden()) {
        <p class="card">{{ 'voip.empty' | transloco }}</p>
      }

      @if (accounts().length > 0) {
        <div class="accounts">
          @for (acc of accounts(); track acc.VpaUUID) {
            <article
              class="card account"
              [class.selected]="selectedAccount()?.VpaUUID === acc.VpaUUID"
              (click)="selectAccount(acc)"
            >
              <span class="icon-badge">
                <mat-icon>phone_in_talk</mat-icon>
              </span>
              <div class="account-details">
                <h2>{{ acc.VpaName }}</h2>
                <div class="meta-row">
                  <small class="counter">{{ acc.ExtensionsCount }} {{ 'voip.extensions' | transloco }}</small>
                  <small class="counter">{{ acc.QueuesCount }} {{ 'voip.queues' | transloco }}</small>
                  <small class="counter">{{ acc.TrunksCount }} {{ 'voip.trunks' | transloco }}</small>
                </div>
              </div>
              <div class="account-status">
                <span class="badge">{{ 'voip.active' | transloco }}</span>
              </div>
            </article>
          }
        </div>
      }

      @if (!loading() && !error() && (accounts().length > 0 || !numbersForbidden() || !portabilityForbidden())) {
        <section class="details-section">
          <header class="details-header">
            @if (selectedAccount(); as acc) {
              <h3>{{ acc.VpaName }}</h3>
            }
            <nav class="tabs" role="tablist">
              @if (selectedAccount()) {
                <button
                  matButton
                  type="button"
                  role="tab"
                  [attr.aria-selected]="activeTab() === 'extensions'"
                  [class.active-tab]="activeTab() === 'extensions'"
                  (click)="setTab('extensions')"
                >
                  <mat-icon>contacts</mat-icon>
                  {{ 'voip.tabExtensions' | transloco }}
                </button>
                @if (!cdrsForbidden()) {
                  <button
                    matButton
                    type="button"
                    role="tab"
                    [attr.aria-selected]="activeTab() === 'cdrs'"
                    [class.active-tab]="activeTab() === 'cdrs'"
                    (click)="setTab('cdrs')"
                  >
                    <mat-icon>history</mat-icon>
                    {{ 'voip.tabCdrs' | transloco }}
                  </button>
                }
              }
              @if (!numbersForbidden()) {
                <button
                  matButton
                  type="button"
                  role="tab"
                  [attr.aria-selected]="activeTab() === 'numbers'"
                  [class.active-tab]="activeTab() === 'numbers'"
                  (click)="setTab('numbers')"
                >
                  <mat-icon>dialpad</mat-icon>
                  {{ 'voip.tabNumbers' | transloco }}
                </button>
              }
              @if (!portabilityForbidden()) {
                <button
                  matButton
                  type="button"
                  role="tab"
                  [attr.aria-selected]="activeTab() === 'portability'"
                  [class.active-tab]="activeTab() === 'portability'"
                  (click)="setTab('portability')"
                >
                  <mat-icon>swap_horiz</mat-icon>
                  {{ 'voip.tabPortability' | transloco }}
                </button>
              }
            </nav>
          </header>

          @if (activeTab() === 'extensions' && selectedAccount()) {
            @if (loadingExtensions()) {
              <p role="status">{{ 'voip.loadingExtensions' | transloco }}</p>
            } @else if (extensions().length === 0) {
              <p class="card">{{ 'voip.emptyExtensions' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.extensionNumber' | transloco }}</th>
                      <th>{{ 'voip.extensionName' | transloco }}</th>
                      <th>{{ 'voip.extensionCallerId' | transloco }}</th>
                      <th>{{ 'voip.extensionKind' | transloco }}</th>
                      <th>{{ 'voip.extensionStatus' | transloco }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (ext of extensions(); track ext.VpeUUID) {
                      <tr>
                        <td><strong>{{ ext.VpeExtension }}</strong></td>
                        <td>{{ ext.VpeName }}</td>
                        <td>{{ ext.VpeCallerIdExternal || ext.VpeCallerIdInternal || '—' }}</td>
                        <td><span class="badge">{{ ext.VpeKind }}</span></td>
                        <td>
                          <span class="badge" [class.badge-active]="ext.VpeStatus === 1">
                            {{ ext.VpeStatus === 1 ? ('voip.active' | transloco) : ('voip.inactive' | transloco) }}
                          </span>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          @if (activeTab() === 'cdrs' && selectedAccount() && !cdrsForbidden()) {
            @if (loadingCdrs()) {
              <p role="status">{{ 'voip.loadingCdrs' | transloco }}</p>
            } @else if (cdrs().length === 0) {
              <p class="card">{{ 'voip.emptyCdrs' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.cdrDate' | transloco }}</th>
                      <th>{{ 'voip.cdrSource' | transloco }}</th>
                      <th>{{ 'voip.cdrDestination' | transloco }}</th>
                      <th>{{ 'voip.cdrDirection' | transloco }}</th>
                      <th>{{ 'voip.cdrDuration' | transloco }}</th>
                      <th>{{ 'voip.cdrDisposition' | transloco }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (cdr of cdrs(); track cdr.VcdUUID) {
                      <tr>
                        <td>{{ cdr.VcdStartTime | date: 'short' }}</td>
                        <td>{{ cdr.VcdSource }}</td>
                        <td>{{ cdr.VcdDestination }}</td>
                        <td><span class="badge">{{ cdr.VcdDirection }}</span></td>
                        <td>{{ cdr.VcdBillsec }}s</td>
                        <td>
                          <span class="badge" [class.badge-active]="cdr.VcdDisposition === 'ANSWERED'">
                            {{ cdr.VcdDisposition }}
                          </span>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          @if (activeTab() === 'numbers' && !numbersForbidden()) {
            @if (loadingNumbers()) {
              <p role="status">{{ 'voip.loadingNumbers' | transloco }}</p>
            } @else if (numbersError()) {
              <p class="card" role="alert">{{ 'voip.numbersError' | transloco }}</p>
            } @else if (numbers().length === 0) {
              <p class="card">{{ 'voip.emptyNumbers' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.numberColumn' | transloco }}</th>
                      <th>{{ 'voip.numberStatus' | transloco }}</th>
                      <th>{{ 'voip.numberRingsAt' | transloco }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (num of numbers(); track num.VddUUID) {
                      <tr>
                        <td><strong>{{ num.VddNumber }}</strong></td>
                        <td>
                          <span
                            class="badge"
                            [class.badge-active]="num.Available === 1"
                            [class.badge-suspended]="num.Available !== 1"
                          >
                            {{ num.Available === 1 ? ('voip.active' | transloco) : ('voip.suspended' | transloco) }}
                          </span>
                        </td>
                        <td>
                          @if (hasDestination(num)) {
                            <span>
                              @if (num.AccountName) {
                                <strong>{{ num.AccountName }}</strong>
                              }
                              @if (routeTypeKey(num.RouteType); as rtKey) {
                                <span> · {{ rtKey | transloco }}</span>
                              } @else if (num.RouteType) {
                                <span> · {{ num.RouteType }}</span>
                              }
                              @if (num.RouteTargetName) {
                                <span>: {{ num.RouteTargetName }}</span>
                              }
                            </span>
                          } @else {
                            <span class="muted">{{ 'voip.noDestination' | transloco }}</span>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          @if (activeTab() === 'portability' && !portabilityForbidden()) {
            @if (loadingPortability()) {
              <p role="status">{{ 'voip.loadingPortability' | transloco }}</p>
            } @else if (portabilityError()) {
              <p class="card" role="alert">{{ 'voip.portabilityError' | transloco }}</p>
            } @else if (portabilityOrders().length === 0) {
              <p class="card">{{ 'voip.emptyPortability' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.portabilityId' | transloco }}</th>
                      <th>{{ 'voip.portabilityDirection' | transloco }}</th>
                      <th>{{ 'voip.portabilityStatus' | transloco }}</th>
                      <th>{{ 'voip.portabilityRequestedAt' | transloco }}</th>
                      <th>{{ 'voip.portabilityWindow' | transloco }}</th>
                      <th>{{ 'voip.portabilityNumbers' | transloco }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (order of portabilityOrders(); track order.VpoUUID) {
                      <tr>
                        <td><strong>{{ order.VpoID }}</strong></td>
                        <td>
                          <span class="badge">
                            @if (portabilityDirectionKey(order.VpoDirection); as dirKey) {
                              {{ dirKey | transloco }}
                            } @else {
                              {{ order.VpoDirection }}
                            }
                          </span>
                        </td>
                        <td>
                          <span class="badge" [class.badge-active]="isPortabilityCompleted(order.VpoStatus)">
                            @if (portabilityStatusKey(order.VpoStatus); as statusKey) {
                              {{ statusKey | transloco }}
                            } @else {
                              {{ order.VpoStatus }}
                            }
                          </span>
                        </td>
                        <td>{{ order.VpoRequestedAt ? (order.VpoRequestedAt | date: 'short') : '—' }}</td>
                        <td>
                          @if (order.VpoScheduledWindowStartAt || order.VpoScheduledWindowEndAt) {
                            {{ order.VpoScheduledWindowStartAt ? (order.VpoScheduledWindowStartAt | date: 'short') : '—' }}
                            @if (order.VpoScheduledWindowEndAt) {
                              – {{ order.VpoScheduledWindowEndAt | date: 'short' }}
                            }
                          } @else {
                            —
                          }
                        </td>
                        <td>
                          @if (order.Numbers.length > 0) {
                            <div class="portability-numbers">
                              @for (item of order.Numbers; track item.VpiNumber) {
                                <span class="number-chip">
                                  <span>{{ item.VpiNumber }}</span>
                                  <small class="badge">
                                    @if (portabilityStatusKey(item.VpiStatus); as itemStatusKey) {
                                      {{ itemStatusKey | transloco }}
                                    } @else {
                                      {{ item.VpiStatus }}
                                    }
                                  </small>
                                </span>
                              }
                            </div>
                          } @else {
                            —
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }
        </section>
      }
    </section>
  `,
  styles: [`
    .accounts {
      display: grid;
      gap: 16px;
      margin-bottom: 24px;
    }
    .account {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      padding: 20px;
      cursor: pointer;
      border: 2px solid transparent;
      transition: border-color 0.2s ease;
    }
    .account.selected {
      border-color: var(--primary, #1976d2);
    }
    .account-details {
      min-width: 0;
      flex: 1 1 220px;
      overflow-wrap: anywhere;
    }
    .meta-row {
      display: flex;
      gap: 12px;
      margin-top: 4px;
    }
    .counter {
      color: var(--text-secondary, #666);
      font-weight: 500;
    }
    h2 {
      font-size: 1.1rem;
      margin: 0 0 4px;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 500;
      background: var(--surface-container, rgba(0, 0, 0, 0.05));
    }
    .badge-active {
      background: rgba(46, 125, 50, 0.15);
      color: #2e7d32;
    }
    .badge-suspended {
      background: rgba(198, 40, 40, 0.12);
      color: #c62828;
    }
    .muted {
      color: var(--text-secondary, #666);
    }
    .portability-numbers {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .number-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .details-section {
      margin-top: 24px;
    }
    .details-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 16px;
    }
    .tabs {
      display: flex;
      gap: 8px;
    }
    .active-tab {
      background-color: var(--surface-container-high, rgba(0, 0, 0, 0.08));
    }
    .table-container {
      overflow-x: auto;
      padding: 0;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    .data-table th, .data-table td {
      padding: 12px 16px;
      border-bottom: 1px solid var(--outline-variant, rgba(0, 0, 0, 0.08));
    }
    .data-table th {
      font-weight: 600;
      background: var(--surface-container-low, rgba(0, 0, 0, 0.02));
    }
  `],
})
export class VoipPageComponent {
  private readonly api = inject(ApiService);

  readonly accounts = signal<VoipAccount[]>([]);
  readonly selectedAccount = signal<VoipAccount | null>(null);
  readonly activeTab = signal<Tab>('extensions');

  readonly extensions = signal<VoipExtension[]>([]);
  readonly cdrs = signal<VoipCdr[]>([]);
  readonly numbers = signal<VoipPortalNumber[]>([]);
  readonly portabilityOrders = signal<VoipPortalPortabilityOrder[]>([]);

  readonly loading = signal(true);
  readonly loadingExtensions = signal(false);
  readonly loadingCdrs = signal(false);
  readonly loadingNumbers = signal(false);
  readonly loadingPortability = signal(false);
  readonly error = signal(false);
  readonly numbersError = signal(false);
  readonly portabilityError = signal(false);
  readonly cdrsForbidden = signal(false);
  readonly numbersForbidden = signal(false);
  readonly portabilityForbidden = signal(false);

  constructor() {
    void this.loadAccounts();
  }

  async loadAccounts() {
    this.loading.set(true);
    this.error.set(false);
    try {
      await Promise.all([
        this.fetchAccounts(),
        this.loadNumbers(),
        this.loadPortabilityOrders(),
      ]);
      this.ensureValidActiveTab();
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  private async fetchAccounts() {
    try {
      const response = await this.api.get<ApiEnvelope<AccountsResponse>>('customer-portal/voip/accounts');
      const items = response.data?.items ?? [];
      this.accounts.set(items);
      if (items.length > 0 && !this.selectedAccount()) {
        await this.selectAccount(items[0]);
      }
    } catch (err) {
      if (isUnavailableError(err)) {
        this.accounts.set([]);
        return;
      }
      throw err;
    }
  }

  async selectAccount(account: VoipAccount) {
    this.selectedAccount.set(account);
    this.cdrsForbidden.set(false);
    await Promise.all([
      this.loadExtensions(account.VpaUUID),
      this.loadCdrs(account.VpaUUID),
    ]);
  }

  setTab(tab: Tab) {
    this.activeTab.set(tab);
    if (tab === 'extensions' || tab === 'cdrs') {
      const acc = this.selectedAccount();
      if (acc) {
        void this.refreshAccountTab(acc.VpaUUID);
      }
    } else if (tab === 'numbers') {
      void this.loadNumbers();
    } else if (tab === 'portability') {
      void this.loadPortabilityOrders();
    }
  }

  private ensureValidActiveTab() {
    const tab = this.activeTab();
    const hasAccount = this.accounts().length > 0;
    if ((tab === 'extensions' || tab === 'cdrs') && !hasAccount) {
      if (!this.numbersForbidden()) {
        this.activeTab.set('numbers');
      } else if (!this.portabilityForbidden()) {
        this.activeTab.set('portability');
      }
      return;
    }
    if (tab === 'cdrs' && this.cdrsForbidden()) {
      this.activeTab.set('extensions');
      return;
    }
    if (tab === 'numbers' && this.numbersForbidden()) {
      this.activeTab.set(hasAccount ? 'extensions' : 'portability');
      return;
    }
    if (tab === 'portability' && this.portabilityForbidden()) {
      this.activeTab.set(hasAccount ? 'extensions' : 'numbers');
    }
  }

  private async refreshAccountTab(accountUUID: string) {
    if (this.activeTab() === 'extensions') {
      await this.loadExtensions(accountUUID);
    } else if (this.activeTab() === 'cdrs') {
      await this.loadCdrs(accountUUID);
    }
  }

  private markUnavailable(setForbidden: (forbidden: boolean) => void) {
    setForbidden(true);
    this.ensureValidActiveTab();
  }

  async loadExtensions(accountUUID: string) {
    this.loadingExtensions.set(true);
    try {
      const response = await this.api.get<ApiEnvelope<ExtensionsResponse>>(
        `customer-portal/voip/extensions?accountUUID=${accountUUID}`
      );
      this.extensions.set(response.data?.items ?? []);
    } catch {
      this.extensions.set([]);
    } finally {
      this.loadingExtensions.set(false);
    }
  }

  async loadCdrs(accountUUID: string) {
    this.loadingCdrs.set(true);
    try {
      const response = await this.api.get<ApiEnvelope<CdrsResponse>>(
        `customer-portal/voip/cdrs?accountUUID=${accountUUID}`
      );
      this.cdrsForbidden.set(false);
      this.cdrs.set(response.data?.items ?? []);
    } catch (err) {
      this.cdrs.set([]);
      if (isUnavailableError(err)) {
        this.markUnavailable((forbidden) => this.cdrsForbidden.set(forbidden));
      }
    } finally {
      this.loadingCdrs.set(false);
    }
  }

  async loadNumbers() {
    this.loadingNumbers.set(true);
    this.numbersError.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<NumbersResponse>>('customer-portal/voip/numbers');
      this.numbersForbidden.set(false);
      this.numbers.set(response.data?.items ?? []);
    } catch (err) {
      this.numbers.set([]);
      if (isUnavailableError(err)) {
        this.markUnavailable((forbidden) => this.numbersForbidden.set(forbidden));
      } else {
        this.numbersError.set(true);
      }
    } finally {
      this.loadingNumbers.set(false);
    }
  }

  async loadPortabilityOrders() {
    this.loadingPortability.set(true);
    this.portabilityError.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<PortabilityOrdersResponse>>(
        'customer-portal/voip/portability-orders'
      );
      this.portabilityForbidden.set(false);
      this.portabilityOrders.set(response.data?.items ?? []);
    } catch (err) {
      this.portabilityOrders.set([]);
      if (isUnavailableError(err)) {
        this.markUnavailable((forbidden) => this.portabilityForbidden.set(forbidden));
      } else {
        this.portabilityError.set(true);
      }
    } finally {
      this.loadingPortability.set(false);
    }
  }

  hasDestination(num: VoipPortalNumber): boolean {
    return Boolean(num.AccountName || num.RouteType || num.RouteTargetName);
  }

  routeTypeKey(routeType: string | null): string | null {
    if (!routeType) return null;
    const normalized = routeType.trim().toLowerCase();
    return ROUTE_TYPE_KEYS.has(normalized) ? `voip.routeType.${normalized}` : null;
  }

  portabilityDirectionKey(direction: string): string | null {
    const normalized = direction.trim().toLowerCase();
    if (normalized === 'in' || normalized === 'inbound' || normalized === 'port_in') {
      return 'voip.portabilityDirectionIn';
    }
    if (normalized === 'out' || normalized === 'outbound' || normalized === 'port_out') {
      return 'voip.portabilityDirectionOut';
    }
    return null;
  }

  portabilityStatusKey(status: string): string | null {
    const normalized = status.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return PORTABILITY_STATUS_KEYS.has(normalized) ? `voip.portabilityStatusMap.${normalized}` : null;
  }

  isPortabilityCompleted(status: string): boolean {
    const normalized = status.trim().toLowerCase();
    return normalized === 'completed';
  }
}
