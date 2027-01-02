import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { AuthService } from '../../core/auth/auth.service';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { SupportService } from './support.service';
import {
  MAX_SUPPORT_ATTACHMENT_BYTES,
  type SupportTicketAttachment,
  type SupportTicketConversationMessage,
  type SupportTicketDetail,
  type SupportTicketFollower,
  eventAuthorKey,
  formatAttachmentSize,
  isAllowedAttachmentFile,
  mapSupportPortalErrorKey,
  ticketStatusBadgeClass,
  ticketStatusKey,
} from './support.model';
import {
  SupportFollowerDialogComponent,
  type SupportFollowerDialogData,
} from './support-follower-dialog.component';

@Component({
  selector: 'mcp-support-ticket-detail',
  imports: [
    RouterLink,
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <div class="back-row">
        <a matButton="outlined" routerLink="/support">
          <mat-icon>arrow_back</mat-icon>
          {{ 'support.detail.back' | transloco }}
        </a>
      </div>

      @if (loading()) {
        <p role="status">{{ 'support.detail.loading' | transloco }}</p>
      } @else if (errorKey(); as errKey) {
        <p class="card notice" role="alert">{{ errKey | transloco }}</p>
      } @else if (ticket(); as t) {
        <header class="page-header ticket-header card">
          <div class="ticket-header-main">
            <div class="ticket-meta-top">
              <span class="protocol">{{ t.ticketID }}</span>
              <span class="badge" [class]="statusBadgeClass(t.status)">
                {{ statusKey(t.status) | transloco }}
              </span>
              @if (t.priorityName) {
                <span
                  class="priority-chip"
                  [style.--priority-color]="t.priorityColor || 'var(--muted)'"
                >
                  <span class="priority-dot"></span>
                  {{ t.priorityName }}
                </span>
              }
              @if (t.awaitingCustomer) {
                <span class="badge warning">{{ 'support.awaitingCustomer' | transloco }}</span>
              }
              @if (t.typeName) {
                <span class="meta-chip">{{ t.typeName }}</span>
              }
              @if (t.subscriptionID !== null) {
                <span class="meta-chip">
                  {{ 'support.subscriptionLabel' | transloco: { id: t.subscriptionID } }}
                </span>
              }
            </div>
            <h1>{{ t.subject }}</h1>
            <div class="ticket-info-grid">
              <span>
                <strong>{{ 'support.detail.handledBy' | transloco }}:</strong>
                {{ t.agentName || ('support.detail.supportTeam' | transloco) }}
                @if (t.teamName) {
                  · {{ t.teamName }}
                }
              </span>
              <span>{{ 'support.detail.openedAt' | transloco }}: {{ formatDateTime(t.openedAt) }}</span>
              <span>{{ 'support.detail.lastActivity' | transloco }}: {{ formatDateTime(t.lastActivityAt) }}</span>
              @if (t.closedAt) {
                <span>{{ 'support.detail.closedAt' | transloco }}: {{ formatDateTime(t.closedAt) }}</span>
              }
              @if (t.slaResponseDeadline) {
                <span>
                  {{ 'support.detail.slaResponseDeadline' | transloco }}: {{ formatDateTime(t.slaResponseDeadline) }}
                </span>
              }
              @if (t.slaResolutionDeadline) {
                <span>
                  {{ 'support.detail.slaResolutionDeadline' | transloco }}: {{ formatDateTime(t.slaResolutionDeadline) }}
                </span>
              }
              @if (t.firstResponseAt) {
                <span>
                  {{ 'support.detail.firstResponseAt' | transloco }}: {{ formatDateTime(t.firstResponseAt) }}
                </span>
              }
            </div>
          </div>

          <div class="ticket-header-actions">
            @if (canLeaveTicket(t)) {
              <button
                matButton="outlined"
                type="button"
                (click)="leaveTicket()"
                [disabled]="followerBusy()"
              >
                <mat-icon>person_remove</mat-icon>
                {{ 'support.detail.leaveTicketAction' | transloco }}
              </button>
            }

            @if (t.canReply) {
              @if (!confirmingClose()) {
                <button
                  matButton="outlined"
                  color="warn"
                  type="button"
                  (click)="confirmingClose.set(true)"
                  [disabled]="closing()"
                >
                  <mat-icon>check_circle</mat-icon>
                  {{ 'support.detail.closeAction' | transloco }}
                </button>
              } @else {
                <div class="confirm-close" role="region" [attr.aria-label]="'support.detail.closeConfirmTitle' | transloco">
                  <span>{{ 'support.detail.closeConfirmText' | transloco }}</span>
                  <div class="confirm-close-buttons">
                    <button
                      matButton="outlined"
                      type="button"
                      (click)="confirmingClose.set(false)"
                      [disabled]="closing()"
                    >
                      {{ 'support.dialog.cancel' | transloco }}
                    </button>
                    <button
                      matButton="filled"
                      color="warn"
                      type="button"
                      (click)="confirmClose()"
                      [disabled]="closing()"
                    >
                      {{ 'support.detail.closeConfirmAction' | transloco }}
                    </button>
                  </div>
                </div>
              }
            }
          </div>
        </header>

        <article class="card description-card">
          <h2>{{ 'support.detail.descriptionTitle' | transloco }}</h2>
          <p class="pre-wrap">{{ t.description }}</p>
        </article>

        <section class="card attachments-card">
          <div class="section-header">
            <h2>{{ 'support.detail.attachmentsTitle' | transloco }}</h2>
            @if (t.canReply) {
              <input
                #fileInput
                type="file"
                class="visually-hidden"
                accept="image/*,.pdf,text/plain,.txt,.csv,.log,.json,.xml"
                (change)="onFileSelected($event, fileInput)"
              />
              <button
                matButton="outlined"
                type="button"
                (click)="fileInput.click()"
                [disabled]="uploadingAttachment()"
              >
                <mat-icon>attach_file</mat-icon>
                {{ (uploadingAttachment() ? 'support.detail.uploadingAttachment' : 'support.detail.uploadAttachment') | transloco }}
              </button>
            }
          </div>
          @if (t.attachments.length === 0) {
            <p class="muted">{{ 'support.detail.noAttachments' | transloco }}</p>
          } @else {
            <ul class="attachment-list">
              @for (att of t.attachments; track att.attachmentUUID) {
                <li class="attachment-item">
                  <div class="attachment-info">
                    <strong class="attachment-name">{{ att.fileName }}</strong>
                    <span class="attachment-meta">
                      {{ formatSize(att.sizeBytes) }} · {{ formatDateTime(att.createdAt) }}
                    </span>
                  </div>
                  <button
                    matButton="outlined"
                    type="button"
                    (click)="downloadAttachment(att)"
                    [disabled]="downloadingAttachmentUUID() === att.attachmentUUID"
                  >
                    <mat-icon>download</mat-icon>
                    {{ 'support.detail.downloadAttachment' | transloco }}
                  </button>
                </li>
              }
            </ul>
          }
        </section>

        <section class="card followers-card">
          <div class="section-header">
            <h2>{{ 'support.detail.followersTitle' | transloco }}</h2>
            @if (t.canManageFollowers) {
              <button
                matButton="outlined"
                type="button"
                (click)="openAddFollowerDialog()"
                [disabled]="followerBusy()"
              >
                <mat-icon>person_add</mat-icon>
                {{ 'support.detail.addFollowerAction' | transloco }}
              </button>
            }
          </div>
          @if (t.followers.length === 0) {
            <p class="muted">{{ 'support.detail.noFollowers' | transloco }}</p>
          } @else {
            <ul class="follower-list">
              @for (follower of t.followers; track follower.portalUserUUID) {
                <li class="follower-item">
                  <span class="follower-name">{{ follower.name }}</span>
                  @if (t.canManageFollowers) {
                    <button
                      matButton="outlined"
                      type="button"
                      (click)="removeFollower(follower)"
                      [disabled]="followerBusy()"
                    >
                      <mat-icon>close</mat-icon>
                      {{ 'support.detail.removeFollower' | transloco }}
                    </button>
                  }
                </li>
              }
            </ul>
          }
        </section>

        <section class="card timeline-card">
          <h2>{{ 'support.detail.timelineTitle' | transloco }}</h2>
          @if (t.events.length === 0) {
            <p class="muted">{{ 'support.detail.noEvents' | transloco }}</p>
          } @else {
            <ul class="timeline-list">
              @for (ev of t.events; track ev.eventUUID) {
                <li class="timeline-item" [class.requester]="ev.authorKind === 'requester'">
                  <div class="timeline-item-header">
                    <span class="badge" [class.info]="ev.authorKind === 'agent'" [class.success]="ev.authorKind === 'requester'">
                      {{ authorKey(ev.authorKind) | transloco }}
                    </span>
                    <span class="timeline-date">{{ formatDateTime(ev.createdAt) }}</span>
                  </div>
                  @if (ev.message) {
                    <p class="pre-wrap timeline-message">{{ ev.message }}</p>
                  } @else if (ev.type === 'status' && ev.statusTo) {
                    <p class="timeline-status-change">
                      {{ 'support.detail.statusChangedTo' | transloco }}:
                      <strong>{{ statusKey(ev.statusTo) | transloco }}</strong>
                    </p>
                  }
                </li>
              }
            </ul>
          }
        </section>

        <section class="card conversation-history-card">
          <h2>{{ 'support.detail.conversationHistoryTitle' | transloco }}</h2>
          @if (conversationHistoryLoading() && conversationMessages().length === 0) {
            <p class="muted" role="status">{{ 'support.detail.conversationHistoryLoading' | transloco }}</p>
          } @else if (conversationMessages().length === 0) {
            <p class="muted">{{ 'support.detail.noConversationMessages' | transloco }}</p>
          } @else {
            <ol class="conversation-message-list">
              @for (message of conversationMessages(); track message.messageUUID) {
                <li class="conversation-message">
                  <div class="conversation-message-header">
                    <span>
                      {{ message.authorName || ('support.detail.conversationAuthor' | transloco) }}
                    </span>
                    <span class="timeline-date">{{ formatDateTime(message.createdAt) }}</span>
                  </div>
                  @if (message.body) {
                    <p class="pre-wrap timeline-message">{{ message.body }}</p>
                  }
                  @if (message.media || message.attachmentReference || message.pendingAttachmentReference) {
                    <p class="conversation-attachment">
                      {{ 'support.detail.attachment' | transloco }}
                      @if (message.attachmentReference || message.media) {
                        <span>{{ message.attachmentReference || message.media }}</span>
                      } @else {
                        <span>{{ 'support.detail.attachmentPending' | transloco }}</span>
                      }
                    </p>
                  }
                </li>
              }
            </ol>
            @if (conversationHistoryNextBefore()) {
              <button
                matButton="outlined"
                type="button"
                class="load-more"
                (click)="loadMoreConversationMessages()"
                [disabled]="conversationHistoryLoading()"
              >
                {{ (conversationHistoryLoading() ? 'support.detail.loadingMore' : 'support.detail.loadMore') | transloco }}
              </button>
            }
          }
        </section>

        @if (actionErrorKey(); as actErr) {
          <p class="card notice" role="alert">{{ actErr | transloco }}</p>
        }

        @if (t.canReply) {
          <section class="card reply-card">
            <h2>{{ 'support.detail.replyTitle' | transloco }}</h2>
            <form (ngSubmit)="submitReply()">
              <mat-form-field appearance="outline" class="full-width">
                <mat-label>{{ 'support.detail.replyPlaceholder' | transloco }}</mat-label>
                <textarea
                  matInput
                  [(ngModel)]="replyMessage"
                  name="replyMessage"
                  rows="4"
                  maxlength="10000"
                  required
                  [disabled]="replying()"
                ></textarea>
              </mat-form-field>
              <div class="reply-actions">
                <button
                  matButton="filled"
                  type="submit"
                  [disabled]="replying() || !replyMessage.trim()"
                >
                  {{ (replying() ? 'support.detail.sendingReply' : 'support.detail.sendReply') | transloco }}
                </button>
              </div>
            </form>
          </section>
        } @else {
          <p class="card muted" role="status">{{ 'support.detail.closedNotice' | transloco }}</p>
        }
      }
    </section>
  `,
  styles: [
    `
      .back-row {
        margin-bottom: 16px;
      }
      .ticket-header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        margin-bottom: 16px;
      }
      .ticket-header-main {
        flex: 1 1 320px;
        min-width: 0;
      }
      .ticket-header-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .ticket-meta-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
      }
      .protocol {
        font-family: monospace;
        font-weight: 600;
        font-size: 0.9rem;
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
        font-size: 0.85rem;
        opacity: 0.8;
      }
      .ticket-info-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 18px;
        font-size: 0.875rem;
        opacity: 0.85;
        margin: 8px 0 0;
      }
      .confirm-close {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px;
        border-radius: 8px;
        border: 1px solid var(--border, var(--mat-sys-outline-variant, #ccc));
      }
      .confirm-close-buttons {
        display: flex;
        gap: 8px;
        justify-content: flex-end;
      }
      .section-header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        margin-bottom: 8px;
      }
      .section-header h2 {
        margin: 0;
      }
      .visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
      .description-card,
      .attachments-card,
      .followers-card,
      .timeline-card,
      .conversation-history-card,
      .reply-card {
        margin-bottom: 16px;
      }
      .attachment-list,
      .follower-list {
        list-style: none;
        padding: 0;
        margin: 12px 0 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .attachment-item,
      .follower-item {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 8px 12px;
        padding: 10px 12px;
        border-radius: 8px;
        border: 1px solid var(--border, var(--mat-sys-outline-variant, #e0e0e0));
      }
      .attachment-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .attachment-name {
        overflow-wrap: anywhere;
      }
      .attachment-meta {
        font-size: 0.8rem;
        opacity: 0.75;
      }
      .pre-wrap {
        white-space: pre-wrap;
        word-break: break-word;
        margin: 0;
      }
      .timeline-list {
        list-style: none;
        padding: 0;
        margin: 12px 0 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .timeline-item {
        padding: 12px;
        border-radius: 8px;
        border: 1px solid var(--border, var(--mat-sys-outline-variant, #e0e0e0));
      }
      .timeline-item-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
      }
      .timeline-date {
        font-size: 0.8rem;
        opacity: 0.75;
      }
      .timeline-status-change {
        margin: 0;
        font-size: 0.9rem;
      }
      .full-width {
        width: 100%;
      }
      .reply-actions {
        display: flex;
        justify-content: flex-end;
      }
      .muted {
        opacity: 0.75;
      }
      .conversation-message-list {
        list-style: none;
        padding: 0;
        margin: 12px 0 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .conversation-message {
        padding: 12px;
        border-radius: 8px;
        border: 1px solid var(--border, var(--mat-sys-outline-variant, #e0e0e0));
      }
      .conversation-message-header {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
        font-size: 0.9rem;
        font-weight: 600;
      }
      .conversation-attachment {
        margin: 8px 0 0;
        font-size: 0.875rem;
        opacity: 0.8;
      }
      .load-more {
        margin-top: 16px;
      }
      @media (max-width: 640px) {
        .ticket-header-actions {
          width: 100%;
        }
        .attachment-item,
        .follower-item {
          align-items: flex-start;
        }
      }
    `,
  ],
})
export class SupportTicketDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly support = inject(SupportService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly i18n = inject(PortalI18nService);
  private readonly snackBar = inject(MatSnackBar);

  readonly ticket = signal<SupportTicketDetail | null>(null);
  readonly loading = signal(true);
  readonly errorKey = signal<string | null>(null);
  readonly actionErrorKey = signal<string | null>(null);
  readonly replying = signal(false);
  readonly closing = signal(false);
  readonly confirmingClose = signal(false);
  readonly followerBusy = signal(false);
  readonly uploadingAttachment = signal(false);
  readonly downloadingAttachmentUUID = signal<string | null>(null);
  readonly conversationMessages = signal<SupportTicketConversationMessage[]>([]);
  readonly conversationHistoryNextBefore = signal<string | null>(null);
  readonly conversationHistoryLoading = signal(false);

  readonly currentUserUUID = computed(() => this.auth.user()?.uuid ?? null);

  replyMessage = '';
  private currentUuid = '';

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const uuid = params.get('uuid')?.trim() ?? '';
      this.currentUuid = uuid;
      if (uuid) {
        void this.load(uuid);
      } else {
        this.loading.set(false);
        this.errorKey.set('support.errors.ticketNotFound');
      }
    });
  }

  async load(uuid: string): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    this.actionErrorKey.set(null);
    this.confirmingClose.set(false);
    this.conversationMessages.set([]);
    this.conversationHistoryNextBefore.set(null);
    try {
      const detail = await this.support.getTicket(uuid);
      this.ticket.set(detail);
    } catch (error) {
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.loadFailed'));
      return;
    } finally {
      this.loading.set(false);
    }
    // The conversation history is secondary: its failure never hides the ticket.
    await this.loadConversationMessages(uuid);
  }

  async loadConversationMessages(uuid = this.currentUuid, before?: string | null): Promise<void> {
    if (!uuid || this.conversationHistoryLoading()) return;
    this.conversationHistoryLoading.set(true);
    try {
      const page = await this.support.listTicketConversationMessages(uuid, 50, before);
      const merged = before
        ? [...page.items, ...this.conversationMessages()]
        : page.items;
      const unique = new Map(merged.map((message) => [message.messageUUID, message]));
      this.conversationMessages.set(
        [...unique.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      );
      this.conversationHistoryNextBefore.set(page.nextBefore);
    } catch {
      if (!before) {
        this.conversationMessages.set([]);
        this.conversationHistoryNextBefore.set(null);
      }
    } finally {
      this.conversationHistoryLoading.set(false);
    }
  }

  loadMoreConversationMessages(): void {
    const before = this.conversationHistoryNextBefore();
    if (before) void this.loadConversationMessages(this.currentUuid, before);
  }

  canLeaveTicket(ticket: SupportTicketDetail): boolean {
    const userUUID = this.currentUserUUID();
    if (!userUUID || ticket.isMine) return false;
    return ticket.followers.some((f) => f.portalUserUUID === userUUID);
  }

  openAddFollowerDialog(): void {
    const t = this.ticket();
    if (!t || !t.canManageFollowers) return;
    const data: SupportFollowerDialogData = { ticketUUID: t.ticketUUID };
    const ref = this.dialog.open(SupportFollowerDialogComponent, {
      width: '420px',
      maxWidth: '95vw',
      data,
    });
    ref.afterClosed().subscribe((updated?: SupportTicketDetail) => {
      if (updated?.ticketUUID) {
        this.ticket.set(updated);
        this.snackBar.open(this.i18n.t('support.detail.followerAdded'), undefined, {
          duration: 3000,
        });
      }
    });
  }

  async removeFollower(follower: SupportTicketFollower): Promise<void> {
    if (!this.currentUuid || this.followerBusy()) return;
    this.followerBusy.set(true);
    this.actionErrorKey.set(null);
    try {
      const result = await this.support.removeFollower(
        this.currentUuid,
        follower.portalUserUUID,
      );
      if (result.left) {
        this.snackBar.open(this.i18n.t('support.detail.leftTicketSuccess'), undefined, {
          duration: 3000,
        });
        void this.router.navigate(['/support']);
        return;
      }
      this.ticket.set(result.detail);
      this.snackBar.open(this.i18n.t('support.detail.followerRemoved'), undefined, {
        duration: 3000,
      });
    } catch (error) {
      this.actionErrorKey.set(mapSupportPortalErrorKey(error, 'support.errors.followerRemoveFailed'));
    } finally {
      this.followerBusy.set(false);
    }
  }

  async leaveTicket(): Promise<void> {
    const userUUID = this.currentUserUUID();
    if (!userUUID || !this.currentUuid || this.followerBusy()) return;
    this.followerBusy.set(true);
    this.actionErrorKey.set(null);
    try {
      const result = await this.support.removeFollower(this.currentUuid, userUUID);
      if (result.left) {
        this.snackBar.open(this.i18n.t('support.detail.leftTicketSuccess'), undefined, {
          duration: 3000,
        });
        void this.router.navigate(['/support']);
        return;
      }
      this.ticket.set(result.detail);
    } catch (error) {
      this.actionErrorKey.set(mapSupportPortalErrorKey(error, 'support.errors.followerRemoveFailed'));
    } finally {
      this.followerBusy.set(false);
    }
  }

  async onFileSelected(event: Event, input: HTMLInputElement): Promise<void> {
    const target = event.target as HTMLInputElement | null;
    const file = target?.files?.[0];
    input.value = '';
    if (!file || !this.currentUuid || this.uploadingAttachment()) return;

    if (file.size > MAX_SUPPORT_ATTACHMENT_BYTES) {
      this.actionErrorKey.set('support.errors.attachmentTooLarge');
      return;
    }
    if (!isAllowedAttachmentFile(file)) {
      this.actionErrorKey.set('support.errors.attachmentInvalidType');
      return;
    }

    this.uploadingAttachment.set(true);
    this.actionErrorKey.set(null);
    try {
      const attachment = await this.support.uploadAttachment(this.currentUuid, file);
      this.ticket.update((current) =>
        current
          ? {
              ...current,
              attachments: [...current.attachments, attachment],
            }
          : current,
      );
      this.snackBar.open(this.i18n.t('support.detail.attachmentUploaded'), undefined, {
        duration: 3000,
      });
    } catch (error) {
      this.actionErrorKey.set(
        mapSupportPortalErrorKey(error, 'support.errors.attachmentUploadFailed'),
      );
    } finally {
      this.uploadingAttachment.set(false);
    }
  }

  async downloadAttachment(attachment: SupportTicketAttachment): Promise<void> {
    if (!this.currentUuid || this.downloadingAttachmentUUID()) return;
    this.downloadingAttachmentUUID.set(attachment.attachmentUUID);
    this.actionErrorKey.set(null);
    try {
      const blob = await this.support.downloadAttachment(
        this.currentUuid,
        attachment.attachmentUUID,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.fileName || 'attachment';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      this.actionErrorKey.set(
        mapSupportPortalErrorKey(error, 'support.errors.attachmentDownloadFailed'),
      );
    } finally {
      this.downloadingAttachmentUUID.set(null);
    }
  }

  async submitReply(): Promise<void> {
    const trimmed = this.replyMessage.trim();
    if (!trimmed || !this.currentUuid || this.replying()) return;

    this.replying.set(true);
    this.actionErrorKey.set(null);
    try {
      const updated = await this.support.replyTicket(this.currentUuid, trimmed);
      this.ticket.set(updated);
      this.replyMessage = '';
      this.snackBar.open(this.i18n.t('support.detail.replySuccess'), undefined, { duration: 3000 });
    } catch (error) {
      this.actionErrorKey.set(mapSupportPortalErrorKey(error, 'support.errors.replyFailed'));
    } finally {
      this.replying.set(false);
    }
  }

  async confirmClose(): Promise<void> {
    if (!this.currentUuid || this.closing()) return;

    this.closing.set(true);
    this.actionErrorKey.set(null);
    try {
      const updated = await this.support.closeTicket(this.currentUuid);
      this.ticket.set(updated);
      this.confirmingClose.set(false);
      this.snackBar.open(this.i18n.t('support.detail.closeSuccess'), undefined, { duration: 3000 });
    } catch (error) {
      this.actionErrorKey.set(mapSupportPortalErrorKey(error, 'support.errors.closeFailed'));
    } finally {
      this.closing.set(false);
    }
  }

  statusKey = ticketStatusKey;
  statusBadgeClass = ticketStatusBadgeClass;
  authorKey = eventAuthorKey;
  formatSize = formatAttachmentSize;

  formatDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString(this.i18n.language());
  }
}
