import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PosSellersComponent } from './pos-sellers.component';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiError, ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';

export type PosTerminal = {
  terminalUUID: string;
  terminalName: string;
  accountUUID: string;
  accountName: string;
  activated: boolean;
  deviceName: string | null;
  devicePlatform: string | null;
  activeSellerName: string | null;
  cashOpen: boolean;
};
export type PosShop = { accountUUID: string; accountName: string; terminals: PosTerminal[] };

/** Terminals grouped by shop, keeping the order the API returned. */
export function groupByShop(items: PosTerminal[]): PosShop[] {
  const shops = new Map<string, PosShop>();
  for (const item of items) {
    const shop = shops.get(item.accountUUID) ?? {
      accountUUID: item.accountUUID,
      accountName: item.accountName,
      terminals: [],
    };
    shop.terminals.push(item);
    shops.set(item.accountUUID, shop);
  }
  return [...shops.values()];
}

type PosActivation = { ActivationCode: string; ExpiresAt: string; TerminalUUID: string };

/** Terminal activation for the logged-in customer portal user. */
@Component({
  selector: 'mcp-pos-page',
  imports: [DatePipe, MatButtonModule, MatIconModule, TranslocoPipe, PosSellersComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'pos.title' | transloco }}</h1>
          <p>{{ 'pos.description' | transloco }}</p>
        </div>
      </header>

      @if (error()) {
        <p class="card" role="alert">{{ 'pos.error' | transloco }}</p>
      }
      @if (activationError()) {
        <p class="card" role="alert">{{ 'pos.activationError' | transloco }}</p>
      }
      @if (loading()) {
        <p role="status">{{ 'pos.loading' | transloco }}</p>
      } @else if (!error() && shops().length === 0) {
        <p class="card">{{ 'pos.empty' | transloco }}</p>
      }

      @for (shop of shops(); track shop.accountUUID) {
        <article class="card shop">
          <h2>{{ shop.accountName }}</h2>
          <ul>
            @for (terminal of shop.terminals; track terminal.terminalUUID) {
              <li class="terminal">
                <div class="info">
                  <strong>{{ terminal.terminalName }}</strong>
                  <span>{{
                    (terminal.activated ? 'pos.activated' : 'pos.notActivated') | transloco
                  }}</span>
                  @if (terminal.deviceName) {
                    <span class="detail">{{
                      'pos.device'
                        | transloco
                          : { name: terminal.deviceName, platform: terminal.devicePlatform ?? '' }
                    }}</span>
                  }
                  <span class="detail">{{
                    terminal.activeSellerName
                      ? ('pos.activeSeller' | transloco: { name: terminal.activeSellerName })
                      : ('pos.noActiveSeller' | transloco)
                  }}</span>
                  @if (terminal.cashOpen) {
                    <span class="chip">{{ 'pos.cashOpen' | transloco }}</span>
                  } @else {
                    <span>{{ 'pos.cashClosed' | transloco }}</span>
                  }
                </div>
                <button
                  matButton="filled"
                  type="button"
                  [disabled]="activating() !== null || revoking() !== null || terminal.activated"
                  (click)="activate(terminal)"
                >
                  <mat-icon>point_of_sale</mat-icon>{{ 'pos.activate' | transloco }}
                </button>
                @if (terminal.activated) {
                  <button matButton type="button" [disabled]="revoking() !== null || activating() !== null"
                    (click)="revokeTarget.set(terminal)">{{ 'pos.revoke' | transloco }}</button>
                }
              </li>
            }
          </ul>
        </article>
      }
      @if (revokeTarget(); as target) {
        <section class="card activation" role="alert">
          <p>{{ 'pos.revokeConfirm' | transloco: { name: target.terminalName } }}</p>
          <button matButton type="button" [disabled]="revoking() !== null" (click)="revokeDevice(target)">{{ 'pos.revoke' | transloco }}</button>
          <button matButton type="button" [disabled]="revoking() !== null" (click)="revokeTarget.set(null)">{{ 'pos.sellers.cancel' | transloco }}</button>
        </section>
      }
      @if (revokeError()) { <p role="alert">{{ 'pos.revokeError' | transloco }}</p> }
      @if (revoked()) { <p role="status">{{ 'pos.revoked' | transloco }}</p> }
      @if (activation(); as code) {
        <section class="card activation" role="status" aria-live="polite">
          <h2>{{ 'pos.activationTitle' | transloco: { name: activationTerminalName() } }}</h2>
          <p>{{ 'pos.activationOnce' | transloco }}</p>
          <p>
            <strong class="activation-code">{{ code.ActivationCode }}</strong>
          </p>
          <p>
            {{ 'pos.activationExpires' | transloco: { date: (code.ExpiresAt | date: 'short') } }}
          </p>
          <button matButton type="button" (click)="dismissActivation()">
            {{ 'pos.dismiss' | transloco }}
          </button>
        </section>
      }
      @if (shops().length > 0) {
        <p class="hint">{{ 'pos.hint' | transloco }}</p>
      }
      <mcp-pos-sellers [shops]="shops()" />
    </section>
  `,
  styles: [
    `
      .shop {
        padding: 16px 20px;
        margin-bottom: 16px;
      }
      .shop h2 {
        font-size: 1.05rem;
        margin: 0 0 8px;
        overflow-wrap: anywhere;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .terminal {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 0;
        border-top: 1px solid var(--border-color, #eee);
      }
      .info {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        align-items: flex-start;
      }
      .info strong {
        overflow-wrap: anywhere;
      }
      .detail {
        font-size: 0.85rem;
        color: var(--text-secondary, #666);
      }
      .chip {
        padding: 2px 10px;
        border-radius: 999px;
        font-size: 0.8rem;
        background: var(--tenant-primary-color, var(--primary, #0b57d0));
        color: var(--on-primary, #fff);
      }
      button {
        --mat-button-filled-container-color: var(--tenant-primary-color, var(--primary, #0b57d0));
      }
      .activation {
        padding: 20px;
        overflow-wrap: anywhere;
      }
      .activation-code {
        font-size: 1.5rem;
        letter-spacing: 0.1em;
      }
      .hint {
        margin-top: 8px;
        font-size: 0.85rem;
        color: var(--text-secondary, #666);
      }
      @media (max-width: 600px) {
        .terminal button {
          width: 100%;
        }
      }
    `,
  ],
})
export class PosPageComponent {
  private readonly api = inject(ApiService);
  readonly revokeTarget = signal<PosTerminal | null>(null);
  readonly revoking = signal<string | null>(null);
  readonly revokeError = signal(false);
  readonly revoked = signal(false);

  async revokeDevice(terminal: PosTerminal) {
    if (!terminal.activated || this.revoking() || this.activating()) return;
    this.revoking.set(terminal.terminalUUID);
    this.revokeError.set(false);
    this.revoked.set(false);
    this.dismissActivation();
    try {
      await this.api.post(`customer-portal/pos/terminals/${encodeURIComponent(terminal.terminalUUID)}/revoke-device`, {});
      this.revokeTarget.set(null);
      this.revoked.set(true);
      await this.load();
    } catch {
      this.revokeError.set(true);
    } finally {
      this.revoking.set(null);
    }
  }

  readonly terminals = signal<PosTerminal[]>([]);
  readonly shops = computed(() => groupByShop(this.terminals()));
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly activationError = signal(false);
  readonly activating = signal<string | null>(null);

  readonly activation = signal<PosActivation | null>(null);
  readonly activationTerminalName = signal('');

  dismissActivation() {
    this.activation.set(null);
    this.activationTerminalName.set('');
  }

  constructor() {
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.error.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<{ items: PosTerminal[] }>>(
        'customer-portal/pos/terminals',
      );
      this.terminals.set(response.data?.items ?? []);
    } catch (error) {
      this.terminals.set([]);
      // No access is an empty state, not an error.
      if (!(
        error instanceof ApiError &&
        error.status === 404 &&
        error.code === 'POS_PORTAL_UNAVAILABLE'
      )) {
        this.error.set(true);
      }
    } finally {
      this.loading.set(false);
    }
  }

  async activate(terminal: PosTerminal) {
    if (this.activating() !== null || this.revoking() !== null || terminal.activated) return;
    this.activating.set(terminal.terminalUUID);
    this.activationError.set(false);
    this.dismissActivation();
    try {
      const response = await this.api.post<ApiEnvelope<PosActivation>>(
        `customer-portal/pos/terminals/${encodeURIComponent(terminal.terminalUUID)}/activation`,
        {},
      );
      const code = response.data;
      if (!code?.ActivationCode || !code.ExpiresAt || code.TerminalUUID !== terminal.terminalUUID) {
        throw new Error('Invalid activation response');
      }
      this.activationTerminalName.set(terminal.terminalName);
      this.activation.set(code);
    } catch {
      this.activationError.set(true);
    } finally {
      this.activating.set(null);
    }
  }
}
