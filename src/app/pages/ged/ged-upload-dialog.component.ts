import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import {
  UPLOAD_ACCEPT, UploadDraft, UploadOptions, buildUploadForm, newSubmissionIds, unwrap, uploadDraftComplete, uploadErrorKey, validateUploadFile,
} from './ged-upload';

export type GedUploadDialogData = { options: UploadOptions; draft?: UploadDraft };

@Component({
  selector: 'mcp-ged-upload-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'ged.upload.title' | transloco }}</h2>
    <mat-dialog-content>
      <form class="form" (ngSubmit)="send()" id="ged-upload-form">
        <mat-form-field><mat-label>{{ 'ged.filter.account' | transloco }}</mat-label>
          <mat-select name="account" [(ngModel)]="accountUUID" [disabled]="locked || sending()" required>
            @for (item of data.options.accounts; track item.GedAccountGacUUID) { <mat-option [value]="item.GedAccountGacUUID">{{ item.GacName }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.type' | transloco }}</mat-label>
          <mat-select name="type" [(ngModel)]="typeUUID" [disabled]="locked || sending()" required>
            @for (item of data.options.types; track item.RegDocumentTypeRdtUUID) { <mat-option [value]="item.RegDocumentTypeRdtUUID">{{ item.RdtName }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.upload.documentTitle' | transloco }}</mat-label>
          <input matInput name="title" [(ngModel)]="title" maxlength="200" [disabled]="sending()" required /></mat-form-field>
        <div class="file">
          <label for="ged-upload-file">{{ 'ged.upload.file' | transloco }}</label>
          <input id="ged-upload-file" type="file" [accept]="accept" (change)="pick($event)" [disabled]="sending()" />
          <small>{{ 'ged.upload.fileHelp' | transloco }}</small>
        </div>
        @if (error(); as key) { <p class="error" role="alert">{{ key | transloco }}</p> }
        @if (sending()) { <mat-progress-bar mode="indeterminate" [attr.aria-label]="'ged.upload.sending' | transloco" /><p role="status">{{ 'ged.upload.sending' | transloco }}</p> }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="sending()">{{ 'ged.viewer.close' | transloco }}</button>
      <button matButton="filled" type="submit" form="ged-upload-form" [disabled]="sending() || !complete()">{{ 'ged.upload.send' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .form { display: grid; gap: 8px; min-width: min(420px, 80vw); }
    .file { display: grid; gap: 4px; } .file small { opacity: .8; }
    .error { color: var(--mat-sys-error, #b3261e); margin: 0; }
    mat-dialog-actions { justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
  `],
})
export class GedUploadDialogComponent {
  readonly data = inject<GedUploadDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedUploadDialogComponent, boolean>>(MatDialogRef);
  private readonly api = inject(ApiService);
  readonly accept = UPLOAD_ACCEPT;
  readonly locked = !!this.data.draft?.requestUUID;
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  accountUUID = this.data.draft?.accountUUID ?? (this.data.options.accounts.length === 1 ? this.data.options.accounts[0].GedAccountGacUUID : '');
  typeUUID = this.data.draft?.typeUUID ?? '';
  title = this.data.draft?.title ?? '';
  private file: File | null = null;
  private ids = newSubmissionIds();

  draft(): UploadDraft {
    return { accountUUID: this.accountUUID, typeUUID: this.typeUUID, title: this.title, requestUUID: this.data.draft?.requestUUID };
  }
  complete(): boolean { return uploadDraftComplete(this.draft(), this.file); }
  pick(event: Event) {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.error.set(this.file ? validateUploadFile(this.file) : null);
    if (this.error()) this.file = null;
    this.ids = newSubmissionIds(); // another file is another submission; a retry of the same file keeps its ids
  }
  async send() {
    const invalid = validateUploadFile(this.file);
    if (invalid || !this.file || !this.complete() || this.sending()) { this.error.set(invalid ?? 'ged.upload.error.fileRequired'); return; }
    this.sending.set(true); this.error.set(null);
    try {
      await this.api.postForm('customer-portal/ged/documents', buildUploadForm(this.draft(), this.file, this.ids));
      this.ref.close(true);
    } catch (error) { this.error.set(uploadErrorKey(error)); }
    finally { this.sending.set(false); }
  }
}
