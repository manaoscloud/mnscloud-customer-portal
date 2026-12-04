import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { NAV_SECTIONS } from '../../core/navigation/portal-menu';
import {
  filterMenu,
  PortalNavigationService,
} from '../../core/navigation/portal-navigation.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { CustomerBoleto } from '../financial/financial-page.component';
import { addressRows, memoryLabel, serverState, type VpsServer } from '../vps/vps.model';
import {
  chargeTotals,
  dueTime,
  openCharges,
  serverTotals,
  type DashboardSummary,
} from './dashboard.model';

/** Servers and charges listed on the dashboard; the full lists stay on their pages. */
const LIST_LIMIT = 5;

@Component({
  selector: 'mcp-dashboard-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <span class="eyebrow">{{ 'dashboard.eyebrow' | transloco }}</span>
          <h1>{{ 'dashboard.title' | transloco }}</h1>
          <p>{{ 'dashboard.greeting' | transloco: { name: displayName() } }}</p>
        </div>
        <button matButton="outlined" type="button" (click)="load()" [disabled]="loading()">
          <mat-icon>refresh</mat-icon>
          {{ 'dashboard.refresh' | transloco }}
        </button>
      </header>

      <div class="kpis">
        <a class="kpi card" routerLink="/services">
          <span class="icon-badge"><mat-icon>inventory_2</mat-icon></span>
          <span class="kpi-label">{{ 'dashboard.activeServices' | transloco }}</span>
          <strong>{{ summary()?.activeServices ?? 0 }}</strong>
          <small>{{ 'dashboard.activeServicesHint' | transloco }}</small>
        </a>
        @if (showServers()) {
          <a class="kpi card" routerLink="/vps">
            <span class="icon-badge"><mat-icon>dns</mat-icon></span>
            <span class="kpi-label">{{ 'dashboard.servers' | transloco }}</span>
            <strong>{{ totals().total }}</strong>
            <small>
              {{
                'dashboard.serversRunning'
                  | transloco: { running: totals().running, total: totals().total }
              }}
            </small>
          </a>
        }
        <a class="kpi card" routerLink="/financial" [class.alert]="charges().overdue > 0">
          <span class="icon-badge"><mat-icon>receipt_long</mat-icon></span>
          <span class="kpi-label">{{ 'dashboard.financialItems' | transloco }}</span>
          <strong>{{ summary()?.openFinancialItems ?? 0 }}</strong>
          <small>
            @if (charges().overdue > 0) {
              {{ 'dashboard.overdueCount' | transloco: { count: charges().overdue } }}
            } @else if (charges().amount > 0) {
              {{ 'dashboard.openAmount' | transloco: { amount: money(charges().amount) } }}
            } @else {
              {{ 'dashboard.allPaid' | transloco }}
            }
          </small>
        </a>
        <a class="kpi card" routerLink="/support">
          <span class="icon-badge"><mat-icon>support_agent</mat-icon></span>
          <span class="kpi-label">{{ 'dashboard.openTickets' | transloco }}</span>
          <strong>{{ summary()?.openTickets ?? 0 }}</strong>
          <small>{{ 'dashboard.openTicketsHint' | transloco }}</small>
        </a>
      </div>

      @if (error()) {
        <p class="card notice" role="alert">
          <mat-icon>error</mat-icon>
          {{ 'dashboard.error' | transloco }}
        </p>
      }

      <div class="panels">
        @if (showServers() && servers(); as list) {
          <article class="card panel servers-panel">
            <header class="panel-head">
              <h2>
                <mat-icon>dns</mat-icon>
                {{ 'dashboard.serversTitle' | transloco }}
              </h2>
              <a matButton routerLink="/vps">
                {{ 'dashboard.seeAll' | transloco }}
                <mat-icon iconPositionEnd>chevron_right</mat-icon>
              </a>
            </header>
            @if (list.length === 0) {
              <p class="empty">{{ 'dashboard.serversEmpty' | transloco }}</p>
            } @else {
              <ul class="server-list">
                @for (server of list.slice(0, listLimit); track server.HviUUID) {
                  <li>
                    <a routerLink="/vps" class="server-row">
                      <span class="state-dot" [attr.data-state]="state(server)"></span>
                      <span class="server-name">
                        <strong [title]="server.HviName">{{ server.HviName }}</strong>
                        <small>
                          {{ 'vps.state.' + state(server) | transloco }}
                          @if (server.PlanName) {
                            · {{ server.PlanName }}
                          }
                        </small>
                      </span>
                      <code class="server-ip">{{ address(server) }}</code>
                      <span class="server-specs">{{ specs(server) }}</span>
                    </a>
                  </li>
                }
              </ul>
              <footer class="totals">
                <span>{{ 'dashboard.contracted' | transloco }}</span>
                <span class="chips">
                  <span class="chip"><mat-icon>memory</mat-icon>{{ totals().vcpus }} vCPU</span>
                  <span class="chip">
                    <mat-icon>developer_board</mat-icon>{{ round(totals().memoryGb) }} GB RAM
                  </span>
                  <span class="chip">
                    <mat-icon>storage</mat-icon>{{ totals().diskGb }} GB
                    {{ 'dashboard.diskShort' | transloco }}
                  </span>
                </span>
              </footer>
            }
          </article>
        }

        @if (showCharges()) {
          <article class="card panel">
            <header class="panel-head">
              <h2>
                <mat-icon>receipt_long</mat-icon>
                {{ 'dashboard.chargesTitle' | transloco }}
              </h2>
              <a matButton routerLink="/financial">
                {{ 'dashboard.seeAll' | transloco }}
                <mat-icon iconPositionEnd>chevron_right</mat-icon>
              </a>
            </header>
            @if (upcoming().length === 0) {
              <div class="all-clear">
                <mat-icon>check_circle</mat-icon>
                <span>{{ 'dashboard.chargesEmpty' | transloco }}</span>
              </div>
            } @else {
              <ul class="charge-list">
                @for (charge of upcoming().slice(0, listLimit); track charge.uuid) {
                  <li>
                    <a routerLink="/financial" class="charge-row">
                      <span class="charge-title">
                        <strong [title]="charge.title">{{ charge.title }}</strong>
                        <small>{{
                          'dashboard.dueOn' | transloco: { date: date(charge.dueDate) }
                        }}</small>
                      </span>
                      <span class="charge-value">
                        <strong>{{ money(charge.amount) }}</strong>
                        <span class="status" [attr.data-status]="charge.status">
                          {{ 'financial.status.' + charge.status | transloco }}
                        </span>
                      </span>
                    </a>
                  </li>
                }
              </ul>
              <footer class="totals">
                <span>{{ 'dashboard.openTotal' | transloco }}</span>
                <strong>{{ money(charges().amount) }}</strong>
              </footer>
            }
          </article>
        }

        <article class="card panel">
          <header class="panel-head">
            <h2>
              <mat-icon>badge</mat-icon>
              {{ 'dashboard.accountTitle' | transloco }}
            </h2>
            <a matButton routerLink="/profile">
              {{ 'nav.profile' | transloco }}
              <mat-icon iconPositionEnd>chevron_right</mat-icon>
            </a>
          </header>
          <dl class="account">
            <div>
              <dt>{{ 'dashboard.accountName' | transloco }}</dt>
              <dd [title]="displayName()">{{ displayName() }}</dd>
            </div>
            @if (auth.user()?.email; as email) {
              <div>
                <dt>{{ 'dashboard.accountEmail' | transloco }}</dt>
                <dd [title]="email">{{ email }}</dd>
              </div>
            }
            @if (auth.user()?.role; as role) {
              <div>
                <dt>{{ 'dashboard.accountRole' | transloco }}</dt>
                <dd>{{ 'role.' + role | transloco }}</dd>
              </div>
            }
          </dl>
          <div class="help">
            <mat-icon>support_agent</mat-icon>
            <div>
              <strong>{{ 'dashboard.helpTitle' | transloco }}</strong>
              <p>{{ 'dashboard.helpText' | transloco }}</p>
              <div class="help-actions">
                <a matButton="outlined" routerLink="/support">{{ 'nav.support' | transloco }}</a>
                <a matButton="tonal" routerLink="/assistant">
                  <mat-icon>smart_toy</mat-icon>
                  {{ 'nav.assistant' | transloco }}
                </a>
              </div>
            </div>
          </div>
        </article>

        <article class="card panel">
          <header class="panel-head">
            <h2>
              <mat-icon>bolt</mat-icon>
              {{ 'dashboard.shortcutsTitle' | transloco }}
            </h2>
          </header>
          <nav class="shortcuts" [attr.aria-label]="'dashboard.shortcutsTitle' | transloco">
            @for (item of shortcuts(); track item.path) {
              <a [routerLink]="item.path" class="shortcut">
                <mat-icon>{{ item.icon }}</mat-icon>
                <span>{{ item.label | transloco }}</span>
              </a>
            }
          </nav>
        </article>
      </div>
    </section>
  `,
  styles: `
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .kpi {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 2px 14px;
      padding: 18px 20px;
      color: inherit;
      text-decoration: none;
      transition: border-color 120ms ease;
    }
    .kpi:hover {
      border-color: var(--mat-sys-primary);
    }
    .kpi:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 2px;
    }
    .kpi .icon-badge {
      grid-row: span 3;
      align-self: start;
    }
    .kpi-label {
      color: var(--muted);
      font-size: 13px;
      font-weight: 550;
    }
    .kpi strong {
      font-size: 28px;
      line-height: 1.15;
      font-weight: 700;
    }
    .kpi small {
      overflow: hidden;
      color: var(--muted);
      font-size: 12px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .kpi.alert small {
      color: var(--danger);
      font-weight: 600;
    }
    .kpi.alert .icon-badge {
      color: var(--danger);
      background: var(--danger-container);
    }
    .notice {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 20px;
      padding: 14px 16px;
      color: var(--danger);
    }
    .panels {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 16px;
    }
    .panel {
      display: flex;
      flex-direction: column;
      grid-column: span 6;
      min-width: 0;
      padding: 18px 20px;
    }
    .servers-panel {
      grid-column: span 7;
    }
    .servers-panel + .panel {
      grid-column: span 5;
    }
    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 40px;
      margin-bottom: 8px;
    }
    .panel-head h2 {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: 15px;
      font-weight: 650;
    }
    .panel-head h2 mat-icon {
      color: var(--mat-sys-primary);
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    .empty {
      margin: 8px 0;
      color: var(--muted);
    }
    ul {
      display: grid;
      margin: 0 0 12px;
      padding: 0;
      list-style: none;
    }
    li + li {
      border-top: 1px solid var(--border);
    }
    .server-row,
    .charge-row {
      display: grid;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      padding: 8px 6px;
      border-radius: 8px;
      color: inherit;
      text-decoration: none;
    }
    .server-row:hover,
    .charge-row:hover {
      background: var(--surface-muted);
    }
    .server-row {
      grid-template-columns: 10px minmax(0, 1fr) 140px 180px;
    }
    .state-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--muted);
    }
    .state-dot[data-state='running'] {
      background: var(--success);
      box-shadow: 0 0 0 3px var(--success-container);
    }
    .state-dot[data-state='pending'] {
      background: var(--warning);
    }
    .state-dot[data-state='held'] {
      background: var(--danger);
    }
    .server-name,
    .charge-title {
      display: grid;
      min-width: 0;
    }
    .server-name strong,
    .charge-title strong {
      overflow: hidden;
      font-size: 14px;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    small {
      overflow: hidden;
      color: var(--muted);
      font-size: 12px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .server-ip {
      overflow: hidden;
      font-size: 13px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .server-specs {
      overflow: hidden;
      color: var(--muted);
      font-size: 12px;
      text-align: right;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .charge-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .charge-value {
      display: grid;
      justify-items: end;
      gap: 2px;
    }
    .charge-value strong {
      font-size: 14px;
      white-space: nowrap;
    }
    .status {
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--warning);
      background: var(--warning-container);
    }
    .status[data-status='overdue'] {
      color: var(--danger);
      background: var(--danger-container);
    }
    .totals {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 13px;
    }
    .totals strong {
      color: var(--text);
      font-size: 15px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 10px;
      border-radius: 999px;
      color: var(--text);
      background: var(--neutral-container);
      font-size: 12px;
      font-weight: 550;
      white-space: nowrap;
    }
    .chip mat-icon {
      color: var(--mat-sys-primary);
      font-size: 14px;
      width: 14px;
      height: 14px;
    }
    .all-clear {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 24px 8px;
      color: var(--muted);
      text-align: center;
    }
    .all-clear mat-icon {
      color: var(--success);
      font-size: 36px;
      width: 36px;
      height: 36px;
    }
    .account {
      display: grid;
      margin: 0;
    }
    .account div {
      display: grid;
      grid-template-columns: 120px minmax(0, 1fr);
      align-items: center;
      gap: 12px;
      min-height: 40px;
    }
    .account div + div {
      border-top: 1px dashed var(--border);
    }
    .account dt {
      color: var(--muted);
      font-size: 13px;
    }
    .account dd {
      overflow: hidden;
      margin: 0;
      font-weight: 550;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .help {
      display: flex;
      gap: 12px;
      margin-top: auto;
      padding: 14px;
      border-radius: 12px;
      background: var(--surface-muted);
    }
    .help > mat-icon {
      flex: none;
      color: var(--mat-sys-primary);
    }
    .help strong {
      font-size: 14px;
    }
    .help p {
      margin: 2px 0 10px;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.45;
    }
    .help-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .account {
      margin-bottom: 16px;
    }
    .shortcuts {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 8px;
    }
    .shortcut {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 8px 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      color: inherit;
      font-size: 13px;
      font-weight: 550;
      text-decoration: none;
    }
    .shortcut span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .shortcut:hover {
      border-color: var(--mat-sys-primary);
      background: var(--surface-muted);
    }
    .shortcut mat-icon {
      flex: none;
      color: var(--mat-sys-primary);
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    @media (max-width: 1100px) {
      .panel,
      .servers-panel,
      .servers-panel + .panel {
        grid-column: 1 / -1;
      }
    }
    @media (max-width: 600px) {
      .server-row {
        grid-template-columns: 10px minmax(0, 1fr) auto;
      }
      .server-ip {
        max-width: 140px;
      }
      .server-specs {
        display: none;
      }
    }
  `,
})
export class DashboardPageComponent {
  private readonly api = inject(ApiService);
  private readonly i18n = inject(PortalI18nService);
  private readonly navigation = inject(PortalNavigationService);
  readonly auth = inject(AuthService);
  readonly summary = signal<DashboardSummary | null>(null);
  /** Null while not loaded or when the section is unavailable to this customer. */
  readonly servers = signal<VpsServer[] | null>(null);
  readonly boletos = signal<CustomerBoleto[] | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly listLimit = LIST_LIMIT;

  /** Panels follow the menu: a section hidden from this customer shows no panel. */
  readonly showServers = computed(
    () => this.servers() !== null && !this.navigation.hidden().has('vps'),
  );
  readonly showCharges = computed(
    () => this.boletos() !== null && !this.navigation.hidden().has('financial'),
  );
  readonly totals = computed(() => serverTotals(this.servers() ?? []));
  readonly upcoming = computed(() => openCharges(this.boletos() ?? []));
  readonly charges = computed(() => chargeTotals(this.upcoming()));
  readonly shortcuts = computed(() =>
    filterMenu(NAV_SECTIONS, this.navigation.hidden())
      .flatMap((section) => section.items)
      .filter((item) => item.path !== '/dashboard'),
  );
  readonly displayName = computed(() => {
    const user = this.auth.user();
    this.i18n.language();
    return user?.name || user?.username || user?.email || this.i18n.t('app.customer');
  });

  readonly state = serverState;

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    const [summary, servers, boletos] = await Promise.allSettled([
      this.api.get<ApiEnvelope<{ summary: DashboardSummary }>>('customer-portal/dashboard/summary'),
      this.api.get<ApiEnvelope<{ items: VpsServer[] }>>('customer-portal/vps/instances'),
      this.api.get<ApiEnvelope<{ items: CustomerBoleto[] }>>('customer-portal/financial/boletos'),
    ]);
    if (summary.status === 'fulfilled') this.summary.set(summary.value.data?.summary ?? null);
    this.error.set(summary.status === 'rejected');
    // A section this customer does not have answers with an error: its panel stays hidden.
    this.servers.set(servers.status === 'fulfilled' ? (servers.value.data?.items ?? []) : null);
    this.boletos.set(boletos.status === 'fulfilled' ? (boletos.value.data?.items ?? []) : null);
    this.loading.set(false);
  }

  /** "2 vCPU · 4 GB RAM · 80 GB" with only the resources the server reports. */
  specs(server: VpsServer): string {
    const memory = memoryLabel(server.MemoryMb);
    return [
      server.Vcpus ? `${server.Vcpus} vCPU` : null,
      memory ? `${memory} RAM` : null,
      server.DiskGb ? `${server.DiskGb} GB` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** First address of the server (public, then private), for the summary row. */
  address(server: VpsServer): string {
    return addressRows(server).find((row) => row.label !== 'vps.user')?.value ?? '—';
  }

  money(value: number): string {
    return this.i18n.formatCurrency(Number(value) || 0);
  }

  date(value: string): string {
    const time = dueTime(value);
    return Number.isFinite(time) ? this.i18n.formatDate(new Date(time)) : '—';
  }

  round(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }
}
