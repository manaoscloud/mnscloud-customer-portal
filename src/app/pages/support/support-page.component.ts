import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { SupportService } from './support.service';
import {
  type SupportTicketDetail,
  type SupportTicketFilterStatus,
  type SupportTicketScope,
  type SupportTicketSummary,
  isPermissionDeniedError,
  mapSupportPortalErrorKey,
  ticketStatusBadgeClass,
  ticketStatusKey,
} from './support.model';
import {
  SupportTicketDialogComponent,
  type SupportTicketDialogData,
} from './support-ticket-dialog.component';

const FILTER_STATUSES: readonly SupportTicketFilterStatus[] = ['open', 'resolved', 'closed'];
const PAGE_LIMIT = 20;

@Component({
  selector: 'mcp-support-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatIconModule,
    MatTabsModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <span class="eyebrow">{{ 'support.eyebrow' | transloco }}</span>
          <h1>{{ 'support.title' | transloco }}</h1>
        </div>
        @if (!permissionDenied()) {
          <button matButton="filled" type="button" (click)="openNewTicketDialog()">
            <mat-icon>add</mat-icon>
            {{ 'support.openTicketAction' | transloco }}
          </button>
        }
      </header>

      <div class="module-grid">
        <article class="module-tile card">
          <span class="icon-badge"><mat-icon>smart_toy</mat-icon></span>
          <h2>{{ 'support.assistantTitle' | transloco }}</h2>
          <p>{{ 'support.assistantText' | transloco }}</p>
          <a class="action-link" routerLink="/assistant">{{ 'support.assistantAction' | transloco }}</a>
        </article>
      </div>

      <section class="tickets-section card">
        <div class="tickets-header">
          <h2>{{ 'support.ticketsTitle' | transloco }}</h2>
          @if (canListAll()) {
            <mat-button-toggle-group
              class="scope-toggle"
              [value]="activeScope()"
              (change)="onScopeChange($event.value)"
              [attr.aria-label]="'support.scope.label' | transloco"
            >
              <mat-button-toggle value="mine">{{ 'support.scope.mine' | transloco }}</mat-button-toggle>
              <mat-button-toggle value="company">{{ 'support.scope.company' | transloco }}</mat-button-toggle>
            </mat-button-toggle-group>
          }
        </div>

        <mat-tab-group
          [selectedIndex]="selectedTabIndex()"
          (selectedIndexChange)="onTabChange($event)"
        >
          <mat-tab [label]="'support.tabs.open' | transloco" />
          <mat-tab [label]="'support.tabs.resolved' | transloco" />
          <mat-tab [label]="'support.tabs.closed' | transloco" />
        </mat-tab-group>

        @if (loading()) {
          <p role="status" class="status-text">{{ 'support.loading' | transloco }}</p>
        } @else if (errorKey(); as errKey) {
          <p class="notice" role="alert">{{ errKey | transloco }}</p>
        } @else if (tickets().length === 0) {
          <p class="empty-state">{{ 'support.empty' | transloco }}</p>
        } @else {
          <ul class="ticket-list">
            @for (item of tickets(); track item.ticketUUID) {
              <li>
                <a class="ticket-row" [routerLink]="['/support/tickets', item.ticketUUID]">
                  <div class="ticket-row-main">
                    <div class="ticket-row-top">
                      <span class="protocol">{{ item.ticketID }}</span>
                      <span class="badge" [class]="statusBadgeClass(item.status)">
                        {{ statusKey(item.status) | transloco }}
                      </span>
                      @if (item.priorityName) {
                        <span
                          class="priority-chip"
                          [style.--priority-color]="item.priorityColor || 'var(--muted)'"
                        >
                          <span class="priority-dot"></span>
                          {{ item.priorityName }}
                        </span>
                      }
                      @if (item.awaitingCustomer) {
                        <span class="badge warning">{{ 'support.awaitingCustomer' | transloco }}</span>
                      }
                      @if (item.subscriptionID !== null) {
                        <span class="meta-chip">
                          {{ 'support.subscriptionLabel' | transloco: { id: item.subscriptionID } }}
                        </span>
                      }
                    </div>
                    <strong class="ticket-subject">{{ item.subject }}</strong>
                  </div>
                  <div class="ticket-row-meta">
                    <div class="ticket-meta-dates">
                      @if (item.slaResolutionDeadline) {
                        <span class="ticket-sla">
                          {{ 'support.slaDeadline' | transloco }}: {{ formatDateTime(item.slaResolutionDeadline) }}
                        </span>
                      }
                      <span class="ticket-activity">
                        {{ 'support.lastActivity' | transloco }}: {{ formatDateTime(item.lastActivityAt) }}
                      </span>
                    </div>
                    <mat-icon>chevron_right</mat-icon>
                  </div>
                </a>
              </li>
            }
          </ul>

          @if (tickets().length < total()) {
            <div class="load-more">
              <button
                matButton="outlined"
                type="button"
                (click)="loadMore()"
                [disabled]="loadingMore()"
              >
                {{ (loadingMore() ? 'support.loadingMore' : 'support.loadMore') | transloco }}
              </button>
            </div>
          }
        }
      </section>
    </section>
  `,
  styles: [
    `
      .tickets-section {
        margin-top: 20px;
      }
      .tickets-header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        margin-bottom: 8px;
      }
      .status-text {
        margin: 16px 0;
      }
      .ticket-list {
        list-style: none;
        padding: 0;
        margin: 16px 0 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .ticket-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 14px 16px;
        border-radius: 10px;
        border: 1px solid var(--border, var(--mat-sys-outline-variant, #e0e0e0));
        text-decoration: none;
        color: inherit;
      }
      .ticket-row:hover {
        background: var(--mat-sys-surface-container-low, rgba(0, 0, 0, 0.03));
      }
      .ticket-row-main {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
        flex: 1 1 260px;
      }
      .ticket-row-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .protocol {
        font-family: monospace;
        font-weight: 600;
        font-size: 0.875rem;
      }
      .priority-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 2px 10px;
        border-radius: 999px;
        font-size: 0.78rem;
        font-weight: 600;
        border: 1px solid color-mix(in srgb, var(--priority-color) 45%, transparent);
        background: color-mix(in srgb, var(--priority-color) 12%, transparent);
      }
      .priority-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--priority-color);
      }
      .meta-chip {
        font-size: 0.8rem;
        opacity: 0.8;
      }
      .ticket-subject {
        font-size: 1rem;
        overflow-wrap: anywhere;
      }
      .ticket-row-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.85rem;
        opacity: 0.85;
      }
      .ticket-meta-dates {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
      }
      .ticket-sla {
        font-weight: 500;
      }
      .load-more {
        display: flex;
        justify-content: center;
        margin-top: 16px;
      }
      @media (max-width: 640px) {
        .ticket-row {
          align-items: flex-start;
        }
        .ticket-row-meta {
          width: 100%;
          justify-content: space-between;
        }
        .ticket-meta-dates {
          align-items: flex-start;
        }
      }
    `,
  ],
})
export class SupportPageComponent implements OnInit {
  private readonly support = inject(SupportService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(PortalI18nService);

  readonly activeStatus = signal<SupportTicketFilterStatus>('open');
  readonly activeScope = signal<SupportTicketScope>('mine');
  readonly canListAll = signal(false);
  readonly selectedTabIndex = signal(0);
  readonly tickets = signal<SupportTicketSummary[]>([]);
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly errorKey = signal<string | null>(null);
  readonly permissionDenied = signal(false);

  private handledNewQuery = false;

  ngOnInit(): void {
    void this.loadTickets();

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const wantsNew = params.get('new') === '1';
      if (wantsNew && !this.handledNewQuery) {
        this.handledNewQuery = true;
        const subscriptionUUID = params.get('subscription');
        this.openNewTicketDialog(subscriptionUUID);
      }
    });
  }

  onTabChange(index: number): void {
    const status = FILTER_STATUSES[index] ?? 'open';
    this.selectedTabIndex.set(index);
    this.activeStatus.set(status);
    void this.loadTickets();
  }

  onScopeChange(scope: SupportTicketScope): void {
    if (scope !== 'mine' && scope !== 'company') return;
    if (this.activeScope() === scope) return;
    this.activeScope.set(scope);
    void this.loadTickets();
  }

  async loadTickets(): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    this.permissionDenied.set(false);
    try {
      const page = await this.support.listTickets(
        this.activeStatus(),
        PAGE_LIMIT,
        0,
        this.activeScope(),
      );
      this.tickets.set(page.items);
      this.total.set(page.total);
      this.canListAll.set(page.canListAll);
      if (page.scope) {
        this.activeScope.set(page.scope);
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        this.permissionDenied.set(true);
      }
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (this.loadingMore()) return;
    this.loadingMore.set(true);
    try {
      const page = await this.support.listTickets(
        this.activeStatus(),
        PAGE_LIMIT,
        this.tickets().length,
        this.activeScope(),
      );
      this.tickets.update((current) => [...current, ...page.items]);
      this.total.set(page.total);
    } catch (error) {
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.loadFailed'));
    } finally {
      this.loadingMore.set(false);
    }
  }

  openNewTicketDialog(preselectedSubscriptionUUID?: string | null): void {
    const data: SupportTicketDialogData = {
      preselectedSubscriptionUUID: preselectedSubscriptionUUID ?? null,
    };
    const ref = this.dialog.open(SupportTicketDialogComponent, {
      width: '540px',
      maxWidth: '95vw',
      data,
    });
    ref.afterClosed().subscribe((created?: SupportTicketDetail) => {
      if (created?.ticketUUID) {
        void this.router.navigate(['/support/tickets', created.ticketUUID]);
      }
    });
  }

  statusKey = ticketStatusKey;
  statusBadgeClass = ticketStatusBadgeClass;

  formatDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString(this.i18n.language());
  }
}
