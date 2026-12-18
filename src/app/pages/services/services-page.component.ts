import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { PortalI18nService, type PortalLanguage } from '../../core/i18n/portal-i18n.service';
import type { ApiEnvelope } from '../../models/session.model';

/** A website order of the signed-in customer (GET /customer-portal/orders). */
export type PortalOrder = {
  orderUUID: string;
  id: string | null;
  offerName: string | null;
  kind: string | null;
  currency: string;
  price: number;
  cycle: string | null;
  firstAmount: number;
  trialDays: number;
  status: string;
  chargeStatus: string | null;
  expiresAt: string | null;
  dateCreated: string | null;
  /** S6: what cancelling now would do (unpaid, withdrawal, end_of_cycle, scheduled or none). */
  cancelOption?: string | null;
  cancelMode?: string | null;
  cancelAt?: string | null;
  refundStatus?: string | null;
  /** S6 P3: plan change from the next cycle (available, scheduled or none). */
  planChangeOption?: string | null;
  planChangeStatus?: string | null;
  planChangeAt?: string | null;
  planChangeOfferTexts?: Partial<Record<PortalLanguage, OfferText>> | null;
  planChangePrice?: number | null;
  /** Whether the portal caller has the website.sites.read rule (older APIs omit it). */
  websiteSitesRead?: boolean | number | null;
};

/** A plan an order can move to (GET /customer-portal/orders/:uuid/plan-options). */
export type PortalPlanOption = {
  slug: string;
  texts: Partial<Record<PortalLanguage, OfferText>>;
  price: number;
  currency: string;
  cycle: string;
};

/** Translation keys of the confirmation shown before cancelling, per cancel option. */
export const CANCEL_CONFIRM: Record<string, string> = {
  unpaid: 'services.cancelConfirmUnpaid',
  withdrawal: 'services.cancelConfirmWithdrawal',
  end_of_cycle: 'services.cancelConfirmEndOfCycle',
};

type OfferText = { name: string; summary?: string; features?: string[] };

/** An offer of the customer's tenant (GET /customer-portal/offers, public columns only). */
export type PortalOffer = {
  slug: string;
  kind: string;
  currency: string;
  price: number;
  setupFee: number;
  cycle: string;
  trialDays: number;
  approvalRequired: boolean;
  extensionsLimit?: number | null;
  texts: Partial<Record<PortalLanguage, OfferText>>;
};

/** Text of the offer in the portal language, then pt-BR, English and Spanish. */
export function offerText(offer: PortalOffer, language: PortalLanguage): OfferText {
  return (
    offer.texts[language] ??
    offer.texts['pt-BR'] ??
    offer.texts['en-US'] ??
    offer.texts['es-ES'] ?? { name: offer.slug }
  );
}

/** Name in the portal language from offer texts (pt-BR, English, Spanish), or the fallback. */
export function textsName(
  texts: Partial<Record<PortalLanguage, OfferText>> | null | undefined,
  language: PortalLanguage,
  fallback: string,
): string {
  const value = texts?.[language] ?? texts?.['pt-BR'] ?? texts?.['en-US'] ?? texts?.['es-ES'];
  return value?.name || fallback;
}

/** Material icon name for a service or offer kind. */
export function kindIcon(kind: string | null | undefined): string {
  switch (kind) {
    case 'vps':
      return 'dns';
    case 'pabx':
      return 'phone_in_talk';
    case 'site':
      return 'web';
    default:
      return 'language';
  }
}

/** Translation key of the label for a service or offer kind, or null when unknown. */
export function kindLabelKey(kind: string | null | undefined): string | null {
  switch (kind) {
    case 'vps':
      return 'services.kind.vps';
    case 'webhost':
      return 'services.kind.webhost';
    case 'pabx':
      return 'services.kind.pabx';
    case 'site':
      return 'services.kind.site';
    default:
      return null;
  }
}

/** Whether a customer order supports requesting a plan change from the portal. */
export function canChangePlan(order: PortalOrder, canOrder: boolean): boolean {
  return canOrder && order.kind !== 'pabx' && order.kind !== 'site' && order.planChangeOption === 'available';
}

/** Whether an active site order should expose the customer's website page. */
export function canOpenWebsite(order: PortalOrder): boolean {
  return order.kind === 'site' && order.status === 'active' && order.websiteSitesRead !== false && order.websiteSitesRead !== 0;
}

/** Whether an order should show a direct link to the portal VoIP management page. */
export function canOpenVoip(order: PortalOrder): boolean {
  return order.kind === 'pabx' && order.status === 'active';
}

/** Orders still open for the same offer: contracting again would duplicate them. */
const OPEN_STATUSES = new Set(['awaiting_approval', 'awaiting_payment', 'paid', 'provisioning']);

