import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { GedRetention } from './ged-retention';
import { GedManageService } from './ged-manage.service';
import { gedErrorKey } from './ged-manage';

export type GedRetentionAction = 'hold' | 'request' | 'approve' | 'reject';
export type GedRetentionActionData = { item: GedRetention; action: GedRetentionAction };

@Component({
  selector: 'mcp-ged-retention-action-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h2 mat-dialog-title>{{ ('ged.retention.dialog.' + data.action + '.title') | transloco }}</h2>
    <mat-dialog-content><p><strong>{{ data.item.RdcTitle }}</strong></p>
      <mat-form-field class="field"><mat-label>{{ ('ged.retention.dialog.' + data.action + '.label') | transloco }}</mat-label>
        <textarea matInput [(ngModel)]="text" rows="4" maxlength="500" [required]="required()"></textarea>
      </mat-form-field>
      @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
    </mat-dialog-content><mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button>
      <button matButton="filled" type="button" (click)="submit()" [disabled]="busy() || (required() && !text.trim())">{{ ('ged.retention.dialog.' + data.action + '.confirm') | transloco }}</button>
    </mat-dialog-actions>`,
  styles: [`.field { width: 100%; } .error { color: var(--mat-sys-error); } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class GedRetentionActionDialogComponent {
  readonly data = inject<GedRetentionActionData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedRetentionActionDialogComponent, boolean>>(MatDialogRef);
  private readonly manage = inject(GedManageService);
  readonly busy = signal(false); readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  text = '';
  required = () => this.data.action === 'hold' || this.data.action === 'request' || this.data.action === 'reject';
  async submit() {
    if (this.required() && !this.text.trim()) return;
    this.busy.set(true); this.error.set(null);
    try {
      const revision = Number(this.data.item.RdcRevision ?? 0);
      if (this.data.action === 'hold') await this.manage.setCustomerHold(this.data.item.RdcUUID, !this.data.item.RdcCustomerHold, this.text.trim() || undefined, revision);
      if (this.data.action === 'request') await this.manage.requestDisposal(this.data.item.RdcUUID, this.text.trim(), revision);
      if (this.data.action === 'approve' || this.data.action === 'reject') await this.manage.decideDisposal(this.data.item.RdcUUID, this.data.action === 'approve', this.text.trim() || undefined, revision);
      this.ref.close(true);
    } catch (e) { this.error.set(gedErrorKey(e)); } finally { this.busy.set(false); }
  }
}
