import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { PendingSignature, actionBody, signatureErrorKey, signatureResultKey } from './ged-signature';
import { unwrap } from './ged-upload';

export type GedSignatureDialogData = { item: PendingSignature; action: 'sign' | 'decline'; seenSha256?: string | null };
export type GedSignatureDialogResult = { resultKey: string };

@Component({
  selector: 'mcp-ged-signature-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ (data.action === 'sign' ? 'ged.signatures.signTitle' : 'ged.signatures.declineTitle') | transloco }}</h2>
    <mat-dialog-content>
      <p><strong>{{ data.item.RdcTitle }}</strong></p>
      @if (data.action === 'sign') {
        <mat-checkbox [(ngModel)]="agreed" [disabled]="busy()">{{ 'ged.signatures.agree' | transloco }}</mat-checkbox>
      } @else {
        <mat-form-field class="reason"><mat-label>{{ 'ged.signatures.reason' | transloco }}</mat-label>
          <textarea matInput [(ngModel)]="reason" maxlength="500" rows="3" [disabled]="busy()"></textarea></mat-form-field>
      }
      @if (error(); as key) { <p class="error" role="alert">{{ key | transloco }}</p> }
      @if (busy()) { <p role="status">{{ 'ged.signatures.sending' | transloco }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.viewer.close' | transloco }}</button>
      <button matButton="filled" type="button" (click)="confirm()" [disabled]="busy() || (data.action === 'sign' && !agreed)">
        {{ (data.action === 'sign' ? 'ged.signatures.sign' : 'ged.signatures.decline') | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .reason { width: 100%; min-width: min(420px, 80vw); } .error { color: var(--mat-sys-error, #b3261e); margin: 8px 0 0; }
    mat-dialog-actions { justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
  `],
})
export class GedSignatureDialogComponent {
  readonly data = inject<GedSignatureDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedSignatureDialogComponent, GedSignatureDialogResult>>(MatDialogRef);
  private readonly api = inject(ApiService);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  agreed = false;
  reason = '';

  constructor() {
    effect(() => this.ref.disableClose = this.busy());
  }

  async confirm() {
    if (this.busy() || (this.data.action === 'sign' && !this.agreed)) return;
    this.busy.set(true); this.error.set(null);
    const base = `customer-portal/ged/signatures/${encodeURIComponent(this.data.item.GsgUUID)}`;
    try {
      // The hash was computed from the bytes the customer opened ("Ver documento"); the dialog never downloads.
      const seen = this.data.action === 'sign' ? (this.data.seenSha256 ?? null) : null;
      if (this.data.action === 'sign' && !seen) { this.error.set('ged.signatures.error.notOpened'); return; }
      const body = unwrap<{ state?: string }>(await this.api.post(`${base}/action`, actionBody(this.data.action, seen, this.reason)));
      this.ref.close({ resultKey: signatureResultKey(body?.state) });
    } catch (error) { this.error.set(signatureErrorKey(error)); }
    finally { this.busy.set(false); }
  }
}
