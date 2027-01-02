import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { SupportService } from './support.service';
import {
  type SupportTicketDetail,
  type SupportTicketFollowerCandidate,
  mapSupportPortalErrorKey,
} from './support.model';

export interface SupportFollowerDialogData {
  ticketUUID: string;
}

@Component({
  selector: 'mcp-support-follower-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'support.detail.addFollowerTitle' | transloco }}</h2>

    <form (ngSubmit)="submit()">
      <mat-dialog-content class="dialog-content">
        @if (loading()) {
          <p role="status">{{ 'support.detail.loadingCandidates' | transloco }}</p>
        } @else if (availableCandidates().length === 0) {
          <p class="muted">{{ 'support.detail.noFollowerCandidates' | transloco }}</p>
        } @else {
          <mat-form-field appearance="outline" class="full-width">
            <mat-label>{{ 'support.detail.followerCandidateLabel' | transloco }}</mat-label>
            <mat-select
              [(ngModel)]="selectedUserUUID"
              name="selectedUserUUID"
              required
              [disabled]="busy()"
            >
              @for (candidate of candidates(); track candidate.portalUserUUID) {
                <mat-option
                  [value]="candidate.portalUserUUID"
                  [disabled]="candidate.isFollower"
                >
                  {{ candidate.name }}
                  @if (candidate.isFollower) {
                    ({{ 'support.detail.alreadyFollowing' | transloco }})
                  }
                </mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

        @if (errorKey(); as errKey) {
          <p class="notice" role="alert">{{ errKey | transloco }}</p>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button matButton="outlined" type="button" (click)="close()" [disabled]="busy()">
          {{ 'support.dialog.cancel' | transloco }}
        </button>
        @if (availableCandidates().length > 0) {
          <button
            matButton="filled"
            type="submit"
            [disabled]="busy() || loading() || !selectedUserUUID"
          >
            {{ (busy() ? 'support.detail.addingFollower' : 'support.detail.addFollowerAction') | transloco }}
          </button>
        }
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    `
      .dialog-content {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: min(360px, 80vw);
        padding-top: 8px;
      }
      .full-width {
        width: 100%;
      }
      .muted {
        opacity: 0.75;
      }
    `,
  ],
})
export class SupportFollowerDialogComponent implements OnInit {
  private readonly support = inject(SupportService);
  private readonly dialogRef = inject(MatDialogRef<SupportFollowerDialogComponent>);
  private readonly data = inject<SupportFollowerDialogData>(MAT_DIALOG_DATA);

  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly errorKey = signal<string | null>(null);
  readonly candidates = signal<SupportTicketFollowerCandidate[]>([]);

  selectedUserUUID = '';

  ngOnInit(): void {
    void this.loadCandidates();
  }

  availableCandidates(): SupportTicketFollowerCandidate[] {
    return this.candidates().filter((c) => !c.isFollower);
  }

  async loadCandidates(): Promise<void> {
    this.loading.set(true);
    this.errorKey.set(null);
    try {
      const items = await this.support.listFollowerCandidates(this.data.ticketUUID);
      this.candidates.set(items);
      const firstAvailable = items.find((c) => !c.isFollower);
      if (firstAvailable) {
        this.selectedUserUUID = firstAvailable.portalUserUUID;
      }
    } catch (error) {
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    if (!this.selectedUserUUID || this.busy()) return;
    this.busy.set(true);
    this.errorKey.set(null);
    try {
      const detail: SupportTicketDetail = await this.support.addFollower(
        this.data.ticketUUID,
        this.selectedUserUUID,
      );
      this.dialogRef.close(detail);
    } catch (error) {
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.followerAddFailed'));
    } finally {
      this.busy.set(false);
    }
  }

  close(): void {
    this.dialogRef.close();
  }
}
