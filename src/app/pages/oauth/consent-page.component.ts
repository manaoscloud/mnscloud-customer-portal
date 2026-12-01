import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiError } from '../../services/api.service';
import type { OauthConsentRequest } from './oauth.model';
import { OauthService } from './oauth.service';

/** Accepts only http(s) redirect targets returned by the API for OAuth client callbacks. */
export function safeOauthRedirectUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return value;
  } catch {
    return null;
  }
}

@Component({
  selector: 'mcp-oauth-consent-page',
  imports: [MatButtonModule, MatCheckboxModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page consent-page">
      <header class="page-header">
        <div>
          <h1>{{ 'oauth.consent.title' | transloco }}</h1>
        </div>
      </header>

      @if (loading()) {
        <article class="card consent-card" role="status">
          <p class="status-text">{{ 'oauth.consent.loading' | transloco }}</p>
        </article>
      } @else if (terminalError(); as errorKey) {
        <article class="card consent-card">
          <p class="form-error" role="alert">
            <mat-icon>error</mat-icon>
            <span>{{ errorKey | transloco }}</span>
          </p>
        </article>
      } @else if (details(); as consent) {
        <article class="card consent-card">
          <dl class="consent-details">
            <div class="detail-row">
              <dt>{{ 'oauth.consent.client' | transloco }}</dt>
              <dd>{{ consent.clientName }}</dd>
            </div>
            <div class="detail-row">
              <dt>{{ 'oauth.consent.destination' | transloco }}</dt>
              <dd><code>{{ consent.redirectHost }}</code></dd>
            </div>
            @if (consent.tenantName) {
              <div class="detail-row">
                <dt>{{ 'oauth.consent.tenant' | transloco }}</dt>
                <dd>{{ consent.tenantName }}</dd>
              </div>
            }
            @if (consent.customerName) {
              <div class="detail-row">
                <dt>{{ 'oauth.consent.customer' | transloco }}</dt>
                <dd>{{ consent.customerName }}</dd>
              </div>
            }
          </dl>

          <div class="readonly-notice" role="note">
            <mat-icon>visibility</mat-icon>
            <div>
              <p>{{ 'oauth.consent.readOnly' | transloco }}</p>
              @if (displayedScopes().length > 0) {
                <p class="scopes"><code>{{ displayedScopes().join(' ') }}</code></p>
              }
            </div>
          </div>

          @if (consent.allowWrite === true) {
            <div class="write-option">
              <mat-checkbox
                [checked]="writeEnabled()"
                [disabled]="submitting() || submitted()"
                (change)="writeEnabled.set($event.checked)"
              >
                {{ 'oauth.consent.allowWrite' | transloco }}
              </mat-checkbox>
              <p class="write-hint">{{ 'oauth.consent.allowWriteHint' | transloco }}</p>
            </div>
          }

          @if (submitError(); as errorKey) {
            <p class="form-error" role="alert">
              <mat-icon>error</mat-icon>
              <span>{{ errorKey | transloco }}</span>
            </p>
          }

          <div class="consent-actions">
            <button
              matButton="outlined"
              type="button"
              [disabled]="submitting() || submitted()"
              (click)="decide(false)"
            >
              {{ 'oauth.consent.deny' | transloco }}
            </button>
            <button
              matButton="filled"
              type="button"
              [disabled]="submitting() || submitted()"
              (click)="decide(true)"
            >
              {{ (submitting() ? 'oauth.consent.submitting' : 'oauth.consent.approve') | transloco }}
            </button>
          </div>
        </article>
      }
    </section>
  `,
  styles: `
    .consent-page {
      max-width: 680px;
    }

    .consent-card {
      display: grid;
      gap: 20px;
      padding: 24px;
    }

    .status-text {
      margin: 0;
      color: var(--muted);
    }

    .consent-details {
      display: grid;
      gap: 12px;
      margin: 0;
    }

    .detail-row {
      display: grid;
      gap: 2px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);

      &:last-child {
        padding-bottom: 0;
        border-bottom: 0;
      }

      dt {
        color: var(--muted);
        font-size: 12px;
        font-weight: 600;
      }

      dd {
        margin: 0;
        font-weight: 550;
        overflow-wrap: anywhere;
      }
    }

    .readonly-notice {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 12px;
      background: var(--neutral-container);

      mat-icon {
        flex: none;
        color: var(--mat-sys-primary);
      }

      p {
        margin: 0;
      }

      .scopes {
        margin-top: 6px;
        color: var(--muted);
        font-size: 12px;
      }
    }

    .write-option {
      display: grid;
      gap: 6px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface-muted);
    }

    .write-hint {
      margin: 0 0 0 32px;
      color: var(--muted);
      font-size: 13px;
    }

    .consent-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 12px;
    }
  `,
})
export class ConsentPageComponent {
  private readonly oauth = inject(OauthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly writeEnabled = signal(false);
  readonly details = signal<OauthConsentRequest | null>(null);
  readonly terminalError = signal<'oauth.consent.invalidRequest' | 'oauth.consent.failed' | null>(
    null,
  );
  readonly submitError = signal<'oauth.consent.failed' | null>(null);

  readonly displayedScopes = computed(() => {
    const consent = this.details();
    if (!consent) return [];
    if (consent.allowWrite !== true) return consent.scopes;
    const base = consent.scopes.filter((scope) => scope !== 'mcp:write');
    return this.writeEnabled() ? [...base, 'mcp:write'] : base;
  });

  private requestToken = '';
  private loadSeq = 0;

  /** Indirection for client callback redirect so unit tests can assert the destination URL. */
  navigateTo = (url: string): void => {
    window.location.assign(url);
  };

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      void this.load(params.get('request') ?? '');
    });
  }

  async load(rawRequest: string): Promise<void> {
    const seq = ++this.loadSeq;
    const token = rawRequest.trim();
    this.requestToken = token;
    this.details.set(null);
    this.writeEnabled.set(false);
    this.terminalError.set(null);
    this.submitError.set(null);
    this.submitting.set(false);
    this.submitted.set(false);

    if (!token) {
      this.loading.set(false);
      this.terminalError.set('oauth.consent.invalidRequest');
      return;
    }

    this.loading.set(true);
    try {
      const data = await this.oauth.getConsentRequest(token);
      if (seq !== this.loadSeq) return;
      this.details.set(data);
    } catch (error) {
      if (seq !== this.loadSeq) return;
      this.terminalError.set(
        isInvalidConsentError(error) ? 'oauth.consent.invalidRequest' : 'oauth.consent.failed',
      );
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }

  async decide(approve: boolean): Promise<void> {
    const consent = this.details();
    if (this.submitting() || this.submitted() || !consent || !this.requestToken) return;

    const grantWrite = approve && consent.allowWrite === true && this.writeEnabled();
    this.submitting.set(true);
    this.submitError.set(null);
    try {
      const result = await this.oauth.decideConsent(this.requestToken, approve, grantWrite);
      const target = safeOauthRedirectUrl(result?.redirectUrl);
      if (!target) {
        this.submitError.set('oauth.consent.failed');
        this.submitting.set(false);
        return;
      }
      this.submitted.set(true);
      this.submitting.set(false);
      this.navigateTo(target);
    } catch (error) {
      this.submitting.set(false);
      if (isInvalidConsentError(error)) {
        this.details.set(null);
        this.terminalError.set('oauth.consent.invalidRequest');
      } else {
        this.submitError.set('oauth.consent.failed');
      }
    }
  }
}

function isInvalidConsentError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 400 || error.code === 'OAUTH_REQUEST_INVALID');
}
