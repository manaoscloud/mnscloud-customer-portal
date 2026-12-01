import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { ApiError } from '../../services/api.service';
import type { McpProposal, McpProposalStatus } from './mcp-proposal.model';
import { McpProposalsService } from './mcp-proposals.service';

type TerminalErrorKey =
  | 'mcpProposals.error.invalid'
  | 'mcpProposals.error.expired'
  | 'mcpProposals.error.loadFailed';

type ActionErrorKey =
  | 'mcpProposals.error.passwordRequired'
  | 'mcpProposals.error.wrongPassword'
  | 'mcpProposals.error.rateLimited'
  | 'mcpProposals.error.failed';

type LockedReasonKey = 'mcpProposals.error.alreadyDecided' | 'mcpProposals.error.stale';

type StatusLabelKey =
  | 'mcpProposals.status.proposed'
  | 'mcpProposals.status.executing'
  | 'mcpProposals.status.executed'
  | 'mcpProposals.status.failed'
  | 'mcpProposals.status.unknown'
  | 'mcpProposals.status.rejected'
  | 'mcpProposals.status.expired';

type StateNotice = {
  kind: 'success' | 'warning' | 'error' | 'neutral';
  icon: string;
  key:
    | 'mcpProposals.state.executed'
    | 'mcpProposals.state.rejected'
    | 'mcpProposals.state.expired'
    | 'mcpProposals.state.failed'
    | 'mcpProposals.state.unknown'
    | 'mcpProposals.state.executing'
    | 'mcpProposals.state.alreadyDecided';
};

/** Checks whether a proposal is already expired based on status or expiresAt timestamp. */
export function isProposalExpired(proposal: McpProposal, nowMs = Date.now()): boolean {
  if (proposal.status === 'expired') return true;
  if (proposal.status !== 'proposed') return false;
  if (!proposal.expiresAt) return false;
  const parsed = new Date(proposal.expiresAt).getTime();
  return !Number.isNaN(parsed) && parsed <= nowMs;
}

/** Formats a proposal body payload for read-only display. */
export function formatProposalBody(body: unknown): string | null {
  if (body === null || body === undefined) return null;
  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return body;
      }
    }
    return body;
  }
  if (typeof body === 'object') {
    try {
      return JSON.stringify(body, null, 2);
    } catch {
      return '';
    }
  }
  if (typeof body === 'number' || typeof body === 'boolean' || typeof body === 'bigint') {
    return `${body}`;
  }
  return '';
}

