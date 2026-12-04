import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiError, ApiService } from '../../services/api.service';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import type { ApiEnvelope } from '../../models/session.model';
import { VpsConsoleComponent } from './vps-console.component';
import { VpsMetricsComponent } from './vps-metrics.component';
import { VpsNetworkComponent } from './vps-network.component';
import { VpsSnapshotsComponent } from './vps-snapshots.component';
import { VpsVpnComponent } from './vps-vpn.component';
import {
  addressRows,
  diskBurstRate,
  diskLimitsView,
  memoryLabel,
  powerActions,
  serverState,
  type VpsDiskLimitsView,
  type VpsPowerAction,
  type VpsServer,
} from './vps.model';

const POWER_ICONS: Record<VpsPowerAction, string> = {
  start: 'play_arrow',
  stop: 'power_settings_new',
  reboot: 'restart_alt',
};
/** While a server changes state the list refreshes every 5 s, at most for 2 minutes. */
const REFRESH_MS = 5_000;
const REFRESH_LIMIT = 24;

@Component({
  selector: 'mcp-vps-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslocoPipe,
    VpsConsoleComponent,
    VpsMetricsComponent,
    VpsNetworkComponent,
    VpsSnapshotsComponent,
    VpsVpnComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'vps.title' | transloco }}</h1>
          <p>{{ 'vps.description' | transloco }}</p>
        </div>
        <button matButton="outlined" type="button" (click)="load()" [disabled]="loading()">
          <mat-icon>refresh</mat-icon>
          {{ 'vps.refresh' | transloco }}
        </button>
      </header>

      @if (error()) {
        <p class="card notice" role="alert">{{ 'vps.error' | transloco }}</p>
      } @else if (loading() && servers().length === 0) {
        <p role="status">{{ 'vps.loading' | transloco }}</p>
      } @else if (servers().length === 0) {
        <div class="card empty-state">
          <mat-icon>dns</mat-icon>
          <p>{{ 'vps.empty' | transloco }}</p>
        </div>
      }

      <div class="servers">
        @for (server of servers(); track server.HviUUID) {
          <article class="card server" [attr.data-state]="state(server)">
            <header class="head">
              <span class="icon-badge"><mat-icon>dns</mat-icon></span>
              <div class="name">
                <h2 [title]="server.HviName">{{ server.HviName }}</h2>
                <div class="meta">
                  <span class="state" [attr.data-state]="state(server)">
                    <span class="dot" aria-hidden="true"></span>
                    {{ 'vps.state.' + state(server) | transloco }}
                  </span>
                  @if (server.PlanName) {
                    <span class="plan" [title]="server.PlanName">{{ server.PlanName }}</span>
                  }
                </div>
              </div>
            </header>

            @if (server.PowerHeld === 1) {
              <p class="hint">
                <mat-icon>warning</mat-icon>
                {{ 'vps.heldHint' | transloco }}
              </p>
            }

            @if (server.Vcpus || memory(server) || server.DiskGb) {
              <div class="specs" [attr.aria-label]="'vps.resources' | transloco">
                <div class="spec">
                  <mat-icon>memory</mat-icon>
                  <strong>{{ server.Vcpus || '—' }}</strong>
                  <span>vCPU</span>
                </div>
                <div class="spec">
                  <mat-icon>developer_board</mat-icon>
                  <strong>{{ memory(server) || '—' }}</strong>
                  <span>RAM</span>
                </div>
                <div class="spec">
                  <mat-icon>storage</mat-icon>
                  <strong>{{ server.DiskGb ? server.DiskGb + ' GB' : '—' }}</strong>
                  <span>{{ 'vps.diskLimits.label' | transloco }}</span>
                </div>
              </div>
            }

            <dl class="details">
              @for (row of addresses(server); track row.label) {
                <div class="row">
                  <dt>{{ row.label | transloco }}</dt>
                  <dd>
                    <code [title]="row.value">{{ row.value }}</code>
                    <button
                      matIconButton
                      class="copy"
                      type="button"
                      (click)="copy(row.value)"
                      [matTooltip]="'vps.copy' | transloco"
                      [attr.aria-label]="'vps.copy' | transloco"
                    >
                      <mat-icon>content_copy</mat-icon>
                    </button>
                  </dd>
                </div>
              }
            </dl>

            @if (diskLimits(server); as limits) {
              <div class="disk-limits">
                <span class="disk-limits-label">
                  <mat-icon>speed</mat-icon>
                  {{ 'vps.diskLimits.performance' | transloco }}
                </span>
                @if (limits.iops && limits.mbps) {
                  <span>
                    {{ 'vps.diskLimits.both' | transloco: { iops: limits.iops, mbps: limits.mbps } }}
                  </span>
                } @else if (limits.iops) {
                  <span>{{ 'vps.diskLimits.iops' | transloco: { iops: limits.iops } }}</span>
                } @else if (limits.mbps) {
                  <span>{{ 'vps.diskLimits.mbps' | transloco: { mbps: limits.mbps } }}</span>
                }
                @if (burstRate(limits); as burst) {
                  <small class="disk-limits-burst">
                    @if (limits.burstSeconds) {
                      {{
                        'vps.diskLimits.burstFor'
                          | transloco: { rate: burst, seconds: limits.burstSeconds }
                      }}
                    } @else {
                      {{ 'vps.diskLimits.burst' | transloco: { rate: burst } }}
                    }
                  </small>
                }
              </div>
            }

            <footer class="actions">
              @if (confirming()?.uuid === server.HviUUID) {
                <p class="confirm">
                  <mat-icon>help</mat-icon>
                  {{ 'vps.confirm.' + confirming()!.action | transloco }}
                </p>
                <div class="action-row two">
                  <button matButton="outlined" type="button" (click)="confirming.set(null)">
                    {{ 'vps.cancel' | transloco }}
                  </button>
                  <button
                    matButton="filled"
                    type="button"
                    [disabled]="busy() === server.HviUUID"
                    (click)="power(server, confirming()!.action)"
                  >
                    {{ 'vps.power.' + confirming()!.action | transloco }}
                  </button>
                </div>
              } @else {
                @if (server.Provisioned === 1) {
                  <div class="action-row tools">
                    <button matButton="outlined" type="button" (click)="metrics.set(server)">
                      <mat-icon>monitoring</mat-icon>
                      {{ 'vps.metrics.open' | transloco }}
                    </button>
                    <button matButton="outlined" type="button" (click)="network.set(server)">
                      <mat-icon>lan</mat-icon>
                      {{ 'vps.network.open' | transloco }}
                    </button>
                    <button matButton="outlined" type="button" (click)="snapshots.set(server)">
                      <mat-icon>photo_library</mat-icon>
                      {{ 'vps.snapshots.open' | transloco }}
                    </button>
                  </div>
                }
                @if (actions(server).length || canConsole(server)) {
                  <div class="action-row power">
                    @for (action of actions(server); track action) {
                      <button
                        matButton="outlined"
                        type="button"
                        [attr.data-action]="action"
                        [disabled]="busy() === server.HviUUID"
                        (click)="confirming.set({ uuid: server.HviUUID, action })"
                      >
                        <mat-icon>{{ icon(action) }}</mat-icon>
                        {{ 'vps.power.' + action | transloco }}
                      </button>
                    }
                    @if (canConsole(server)) {
                      <button
                        matButton="filled"
                        class="console"
                        type="button"
                        (click)="console.set(server)"
                      >
                        <mat-icon>terminal</mat-icon>
                        {{ 'vps.openConsole' | transloco }}
                      </button>
                    }
                  </div>
                }
              }
            </footer>
          </article>
        }
      </div>

      <mcp-vps-vpn />
    </section>

    @if (console(); as server) {
      <mcp-vps-console [server]="server" (closed)="console.set(null)" />
    }
    @if (metrics(); as server) {
      <mcp-vps-metrics [server]="server" (closed)="metrics.set(null)" />
    }
    @if (network(); as server) {
      <mcp-vps-network [server]="server" (closed)="network.set(null)" />
    }
    @if (snapshots(); as server) {
      <mcp-vps-snapshots [server]="server" (closed)="closeSnapshots()" />
    }
  `,
  styles: `
    .notice {
      padding: 16px;
    }
    .servers {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
      gap: 20px;
      align-items: stretch;
    }
    .server {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      padding: 20px;
      border-top: 3px solid var(--border);
    }
    .server[data-state='running'] {
      border-top-color: var(--success);
    }
    .server[data-state='held'] {
      border-top-color: var(--danger);
    }
    .server[data-state='pending'] {
      border-top-color: var(--warning);
    }
    .head {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
    }
    .icon-badge {
      flex: none;
      width: 44px;
      height: 44px;
    }
    .name {
      display: grid;
      gap: 6px;
      flex: 1 1 auto;
      min-width: 0;
    }
    h2 {
      margin: 0;
      overflow: hidden;
      font-size: 16px;
      font-weight: 650;
      line-height: 1.25;
      letter-spacing: 0.01em;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .plan {
      overflow: hidden;
      color: var(--muted);
      font-size: 12px;
      font-weight: 550;
      letter-spacing: 0.04em;
      text-overflow: ellipsis;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .state {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 6px;
      padding: 2px 10px 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      color: var(--muted);
      background: var(--neutral-container);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
    }
    .state[data-state='running'] {
      color: var(--success);
      background: var(--success-container);
    }
    .state[data-state='pending'] {
      color: var(--warning);
      background: var(--warning-container);
    }
    .state[data-state='held'] {
      color: var(--danger);
      background: var(--danger-container);
    }
    .hint {
      display: flex;
      gap: 8px;
      margin: 0;
      padding: 10px 12px;
      border-radius: 10px;
      color: var(--danger);
      background: var(--danger-container);
      font-size: 13px;
      line-height: 1.4;
    }
    .hint mat-icon {
      flex: none;
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .specs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-muted);
    }
    .spec {
      display: grid;
      justify-items: center;
      gap: 2px;
      padding: 12px 6px;
      text-align: center;
      min-width: 0;
    }
    .spec + .spec {
      border-left: 1px solid var(--border);
    }
    .spec mat-icon {
      color: var(--mat-sys-primary);
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    .spec strong {
      font-size: 16px;
      font-weight: 650;
      white-space: nowrap;
    }
    .spec span {
      color: var(--muted);
      font-size: 12px;
    }
    .details {
      display: grid;
      margin: 0;
    }
    .row {
      display: grid;
      grid-template-columns: 112px minmax(0, 1fr);
      align-items: center;
      min-height: 40px;
      gap: 12px;
    }
    .row + .row {
      border-top: 1px dashed var(--border);
    }
    dt {
      color: var(--muted);
      font-size: 13px;
      white-space: nowrap;
    }
    dd {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      margin: 0;
      min-width: 0;
    }
    code {
      overflow: hidden;
      font-size: 13px;
      text-overflow: ellipsis;
      white-space: nowrap;
      user-select: all;
    }
    .copy {
      flex: none;
      --mat-icon-button-state-layer-size: 32px;
      width: 32px;
      height: 32px;
      padding: 6px;
    }
    .copy mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .disk-limits {
      display: grid;
      gap: 2px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--surface-muted);
      font-size: 13px;
      line-height: 1.45;
    }
    .disk-limits-label {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .disk-limits-label mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .disk-limits-burst {
      color: var(--muted);
      font-size: 12px;
    }
    .actions {
      display: grid;
      gap: 8px;
      margin-top: auto;
      padding-top: 16px;
      border-top: 1px solid var(--border);
    }
    .action-row {
      display: grid;
      grid-auto-columns: minmax(0, 1fr);
      grid-auto-flow: column;
      gap: 8px;
    }
    .action-row button {
      min-width: 0;
      --mat-button-outlined-horizontal-padding: 10px;
      --mat-button-filled-horizontal-padding: 10px;
      --mat-button-outlined-icon-spacing: 6px;
      --mat-button-filled-icon-spacing: 6px;
    }
    .confirm {
      display: flex;
      gap: 8px;
      margin: 0;
      font-size: 13px;
      line-height: 1.4;
    }
    .confirm mat-icon {
      flex: none;
      color: var(--warning);
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    @media (max-width: 600px) {
      .action-row.tools {
        grid-auto-flow: row;
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class VpsPageComponent {
  private readonly api = inject(ApiService);
  private readonly i18n = inject(PortalI18nService);
  private readonly snackBar = inject(MatSnackBar);
  readonly servers = signal<VpsServer[]>([]);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly busy = signal<string | null>(null);
  readonly confirming = signal<{ uuid: string; action: VpsPowerAction } | null>(null);
  readonly console = signal<VpsServer | null>(null);
  readonly metrics = signal<VpsServer | null>(null);
  readonly snapshots = signal<VpsServer | null>(null);
  readonly network = signal<VpsServer | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private refreshes = 0;

  readonly state = serverState;
  readonly actions = powerActions;
  readonly burstRate = diskBurstRate;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    void this.load();
  }

  icon(action: VpsPowerAction): string {
    return POWER_ICONS[action];
  }

  memory(server: VpsServer): string | null {
    return memoryLabel(server.MemoryMb);
  }

  /** Addresses and login of a server, each with a copy button, in a fixed order. */
  addresses(server: VpsServer): { label: string; value: string }[] {
    return addressRows(server);
  }

  canConsole(server: VpsServer): boolean {
    return server.CanConsole === 1 && serverState(server) === 'running';
  }

  diskLimits(server: VpsServer): VpsDiskLimitsView | null {
    return diskLimitsView(server.DiskLimits);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const response = await this.api.get<ApiEnvelope<{ items: VpsServer[] }>>(
        'customer-portal/vps/instances',
      );
      this.servers.set(response.data?.items ?? []);
      this.error.set(false);
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
    this.scheduleRefresh();
  }

  /** Follows servers that are changing state until they settle (or the limit is reached). */
  private scheduleRefresh(): void {
    clearTimeout(this.timer);
    const changing = this.servers().some((server) => serverState(server) === 'pending');
    if (!changing || this.refreshes >= REFRESH_LIMIT) {
      if (!changing) this.refreshes = 0;
      return;
    }
    this.refreshes += 1;
    this.timer = setTimeout(() => void this.load(), REFRESH_MS);
  }

  async power(server: VpsServer, action: VpsPowerAction): Promise<void> {
    this.busy.set(server.HviUUID);
    try {
      const response = await this.api.post<ApiEnvelope<{ item?: VpsServer }>>(
        `customer-portal/vps/instances/${server.HviUUID}/power`,
        { action },
      );
      const item = response.data?.item;
      if (item) {
        this.servers.update((list) =>
          list.map((row) => (row.HviUUID === item.HviUUID ? item : row)),
        );
      }
      this.notify(`vps.queued.${action}`);
      this.refreshes = 0;
      this.scheduleRefresh();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      this.notify(
        code === 'VPS_POWER_BILLING_CONTROLLED'
          ? 'vps.powerHeld'
          : code === 'VPS_POWER_STATE_CONFLICT'
            ? 'vps.powerConflict'
            : code === 'VPS_OPERATION_IN_PROGRESS'
              ? 'vps.operationInProgress'
              : 'vps.powerFailed',
      );
      void this.load();
    } finally {
      this.busy.set(null);
      this.confirming.set(null);
    }
  }

  /** A restore changes the server state: refresh the cards when the snapshots panel closes. */
  closeSnapshots(): void {
    this.snapshots.set(null);
    this.refreshes = 0;
    void this.load();
  }

  async copy(value: string | null): Promise<void> {
    if (!value) return;
    await navigator.clipboard?.writeText(value);
    this.notify('vps.copied');
  }

  private notify(key: string): void {
    this.snackBar.open(this.i18n.t(key), this.i18n.t('common.ok'), { duration: 5000 });
  }
}