@Component({
  selector: 'mcp-services-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslocoPipe, CurrencyPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <span class="eyebrow">{{ 'services.eyebrow' | transloco }}</span>
          <h1>{{ 'services.title' | transloco }}</h1>
        </div>
      </header>

      @if (orders().length) {
        <h2 class="section-title">{{ 'services.ordersTitle' | transloco }}</h2>
        <div class="module-grid">
          @for (order of orders(); track order.orderUUID) {
            <article class="module-tile card">
              <span class="icon-badge"
                ><mat-icon>{{ kindIcon(order.kind) }}</mat-icon></span
              >
              @if (kindLabelKey(order.kind); as kindKey) {
                <span class="eyebrow">{{ kindKey | transloco }}</span>
              }
              <h2>{{ order.offerName }}</h2>
              <p>
                {{ order.price | currency: order.currency }}
                {{ 'services.cycle.' + order.cycle | transloco }}
              </p>
              <p>
                <strong>{{ 'services.orderStatus.' + order.status | transloco }}</strong>
                @if (order.status === 'awaiting_payment' && order.firstAmount > 0) {
                  · {{ 'services.payIn' | transloco }} {{ 'nav.financial' | transloco }}
                }
              </p>
              @if (order.trialDays > 0) {
                <p>{{ order.trialDays }} {{ 'services.trialDays' | transloco }}</p>
              }
              @if (order.cancelOption === 'scheduled' && order.cancelAt) {
                <p>
                  {{ 'services.cancelScheduled' | transloco }}
                  {{ order.cancelAt | date: 'shortDate' }}
                </p>
              }
              @if (order.refundStatus === 'pending') {
                <p>{{ 'services.refundPending' | transloco }}</p>
              }
              @if (order.refundStatus === 'refunded') {
                <p>{{ 'services.refunded' | transloco }}</p>
              }
              @if (order.planChangeOption === 'scheduled' && order.planChangeAt) {
                <p>
                  {{ 'services.planChangeScheduled' | transloco: { name: planChangeName(order) } }}
                  {{ order.planChangeAt | date: 'shortDate' }}
                  @if (order.planChangePrice !== null && order.planChangePrice !== undefined) {
                    · {{ order.planChangePrice | currency: order.currency }}
                  }
                </p>
              }
              @if (order.planChangeStatus === 'applying' || order.planChangeStatus === 'failed') {
                <p>{{ 'services.planChangeApplying' | transloco }}</p>
              }
              <p class="muted">#{{ order.id }} · {{ order.dateCreated | date: 'short' }}</p>
              @if (canOpenVoip(order)) {
                <a mat-stroked-button routerLink="/voip">
                  {{ 'services.openVoip' | transloco }}
                </a>
              }
              @if (canOpenWebsite(order)) {
                <a mat-stroked-button routerLink="/website">
                  {{ 'services.openWebsite' | transloco }}
                </a>
              }
              @if (canChangePlan(order, canOrder())) {
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="busy() === order.orderUUID"
                  (click)="openPlans(order)"
                >
                  {{ 'services.changePlan' | transloco }}
                </button>
              }
              @if (canOrder() && order.kind !== 'site' && order.planChangeOption === 'scheduled') {
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="busy() === order.orderUUID"
                  (click)="dropPlan(order)"
                >
                  {{ 'services.dropPlanChange' | transloco }}
                </button>
              }
              @if (planFor() === order.orderUUID) {
                <div class="plan-options">
                  @for (option of planOptions(); track option.slug) {
                    <div class="plan-option">
                      <span>
                        {{ optionName(option) }} ·
                        {{ option.price | currency: option.currency }}
                        {{ 'services.cycle.' + option.cycle | transloco }}
                      </span>
                      <button
                        mat-flat-button
                        type="button"
                        [disabled]="busy() === order.orderUUID"
                        (click)="choosePlan(order, option)"
                      >
                        {{ 'services.choosePlan' | transloco }}
                      </button>
                    </div>
                  } @empty {
                    <p class="muted">{{ 'services.noPlanOptions' | transloco }}</p>
                  }
                  <button mat-button type="button" (click)="planFor.set(null)">
                    {{ 'services.closePlans' | transloco }}
                  </button>
                </div>
              }
              @if (canOrder() && order.cancelOption && cancelLabel(order)) {
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="busy() === order.orderUUID"
                  (click)="cancel(order)"
                >
                  {{ cancelLabel(order) | transloco }}
                </button>
              }
            </article>
          }
        </div>
      }

      @if (offers().length) {
        <h2 class="section-title">{{ 'services.contractTitle' | transloco }}</h2>
        <div class="module-grid">
          @for (offer of offers(); track offer.slug) {
            <article class="module-tile card">
              <span class="icon-badge"
                ><mat-icon>{{ kindIcon(offer.kind) }}</mat-icon></span
              >
              @if (kindLabelKey(offer.kind); as kindKey) {
                <span class="eyebrow">{{ kindKey | transloco }}</span>
              }
              <h2>{{ text(offer).name }}</h2>
              @if (text(offer).summary) {
                <p>{{ text(offer).summary }}</p>
              }
              @if (text(offer).features?.length) {
                <ul class="features">
                  @for (feature of text(offer).features; track $index) {
                    <li>{{ feature }}</li>
                  }
                </ul>
              }
              @if (offer.kind === 'pabx' && offer.extensionsLimit != null && offer.extensionsLimit > 0) {
                <p>
                  {{
                    'services.pabxExtensionsIncluded' | transloco: { count: offer.extensionsLimit }
                  }}
                </p>
              }
              <p>
                <strong>{{ offer.price | currency: offer.currency }}</strong>
                {{ 'services.cycle.' + offer.cycle | transloco }}
              </p>
              @if (offer.setupFee > 0) {
                <p>
                  {{ 'services.setupFee' | transloco }}
                  {{ offer.setupFee | currency: offer.currency }}
                </p>
              }
              @if (offer.trialDays > 0) {
                <p>{{ offer.trialDays }} {{ 'services.trialDays' | transloco }}</p>
              }
              @if (offer.approvalRequired) {
                <p class="muted">{{ 'services.approvalRequired' | transloco }}</p>
              }
              @if (canOrder()) {
                <button
                  mat-flat-button
                  type="button"
                  [disabled]="busy() === offer.slug || hasOpenOrder(offer)"
                  (click)="contract(offer)"
                >
                  {{
                    (hasOpenOrder(offer) ? 'services.alreadyOrdered' : 'services.contract')
                      | transloco
                  }}
                </button>
              }
            </article>
          }
        </div>
        @if (!canOrder()) {
          <p class="muted">{{ 'services.contractOwnerOnly' | transloco }}</p>
        }
      }

      <div class="module-grid">
        <article class="module-tile card">
          <span class="icon-badge"><mat-icon>settings_phone</mat-icon></span>
          <h2>{{ 'services.pabxTitle' | transloco }}</h2>
          <p>{{ 'services.pabxText' | transloco }}</p>
        </article>
        <article class="module-tile card">
          <span class="icon-badge"><mat-icon>language</mat-icon></span>
          <h2>{{ 'services.hostingTitle' | transloco }}</h2>
          <p>{{ 'services.hostingText' | transloco }}</p>
        </article>
      </div>
    </section>
  `,
  styles: `
    .section-title {
      font-size: 1.05rem;
      margin: 8px 0 12px;
    }
    .muted {
      opacity: 0.7;
      font-size: 0.85rem;
    }
    .features {
      margin: 0 0 8px;
      padding-left: 18px;
    }
    .plan-options {
      display: grid;
      gap: 8px;
      margin-top: 8px;
    }
    .plan-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
  `,
})
export class ServicesPageComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly i18n = inject(PortalI18nService);
  private readonly snackBar = inject(MatSnackBar);
  readonly orders = signal<PortalOrder[]>([]);
  readonly offers = signal<PortalOffer[]>([]);
  readonly canOrder = signal<boolean>(false);
  /** Slug of the offer being contracted (one request at a time). */
  readonly busy = signal<string | null>(null);
  /** Order whose plan options are open, and those options. */
  readonly planFor = signal<string | null>(null);
  readonly planOptions = signal<PortalPlanOption[]>([]);
  readonly kindIcon = kindIcon;
  readonly kindLabelKey = kindLabelKey;
  readonly canChangePlan = canChangePlan;
  readonly canOpenVoip = canOpenVoip;
  readonly canOpenWebsite = canOpenWebsite;

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadOrders(), this.loadOffers()]);
  }

  text(offer: PortalOffer): OfferText {
    return offerText(offer, this.i18n.language());
  }

  hasOpenOrder(offer: PortalOffer): boolean {
    const name = this.text(offer).name;
    return this.orders().some(
      (order) => order.offerName === name && OPEN_STATUSES.has(order.status),
    );
  }

  async contract(offer: PortalOffer): Promise<void> {
    const name = this.text(offer).name;
    if (!window.confirm(this.i18n.t('services.contractConfirm', { name }))) return;
    this.busy.set(offer.slug);
    try {
      await this.api.post('customer-portal/orders', {
        offer: offer.slug,
        idempotencyKey: crypto.randomUUID(),
      });
      this.snackBar.open(
        this.i18n.t(
          offer.approvalRequired ? 'services.orderPlacedApproval' : 'services.orderPlaced',
        ),
        this.i18n.t('common.ok'),
        { duration: 8000 },
      );
      await this.loadOrders();
    } catch {
      this.snackBar.open(this.i18n.t('services.orderFailed'), this.i18n.t('common.ok'), {
        duration: 8000,
      });
    } finally {
      this.busy.set(null);
    }
  }

  /** Button label of the cancel option, or null when the order cannot be cancelled now. */
  cancelLabel(order: PortalOrder): string | null {
    switch (order.cancelOption) {
      case 'unpaid':
        return 'services.cancelOrder';
      case 'withdrawal':
        return 'services.withdraw';
      case 'end_of_cycle':
        return 'services.cancelService';
      default:
        return null;
    }
  }

  async cancel(order: PortalOrder): Promise<void> {
    const confirmKey = CANCEL_CONFIRM[order.cancelOption ?? ''];
    if (!confirmKey) return;
    if (!window.confirm(this.i18n.t(confirmKey, { name: order.offerName ?? '' }))) return;
    this.busy.set(order.orderUUID);
    try {
      const response = await this.api.post<ApiEnvelope<PortalOrder>>(
        `customer-portal/orders/${encodeURIComponent(order.orderUUID)}/cancel`,
        {},
      );
      const done = response.data;
      const key =
        done.cancelMode === 'withdrawal'
          ? 'services.withdrawn'
          : done.cancelMode === 'end_of_cycle' && done.status !== 'cancelled'
            ? 'services.cancelScheduledDone'
            : 'services.cancelledDone';
      this.snackBar.open(this.i18n.t(key), this.i18n.t('common.ok'), { duration: 8000 });
      await this.loadOrders();
    } catch {
      this.snackBar.open(this.i18n.t('services.cancelFailed'), this.i18n.t('common.ok'), {
        duration: 8000,
      });
    } finally {
      this.busy.set(null);
    }
  }

  planChangeName(order: PortalOrder): string {
    return textsName(order.planChangeOfferTexts, this.i18n.language(), '');
  }

  optionName(option: PortalPlanOption): string {
    return textsName(option.texts, this.i18n.language(), option.slug);
  }

  async openPlans(order: PortalOrder): Promise<void> {
    this.busy.set(order.orderUUID);
    try {
      const response = await this.api.get<ApiEnvelope<{ items: PortalPlanOption[] }>>(
        `customer-portal/orders/${encodeURIComponent(order.orderUUID)}/plan-options`,
      );
      this.planOptions.set(response.data.items ?? []);
      this.planFor.set(order.orderUUID);
    } catch {
      this.snackBar.open(this.i18n.t('services.planChangeFailed'), this.i18n.t('common.ok'), {
        duration: 8000,
      });
    } finally {
      this.busy.set(null);
    }
  }

  async choosePlan(order: PortalOrder, option: PortalPlanOption): Promise<void> {
    const name = this.optionName(option);
    if (!window.confirm(this.i18n.t('services.changePlanConfirm', { name }))) return;
    await this.sendPlanChange(order, option.slug, 'services.planChangeDone');
  }

  async dropPlan(order: PortalOrder): Promise<void> {
    if (!window.confirm(this.i18n.t('services.dropPlanChangeConfirm'))) return;
    await this.sendPlanChange(order, null, 'services.planChangeDropped');
  }

  private async sendPlanChange(
    order: PortalOrder,
    offer: string | null,
    doneKey: string,
  ): Promise<void> {
    this.busy.set(order.orderUUID);
    try {
      await this.api.post<ApiEnvelope<PortalOrder>>(
        `customer-portal/orders/${encodeURIComponent(order.orderUUID)}/plan-change`,
        { offer },
      );
      this.planFor.set(null);
      this.snackBar.open(this.i18n.t(doneKey), this.i18n.t('common.ok'), { duration: 8000 });
      await this.loadOrders();
    } catch {
      this.snackBar.open(this.i18n.t('services.planChangeFailed'), this.i18n.t('common.ok'), {
        duration: 8000,
      });
    } finally {
      this.busy.set(null);
    }
  }

  private async loadOrders(): Promise<void> {
    try {
      const response =
        await this.api.get<ApiEnvelope<{ items: PortalOrder[] }>>('customer-portal/orders');
      this.orders.set(response.data.items ?? []);
    } catch {
      this.orders.set([]);
    }
  }

  private async loadOffers(): Promise<void> {
    try {
      const response =
        await this.api.get<ApiEnvelope<{ items: PortalOffer[]; canOrder: boolean }>>(
          'customer-portal/offers',
        );
      this.offers.set(response.data.items ?? []);
      this.canOrder.set(response.data.canOrder === true);
    } catch {
      this.offers.set([]);
      this.canOrder.set(false);
    }
  }
}
