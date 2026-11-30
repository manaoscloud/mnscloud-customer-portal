import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { GedUploadDialogComponent } from './ged-upload-dialog.component';
import {
  PortalRequest, Submission, UploadDraft, UploadOptions, draftFromRequest, requestCanSend, reviewStateKey, unwrap,
} from './ged-upload';

@Component({
  selector: 'mcp-ged-upload-section',
  imports: [DatePipe, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (options(); as opts) {
      @if (opts.accounts.length > 0 || requests().length > 0 || submissions().length > 0) {
      <section class="upload" [attr.aria-label]="'ged.upload.title' | transloco">
        <div class="head">
          <h2>{{ 'ged.upload.sectionTitle' | transloco }}</h2>
          @if (opts.accounts.length > 0) {
            <button matButton="filled" type="button" (click)="open()"><mat-icon>upload_file</mat-icon>{{ 'ged.upload.title' | transloco }}</button>
          }
        </div>
        @if (requests().length > 0) {
          <h3>{{ 'ged.requests.title' | transloco }}</h3>
          <div class="list">
            @for (request of requests(); track request.GdrUUID) {
              <article class="card item">
                <div><strong>{{ request.GdrTitle }}</strong>
                  <p class="meta">{{ request.GacName }} · {{ request.RdtName }}</p>
                  @if (request.GdrNotes) { <p class="meta">{{ request.GdrNotes }}</p> }
                  @if (request.GdrDueDate) { <p class="meta">{{ 'ged.requests.due' | transloco }}: {{ request.GdrDueDate | date: 'shortDate' : 'UTC' }}</p> }
                  <p class="meta">{{ 'ged.requests.state.' + stateOf(request) | transloco }}</p></div>
                @if (canSend(request)) {
                  <button matButton="outlined" type="button" (click)="open(request)"><mat-icon>upload</mat-icon>{{ 'ged.requests.send' | transloco }}</button>
                }
              </article>
            }
          </div>
        }
        <h3>{{ 'ged.submissions.title' | transloco }}</h3>
        @if (submissionsError()) { <p class="card" role="alert">{{ 'ged.submissions.error' | transloco }}</p> }
        @else if (submissions().length === 0) { <p class="card">{{ 'ged.submissions.empty' | transloco }}</p> }
        <div class="list">
          @for (item of submissions(); track item.RdcUUID) {
            <article class="card item">
              <div><strong>{{ item.RdcTitle }}</strong>
                <p class="meta">{{ item.RdtName }} · {{ item.GacName }}</p>
                @if (item.RdcDateCreated) { <p class="meta">{{ item.RdcDateCreated | date: 'short' }}</p> }
                <p class="meta"><span class="state state-{{ review(item) }}">{{ 'ged.review.' + review(item) | transloco }}</span>
                  @if (review(item) === 'rejected' && item.RdcReviewNotes) { · {{ 'ged.review.reason' | transloco }}: {{ item.RdcReviewNotes }} }</p></div>
            </article>
          }
        </div>
      </section>
      }
    }
  `,
  styles: [`
    .upload { margin-bottom: 24px; display: grid; gap: 12px; }
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    h2, h3 { margin: 0; } h2 { font-size: 1.2rem; } h3 { font-size: 1rem; }
    .list { display: grid; gap: 12px; }
    .item { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 16px; }
    .item > div { min-width: 0; flex: 1 1 220px; overflow-wrap: anywhere; } .meta { margin: 4px 0 0; opacity: .8; }
    .state { font-weight: 500; } .state-approved { color: var(--mat-sys-primary, #0b6b2f); } .state-rejected { color: var(--mat-sys-error, #b3261e); }
  `],
})
export class GedUploadSectionComponent {
  private readonly api = inject(ApiService);
  private readonly dialog = inject(MatDialog);
  /** null until the options load, and for good when the API answers 403: the whole section stays hidden. */
  readonly options = signal<UploadOptions | null>(null);
  readonly requests = signal<PortalRequest[]>([]);
  readonly submissions = signal<Submission[]>([]);
  readonly submissionsError = signal(false);
  readonly canSend = requestCanSend;
  readonly review = (item: Submission) => reviewStateKey(item.RdcReviewState);
  readonly stateOf = (request: PortalRequest) => String(request.GdrState ?? 'open').toLowerCase();

  constructor() { void this.init(); }

  async init() {
    try {
      this.options.set(unwrap<UploadOptions>(await this.api.get('customer-portal/ged/upload-options')));
    } catch {
      return; // 403 (cannot send) or any failure: no upload UI
    }
    await Promise.all([this.loadRequests(), this.loadSubmissions()]);
  }
  async loadRequests() {
    try {
      const body = unwrap<{ items: PortalRequest[] }>(await this.api.get('customer-portal/ged/requests'));
      this.requests.set((body.items ?? []).filter((r) => ['open', 'submitted'].includes(String(r.GdrState).toLowerCase())));
    } catch { this.requests.set([]); }
  }
  async loadSubmissions() {
    this.submissionsError.set(false);
    try {
      const body = unwrap<{ items: Submission[] }>(await this.api.get('customer-portal/ged/submissions?limit=20&offset=0'));
      this.submissions.set(body.items ?? []);
    } catch { this.submissions.set([]); this.submissionsError.set(true); }
  }
  open(request?: PortalRequest) {
    const options = this.options();
    if (!options) return;
    const draft: UploadDraft | undefined = request ? draftFromRequest(request) : undefined;
    this.dialog.open(GedUploadDialogComponent, { width: '520px', maxWidth: '95vw', autoFocus: 'dialog', data: { options, draft } })
      .afterClosed().subscribe((sent) => { if (sent) void Promise.all([this.loadSubmissions(), this.loadRequests()]); });
  }
}
