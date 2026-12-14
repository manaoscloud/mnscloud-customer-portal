import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { ReviewBody, reviewBody } from './ged-access';
import { GedReviewItem, gedErrorKey } from './ged-manage';
import { GedManageService } from './ged-manage.service';

export type GedReviewDialogData = { item: GedReviewItem };

/** Approve or reject (reason mandatory) one document of the queue; closes with true after the server accepted it. */
@Component({
  selector: 'mcp-ged-review-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'ged.review.dialog.title' | transloco }}</h2>
    <mat-dialog-content>
      <p><strong>{{ data.item.Title }}</strong></p>
      <p class="meta">{{ data.item.DossierName }} · {{ data.item.TypeName }} · {{ data.item.UploaderName }}</p>
      @if (data.item.LatestVersionUUID) {
        <button matButton="outlined" type="button" (click)="open()" [disabled]="busy()"><mat-icon>download</mat-icon>{{ 'ged.review.open' | transloco }}</button>
      }
      <mat-form-field class="notes"><mat-label>{{ 'ged.review.notes' | transloco }}</mat-label>
        <textarea matInput name="notes" rows="4" maxlength="1000" [(ngModel)]="notes" [disabled]="busy()"></textarea>
        <mat-hint>{{ 'ged.review.notesHint' | transloco }}</mat-hint></mat-form-field>
      @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button>
      <button matButton="outlined" type="button" (click)="submit('rejected')" [disabled]="busy() || !notes.trim()">{{ 'ged.review.reject' | transloco }}</button>
      <button matButton="filled" type="button" (click)="submit('approved')" [disabled]="busy()">{{ 'ged.review.approve' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.notes { width: 100%; margin-top: 12px; } .meta { opacity: .8; } .error { color: var(--mat-sys-error, #b3261e); } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class GedReviewDialogComponent {
  readonly data = inject<GedReviewDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedReviewDialogComponent, boolean>>(MatDialogRef);
  private readonly manage = inject(GedManageService);
  readonly busy = signal(false);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  notes = '';

  async open() { await this.run(() => this.manage.openVersion(this.data.item)); }
  async submit(state: ReviewBody['state']) {
    const body = reviewBody(this.data.item, state, this.notes);
    if (!body) { this.error.set({ key: 'ged.review.notesRequired' }); return; }
    if (await this.run(() => this.manage.review(this.data.item.DocumentUUID, body))) this.ref.close(true);
  }
  private async run(task: () => Promise<unknown>): Promise<boolean> {
    this.busy.set(true); this.error.set(null);
    try { await task(); return true; } catch (e) { this.error.set(gedErrorKey(e)); return false; } finally { this.busy.set(false); }
  }
}