@Component({
  selector: 'mcp-proposal-page',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page proposal-page">
      <header class="page-header">
        <div>
          <h1>{{ 'mcpProposals.title' | transloco }}</h1>
        </div>
      </header>

      @if (loading()) {
        <article class="card proposal-card" role="status">
          <p class="status-text">{{ 'mcpProposals.loading' | transloco }}</p>
        </article>
      } @else if (terminalError(); as errorKey) {
        <article class="card proposal-card">
          <p class="form-error" role="alert">
            <mat-icon>error</mat-icon>
            <span>{{ errorKey | transloco }}</span>
          </p>
        </article>
      } @else if (proposal(); as item) {
        <article class="card proposal-card">
          <div class="proposal-header">
            <span class="status-pill" [attr.data-status]="effectiveStatus()">
              {{ statusLabelKey() | transloco }}
            </span>
          </div>

          @if (lockedReason(); as reasonKey) {
            <div class="state-banner state-warning" role="alert">
              <mat-icon>warning</mat-icon>
              <span>{{ reasonKey | transloco }}</span>
            </div>
          } @else if (stateNotice(); as notice) {
            <div
              class="state-banner"
              [class.state-success]="notice.kind === 'success'"
              [class.state-warning]="notice.kind === 'warning'"
              [class.state-error]="notice.kind === 'error'"
              [class.state-neutral]="notice.kind === 'neutral'"
              [attr.role]="notice.kind === 'error' ? 'alert' : 'status'"
            >
              <mat-icon>{{ notice.icon }}</mat-icon>
              <div class="state-banner-copy">
                <p>{{ notice.key | transloco }}</p>
                @if (item.resultMessage) {
                  <p class="result-message">{{ item.resultMessage }}</p>
                }
              </div>
            </div>
          }

          <dl class="proposal-details">
            @if (item.summary) {
              <div class="detail-row">
                <dt>{{ 'mcpProposals.field.summary' | transloco }}</dt>
                <dd>{{ item.summary }}</dd>
              </div>
            }
            @if (item.targetLabel) {
              <div class="detail-row">
                <dt>{{ 'mcpProposals.field.targetLabel' | transloco }}</dt>
                <dd>{{ item.targetLabel }}</dd>
              </div>
            }
            <div class="detail-row">
              <dt>{{ 'mcpProposals.field.operation' | transloco }}</dt>
              <dd><code>{{ item.operation }}</code></dd>
            </div>
            <div class="detail-row detail-row-split">
              <div>
                <dt>{{ 'mcpProposals.field.method' | transloco }}</dt>
                <dd><code class="http-method">{{ item.method }}</code></dd>
              </div>
              <div>
                <dt>{{ 'mcpProposals.field.path' | transloco }}</dt>
                <dd><code>{{ item.path }}</code></dd>
              </div>
            </div>
            <div class="detail-row detail-row-split">
              <div>
                <dt>{{ 'mcpProposals.field.status' | transloco }}</dt>
                <dd>{{ statusLabelKey() | transloco }}</dd>
              </div>
              <div>
                <dt>{{ 'mcpProposals.field.expiresAt' | transloco }}</dt>
                <dd>{{ formatDateTime(item.expiresAt) }}</dd>
              </div>
            </div>
            <div class="detail-row">
              <dt>{{ 'mcpProposals.field.body' | transloco }}</dt>
              <dd>
                @if (formattedBody(); as bodyText) {
                  <pre class="proposal-body"><code>{{ bodyText }}</code></pre>
                } @else {
                  <span class="status-text">{{ 'mcpProposals.noBody' | transloco }}</span>
                }
              </dd>
            </div>
          </dl>

          @if (isActionable()) {
            <form class="confirm-form" (ngSubmit)="confirm()">
              <p class="confirm-hint">{{ 'mcpProposals.confirmHint' | transloco }}</p>

              <mat-form-field appearance="outline" class="password-field">
                <mat-label>{{ 'mcpProposals.passwordLabel' | transloco }}</mat-label>
                <mat-icon matPrefix>lock</mat-icon>
                <input
                  matInput
                  name="password"
                  [type]="showPassword() ? 'text' : 'password'"
                  autocomplete="current-password"
                  [ngModel]="password()"
                  (ngModelChange)="onPasswordChange($event)"
                  [disabled]="submittingAction() !== null"
                />
                <button
                  matIconButton
                  matSuffix
                  type="button"
                  [attr.aria-label]="
                    (showPassword() ? 'login.hidePassword' : 'login.showPassword') | transloco
                  "
                  (click)="showPassword.set(!showPassword())"
                >
                  <mat-icon>{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
                </button>
              </mat-form-field>

              @if (actionError(); as errorKey) {
                <p class="form-error" role="alert">
                  <mat-icon>error</mat-icon>
                  <span>{{ errorKey | transloco }}</span>
                </p>
              }

              <div class="proposal-actions">
                <button
                  matButton="outlined"
                  type="button"
                  [disabled]="submittingAction() !== null"
                  (click)="reject()"
                >
                  {{
                    (submittingAction() === 'reject'
                      ? 'mcpProposals.cancelling'
                      : 'mcpProposals.cancel') | transloco
                  }}
                </button>
                <button
                  matButton="filled"
                  type="submit"
                  [disabled]="submittingAction() !== null"
                >
                  {{
                    (submittingAction() === 'confirm'
                      ? 'mcpProposals.confirming'
                      : 'mcpProposals.confirm') | transloco
                  }}
                </button>
              </div>
            </form>
          }
        </article>
      }
    </section>
  `,
  styles: `
    .proposal-page {
      max-width: 720px;
    }

    .proposal-card {
      display: grid;
      gap: 20px;
      padding: 24px;
    }

    .proposal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 650;
      background: var(--neutral-container);
      color: var(--text);

      &[data-status='proposed'],
      &[data-status='executing'] {
        background: var(--warning-container);
        color: var(--warning);
      }

      &[data-status='executed'] {
        background: var(--success-container);
        color: var(--success);
      }

      &[data-status='failed'] {
        background: var(--danger-container);
        color: var(--danger);
      }
    }

    .state-banner {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 12px;

      mat-icon {
        flex: none;
      }

      p {
        margin: 0;
      }
    }

    .state-banner-copy {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    .result-message {
      font-size: 13px;
      overflow-wrap: anywhere;
    }

    .state-success {
      background: var(--success-container);
      color: var(--success);
    }

    .state-warning {
      background: var(--warning-container);
      color: var(--warning);
    }

    .state-error {
      background: var(--danger-container);
      color: var(--danger);
    }

    .state-neutral {
      background: var(--neutral-container);
      color: var(--text);
    }

    .status-text {
      margin: 0;
      color: var(--muted);
    }

    .proposal-details {
      display: grid;
      gap: 12px;
      margin: 0;
    }

    .detail-row {
      display: grid;
      gap: 4px;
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

    .detail-row-split {
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px 16px;
    }

    .http-method {
      font-weight: 700;
      text-transform: uppercase;
    }

    .proposal-body {
      margin: 4px 0 0;
      padding: 12px 14px;
      border-radius: 10px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      font-size: 12px;
      font-weight: 400;
      line-height: 1.5;
      overflow-x: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .confirm-form {
      display: grid;
      gap: 14px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
    }

    .confirm-hint {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
    }

    .password-field {
      width: 100%;
    }

    .proposal-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 12px;
    }
  `,
})
export class McpProposalPageComponent {
  private readonly proposals = inject(McpProposalsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(PortalI18nService);

  readonly loading = signal(false);
  readonly proposal = signal<McpProposal | null>(null);
  readonly terminalError = signal<TerminalErrorKey | null>(null);
  readonly actionError = signal<ActionErrorKey | null>(null);
  readonly lockedReason = signal<LockedReasonKey | null>(null);
  readonly password = signal('');
  readonly showPassword = signal(false);
  readonly submittingAction = signal<'confirm' | 'reject' | null>(null);

  readonly effectiveStatus = computed<McpProposalStatus | (string & {})>(() => {
    const item = this.proposal();
    if (!item) return 'proposed';
    if (isProposalExpired(item)) return 'expired';
    return item.status;
  });

  readonly statusLabelKey = computed<StatusLabelKey>(() => {
    switch (this.effectiveStatus()) {
      case 'proposed':
        return 'mcpProposals.status.proposed';
      case 'executing':
        return 'mcpProposals.status.executing';
      case 'executed':
        return 'mcpProposals.status.executed';
      case 'failed':
        return 'mcpProposals.status.failed';
      case 'unknown':
        return 'mcpProposals.status.unknown';
      case 'rejected':
        return 'mcpProposals.status.rejected';
      case 'expired':
        return 'mcpProposals.status.expired';
      default:
        return 'mcpProposals.status.unknown';
    }
  });

  readonly stateNotice = computed<StateNotice | null>(() => {
    const status = this.effectiveStatus();
    if (status === 'proposed') return null;
    switch (status) {
      case 'executed':
        return { kind: 'success', icon: 'check_circle', key: 'mcpProposals.state.executed' };
      case 'rejected':
        return { kind: 'neutral', icon: 'cancel', key: 'mcpProposals.state.rejected' };
      case 'expired':
        return { kind: 'warning', icon: 'schedule', key: 'mcpProposals.state.expired' };
      case 'failed':
        return { kind: 'error', icon: 'error', key: 'mcpProposals.state.failed' };
      case 'unknown':
        return { kind: 'warning', icon: 'help_outline', key: 'mcpProposals.state.unknown' };
      case 'executing':
        return { kind: 'warning', icon: 'hourglass_top', key: 'mcpProposals.state.executing' };
      default:
        return { kind: 'neutral', icon: 'info', key: 'mcpProposals.state.alreadyDecided' };
    }
  });

  readonly isActionable = computed(() => {
    return (
      this.proposal() !== null &&
      this.effectiveStatus() === 'proposed' &&
      this.lockedReason() === null
    );
  });

  readonly formattedBody = computed(() => {
    const item = this.proposal();
    return item ? formatProposalBody(item.body) : null;
  });

  private proposalUuid = '';
  private loadSeq = 0;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      void this.load(params.get('uuid') ?? '');
    });
  }

  onPasswordChange(value: string): void {
    this.password.set(value);
    if (this.actionError() === 'mcpProposals.error.passwordRequired' && value.length > 0) {
      this.actionError.set(null);
    }
  }

  formatDateTime(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return new Intl.DateTimeFormat(this.i18n.language(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed);
  }

  async load(rawUuid: string): Promise<void> {
    const seq = ++this.loadSeq;
    const uuid = rawUuid.trim();
    this.proposalUuid = uuid;
    this.proposal.set(null);
    this.terminalError.set(null);
    this.actionError.set(null);
    this.lockedReason.set(null);
    this.password.set('');
    this.showPassword.set(false);
    this.submittingAction.set(null);

    if (!uuid) {
      this.loading.set(false);
      this.terminalError.set('mcpProposals.error.invalid');
      return;
    }

    this.loading.set(true);
    try {
      const data = await this.proposals.getProposal(uuid);
      if (seq !== this.loadSeq) return;
      this.proposal.set(data);
    } catch (error) {
      if (seq !== this.loadSeq) return;
      if (isExpiredProposalError(error)) {
        this.terminalError.set('mcpProposals.error.expired');
      } else if (isInvalidProposalError(error)) {
        this.terminalError.set('mcpProposals.error.invalid');
      } else {
        this.terminalError.set('mcpProposals.error.loadFailed');
      }
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }

  async confirm(): Promise<void> {
    const current = this.proposal();
    if (this.submittingAction() !== null || !this.isActionable() || !current || !this.proposalUuid) {
      return;
    }

    if (isProposalExpired(current)) {
      this.proposal.set({ ...current, status: 'expired' });
      this.password.set('');
      return;
    }

    const secret = this.password();
    if (!secret) {
      this.actionError.set('mcpProposals.error.passwordRequired');
      return;
    }

    this.submittingAction.set('confirm');
    this.actionError.set(null);
    try {
      const result = await this.proposals.confirmProposal(this.proposalUuid, secret);
      this.proposal.set({
        ...current,
        ...result,
        status: result?.status ?? 'executed',
      });
      this.password.set('');
      this.showPassword.set(false);
      this.submittingAction.set(null);
    } catch (error) {
      this.submittingAction.set(null);
      if (isWrongPasswordError(error)) {
        this.actionError.set('mcpProposals.error.wrongPassword');
      } else if (isRateLimitedError(error)) {
        this.actionError.set('mcpProposals.error.rateLimited');
      } else if (isExpiredProposalError(error)) {
        this.proposal.set({ ...current, status: 'expired' });
        this.password.set('');
      } else if (isStaleProposalError(error)) {
        this.lockedReason.set('mcpProposals.error.stale');
        this.password.set('');
      } else if (isAlreadyDecidedError(error)) {
        this.lockedReason.set('mcpProposals.error.alreadyDecided');
        this.password.set('');
      } else if (isInvalidProposalError(error)) {
        this.proposal.set(null);
        this.terminalError.set('mcpProposals.error.invalid');
      } else {
        this.actionError.set('mcpProposals.error.failed');
      }
    }
  }

  async reject(): Promise<void> {
    const current = this.proposal();
    if (this.submittingAction() !== null || !this.isActionable() || !current || !this.proposalUuid) {
      return;
    }

    if (isProposalExpired(current)) {
      this.proposal.set({ ...current, status: 'expired' });
      this.password.set('');
      return;
    }

    this.submittingAction.set('reject');
    this.actionError.set(null);
    try {
      const result = await this.proposals.rejectProposal(this.proposalUuid);
      this.proposal.set({
        ...current,
        ...result,
        status: result?.status ?? 'rejected',
      });
      this.password.set('');
      this.showPassword.set(false);
      this.submittingAction.set(null);
    } catch (error) {
      this.submittingAction.set(null);
      if (isExpiredProposalError(error)) {
        this.proposal.set({ ...current, status: 'expired' });
        this.password.set('');
      } else if (isStaleProposalError(error)) {
        this.lockedReason.set('mcpProposals.error.stale');
        this.password.set('');
      } else if (isAlreadyDecidedError(error)) {
        this.lockedReason.set('mcpProposals.error.alreadyDecided');
        this.password.set('');
      } else if (isInvalidProposalError(error)) {
        this.proposal.set(null);
        this.terminalError.set('mcpProposals.error.invalid');
      } else {
        this.actionError.set('mcpProposals.error.failed');
      }
    }
  }
}

function isInvalidProposalError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 400 ||
      error.status === 404 ||
      error.code === 'MCP_PROPOSAL_NOT_FOUND' ||
      error.code === 'MCP_PROPOSAL_INVALID')
  );
}

function isExpiredProposalError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 410 ||
      error.code === 'MCP_PROPOSAL_EXPIRED' ||
      (error.status === 409 && /expired/i.test(error.message)))
  );
}

function isWrongPasswordError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 401 ||
      error.code === 'MCP_REAUTH_REQUIRED' ||
      error.code === 'INVALID_PASSWORD' ||
      error.code === 'WRONG_PASSWORD' ||
      ((error.status === 400 || error.status === 403) && /password|reauth/i.test(error.message)))
  );
}

function isStaleProposalError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'MCP_PROPOSAL_STALE';
}

function isAlreadyDecidedError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 409 ||
      error.code === 'MCP_PROPOSAL_ALREADY_DECIDED' ||
      error.code === 'MCP_PROPOSAL_CONFLICT')
  );
}

function isRateLimitedError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}
