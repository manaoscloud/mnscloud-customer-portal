import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { GedSignatureRequestService } from '../../services/ged-signature-request.service';
import { SignatureSignerInput, buildSignatureRequestPayload, signatureRequestErrorKey, validateSigners } from './ged-signature-requests';

export type SignatureRequestDialogData = { documentUUID: string; title: string; providerLabel?: string };
@Component({
  selector: 'mcp-ged-signature-request-dialog', imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, TranslocoPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h2 mat-dialog-title>{{ 'ged.signatureRequests.createTitle' | transloco }}</h2><mat-dialog-content>
    <p><strong>{{ data.title }}</strong></p><p class="meta">{{ 'ged.signatureRequests.provider' | transloco }}: {{ data.providerLabel || ('ged.signatureRequests.providerDefault' | transloco) }}</p>
    @for (signer of signers; track $index) { <div class="signer"><mat-form-field><mat-label>{{ 'ged.signatureRequests.name' | transloco }} {{ $index + 1 }}</mat-label><input matInput [(ngModel)]="signer.name" [disabled]="busy()" /></mat-form-field><mat-form-field><mat-label>{{ 'ged.signatureRequests.email' | transloco }}</mat-label><input matInput type="email" [(ngModel)]="signer.email" [disabled]="busy()" /></mat-form-field><mat-form-field><mat-label>{{ 'ged.signatureRequests.cpf' | transloco }}</mat-label><input matInput [(ngModel)]="signer.cpf" [disabled]="busy()" /></mat-form-field><button matIconButton type="button" (click)="remove($index)" [disabled]="busy() || signers.length === 1" [attr.aria-label]="'ged.signatureRequests.remove' | transloco"><mat-icon>close</mat-icon></button></div> }
    @if (signers.length < 10) { <button matButton type="button" (click)="add()" [disabled]="busy()"><mat-icon>person_add</mat-icon>{{ 'ged.signatureRequests.addSigner' | transloco }}</button> }
    <mat-form-field class="wide"><mat-label>{{ 'ged.signatureRequests.message' | transloco }}</mat-label><textarea matInput rows="3" maxlength="2000" [(ngModel)]="message" [disabled]="busy()"></textarea></mat-form-field><mat-form-field><mat-label>{{ 'ged.signatureRequests.dueDate' | transloco }}</mat-label><input matInput type="date" [(ngModel)]="dueDate" [disabled]="busy()" /></mat-form-field>
    @if (error(); as key) { <p class="error" role="alert">{{ key | transloco }}</p> }</mat-dialog-content><mat-dialog-actions><button matButton mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button><button matButton="filled" type="button" (click)="submit()" [disabled]="busy()">{{ 'ged.signatureRequests.send' | transloco }}</button></mat-dialog-actions>`,
  styles: [`.signer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.signer mat-form-field{flex:1 1 150px;min-width:130px}.wide{width:100%}.meta{opacity:.8}.error{color:var(--mat-sys-error,#b3261e)}`],
})
export class GedSignatureRequestDialogComponent {
  readonly data = inject<SignatureRequestDialogData>(MAT_DIALOG_DATA); private readonly ref = inject<MatDialogRef<GedSignatureRequestDialogComponent, boolean>>(MatDialogRef); private readonly service = inject(GedSignatureRequestService);
  readonly busy = signal(false); readonly error = signal<string | null>(null); signers: SignatureSignerInput[] = [{ name: '', email: '' }]; message = ''; dueDate = '';
  private readonly uuid = crypto.randomUUID().replaceAll('-', '').toUpperCase();
  constructor() { effect(() => this.ref.disableClose = this.busy()); }
  add() { if (this.signers.length < 10) this.signers = [...this.signers, { name: '', email: '' }]; }
  remove(index: number) { if (this.signers.length > 1) this.signers = this.signers.filter((_, i) => i !== index); }
  async submit() { const signers = this.signers.map((s) => ({ ...s, name: s.name.trim(), email: s.email.trim() })).filter((s) => s.name || s.email); if (!validateSigners(signers)) { this.error.set('ged.signatureRequests.error.signers'); return; } this.busy.set(true); this.error.set(null); try { await this.service.create(this.data.documentUUID, buildSignatureRequestPayload(this.uuid, signers, this.message, this.dueDate)); this.ref.close(true); } catch (e) { this.error.set(signatureRequestErrorKey(e)); } finally { this.busy.set(false); } }
}
