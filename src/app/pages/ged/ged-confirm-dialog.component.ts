import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { TranslocoPipe } from '@jsverse/transloco';
import { gedErrorKey } from './ged-manage';

export type GedConfirmData = {
  titleKey: string; messageKey: string; params?: Record<string, string>; confirmKey: string;
  /** Runs the confirmed action; a failure stays in the dialog with its message. */
  action: () => Promise<unknown>;
};

@Component({
  selector: 'mcp-ged-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.titleKey | transloco }}</h2>
    <mat-dialog-content>
      <p>{{ data.messageKey | transloco: data.params }}</p>
      @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button>
      <button matButton="filled" type="button" (click)="confirm()" [disabled]="busy()">{{ data.confirmKey | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.error { color: var(--mat-sys-error, #b3261e); } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class GedConfirmDialogComponent {
  readonly data = inject<GedConfirmData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedConfirmDialogComponent, boolean>>(MatDialogRef);
  readonly busy = signal(false);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  async confirm() {
    this.busy.set(true); this.error.set(null);
    try { await this.data.action(); this.ref.close(true); }
    catch (error) { this.error.set(gedErrorKey(error)); }
    finally { this.busy.set(false); }
  }
}
