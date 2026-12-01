import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import type { OauthGrant } from '../oauth/oauth.model';
import { OauthService } from '../oauth/oauth.service';

export const GRANTS_PAGE_SIZE = 20;

type GrantFeedback = {
  kind: 'success' | 'error';
  key: 'oauth.grants.revoked' | 'oauth.grants.revokeFailed';
};

/** Accepts only http(s) URIs before rendering them as external links. */
export function safeClientUri(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return value;
  } catch {
    return null;
  }
}

@Component({
  selector: 'mcp-connected-apps-page',
  imports: [MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <span class="eyebrow">{{ 'nav.section.account' | transloco }}</span>
          <h1>{{ 'oauth.grants.title' | transloco }}</h1>
        </div>
      </header>

      @if (feedback(); as notice) {
        <p
          class="feedback-banner"
          [class.form-error]="notice.kind === 'error'"
          [class.feedback-success]="notice.kind === 'success'"
          [attr.role]="notice.kind === 'error' ? 'alert' : 'status'"
        >
          <mat-icon>{{ notice.kind === 'error' ? 'error' : 'check_circle' }}</mat-icon>
          <span>{{ notice.key | transloco }}</span>
        </p>
      }

      @if (error()) {
        <article class="card state-card">
          <p class="form-error" role="alert">
            <mat-icon>error</mat-icon>
            <span>{{ 'oauth.grants.failed' | transloco }}</span>
          </p>
        </article>
      } @else if (loading()) {
        <article class="card state-card" role="status">
          <p class="status-text">{{ 'oauth.grants.loading' | transloco }}</p>
        </article>
      } @else if (items().length === 0) {
        <article class="card empty-state">
          <span class="icon-badge"><mat-icon>apps</mat-icon></span>
          <p>{{ 'oauth.grants.empty' | transloco }}</p>
        </article>
      } @else {
        <div class="grants-list">
          @for (grant of items(); track grant.uuid) {
            <article class="card grant-card">
              <div class="grant-info">
                <div class="grant-title-row">
                  <span class="field-label">{{ 'oauth.grants.clientName' | transloco }}</span>
                  <h2>{{ grant.clientName }}</h2>
                  @if (clientHref(grant.clientUri); as href) {
                    <a
                      class="client-uri"
                      [href]="href"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {{ href }}
                    </a>
                  }
                </div>

                <dl class="grant-meta">
                  <div>
                    <dt>{{ 'oauth.grants.scope' | transloco }}</dt>
                    <dd><code>{{ grant.scope }}</code></dd>
                  </div>
                  <div>
                    <dt>{{ 'oauth.grants.modules' | transloco }}</dt>
                    <dd>
                      @if (grant.modules && grant.modules.length > 0) {
                        {{ grant.modules.join(', ') }}
                      } @else {
                        {{ 'oauth.grants.allModules' | transloco }}
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>{{ 'oauth.grants.createdAt' | transloco }}</dt>
                    <dd>{{ formatDateTime(grant.createdAt) }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'oauth.grants.lastUsedAt' | transloco }}</dt>
                    <dd>
                      @if (grant.lastUsedAt) {
                        {{ formatDateTime(grant.lastUsedAt) }}
                      } @else {
                        {{ 'oauth.grants.neverUsed' | transloco }}
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>{{ 'oauth.grants.expiresAt' | transloco }}</dt>
                    <dd>{{ formatDateTime(grant.expiresAt) }}</dd>
                  </div>
                </dl>
              </div>

              <div class="grant-actions">
                @if (confirmingUuid() === grant.uuid) {
                  <button
                    matButton="outlined"
                    type="button"
                    [disabled]="revokingUuid() !== null"
                    (click)="cancelRevoke()"
                  >
                    {{ 'oauth.grants.cancel' | transloco }}
                  </button>
                  <button
                    matButton="filled"
                    class="danger-button"
                    type="button"
                    [disabled]="revokingUuid() !== null"
                    (click)="confirmRevoke(grant)"
                  >
                    {{
                      (revokingUuid() === grant.uuid
                        ? 'oauth.grants.revoking'
                        : 'oauth.grants.confirmRevoke') | transloco
                    }}
                  </button>
                } @else {
                  <button
                    matButton="outlined"
                    type="button"
                    [disabled]="revokingUuid() !== null"
                    (click)="requestRevoke(grant.uuid)"
                  >
                    <mat-icon>link_off</mat-icon>
                    {{ 'oauth.grants.revoke' | transloco }}
                  </button>
                }
              </div>
            </article>
          }
        </div>

        <nav class="pagination" [attr.aria-label]="'oauth.grants.title' | transloco">
          <button
            matButton="outlined"
            type="button"
            [disabled]="loading() || !hasPrevious()"
            (click)="goToPage(offset() - limit)"
          >
            {{ 'oauth.grants.previous' | transloco }}
          </button>
          <span class="page-indicator">
            {{
              'oauth.grants.page'
                | transloco: { current: currentPage(), total: totalPages() }
            }}
          </span>
          <button
            matButton="outlined"
            type="button"
            [disabled]="loading() || !hasNext()"
            (click)="goToPage(offset() + limit)"
          >
            {{ 'oauth.grants.next' | transloco }}
          </button>
        </nav>
      }
    </section>
  `,
  styles: `
    .feedback-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 16px;
      padding: 10px 14px;
      border-radius: 10px;
    }

    .feedback-success {
      color: var(--success);
      background: var(--success-container);
    }

    .state-card {
      padding: 24px;
    }

    .status-text {
      margin: 0;
      color: var(--muted);
    }

    .grants-list {
      display: grid;
      gap: 16px;
    }

    .grant-card {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 20px;
      padding: 22px;
    }

    .grant-info {
      flex: 1 1 320px;
      min-width: 0;
      display: grid;
      gap: 14px;
    }

    .grant-title-row {
      display: grid;
      gap: 2px;

      h2 {
        margin: 0;
        font-size: 18px;
        font-weight: 650;
        overflow-wrap: anywhere;
      }
    }

    .field-label {
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
    }

    .client-uri {
      font-size: 13px;
      overflow-wrap: anywhere;
    }

    .grant-meta {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 12px 16px;
      margin: 0;

      dt {
        color: var(--muted);
        font-size: 12px;
        font-weight: 600;
      }

      dd {
        margin: 2px 0 0;
        overflow-wrap: anywhere;
      }
    }

    .grant-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .danger-button {
      --mat-button-filled-container-color: var(--danger);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }

    .pagination {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 20px;
    }

    .page-indicator {
      color: var(--muted);
      font-size: 13px;
      font-weight: 550;
    }
  `,
})
export class ConnectedAppsPageComponent {
  private readonly oauth = inject(OauthService);
  private readonly i18n = inject(PortalI18nService);

  readonly limit = GRANTS_PAGE_SIZE;
  readonly items = signal<OauthGrant[]>([]);
  readonly total = signal(0);
  readonly offset = signal(0);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly confirmingUuid = signal<string | null>(null);
  readonly revokingUuid = signal<string | null>(null);
  readonly feedback = signal<GrantFeedback | null>(null);

  readonly currentPage = computed(() => Math.floor(this.offset() / this.limit) + 1);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.limit)));
  readonly hasPrevious = computed(() => this.offset() > 0);
  readonly hasNext = computed(() => this.offset() + this.limit < this.total());

  private loadSeq = 0;

  constructor() {
    void this.load(0);
  }

  clientHref(uri: string | null): string | null {
    return safeClientUri(uri);
  }

  formatDateTime(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return new Intl.DateTimeFormat(this.i18n.language(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed);
  }

  goToPage(nextOffset: number): Promise<void> {
    const clamped = Math.max(0, nextOffset);
    this.feedback.set(null);
    return this.load(clamped);
  }

  requestRevoke(uuid: string): void {
    if (this.revokingUuid()) return;
    this.feedback.set(null);
    this.confirmingUuid.set(uuid);
  }

  cancelRevoke(): void {
    if (this.revokingUuid()) return;
    this.confirmingUuid.set(null);
  }

  async confirmRevoke(grant: OauthGrant): Promise<void> {
    if (this.revokingUuid()) return;
    this.revokingUuid.set(grant.uuid);
    this.feedback.set(null);

    try {
      await this.oauth.revokeGrant(grant.uuid);
      this.confirmingUuid.set(null);
      this.revokingUuid.set(null);
      this.feedback.set({ kind: 'success', key: 'oauth.grants.revoked' });
      await this.load(this.offset(), true);
    } catch {
      this.revokingUuid.set(null);
      this.confirmingUuid.set(null);
      this.feedback.set({ kind: 'error', key: 'oauth.grants.revokeFailed' });
    }
  }

  async load(offset: number, moveBackIfEmpty = false): Promise<void> {
    const seq = ++this.loadSeq;
    const requestedOffset = Math.max(0, offset);
    this.loading.set(true);
    this.error.set(false);
    this.confirmingUuid.set(null);

    try {
      const page = await this.oauth.listGrants(this.limit, requestedOffset);
      if (seq !== this.loadSeq) return;

      if (moveBackIfEmpty && page.items.length === 0 && requestedOffset > 0) {
        const fallbackOffset =
          page.total > 0
            ? Math.max(0, Math.floor((page.total - 1) / this.limit) * this.limit)
            : Math.max(0, requestedOffset - this.limit);
        const previousPage = await this.oauth.listGrants(this.limit, fallbackOffset);
        if (seq !== this.loadSeq) return;
        this.items.set(previousPage.items);
        this.total.set(previousPage.total);
        this.offset.set(previousPage.offset);
        return;
      }

      this.items.set(page.items);
      this.total.set(page.total);
      this.offset.set(page.offset);
    } catch {
      if (seq === this.loadSeq) {
        this.error.set(true);
        this.items.set([]);
        this.total.set(0);
      }
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }
}
