import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { DocumentType, ManagedDocument, dateInput, gedErrorKey } from './ged-manage';
import { GedManageService } from './ged-manage.service';

export type GedDocumentEditData = { document: ManagedDocument; types: DocumentType[] };

@Component({
  selector: 'mcp-ged-document-edit-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'ged.manage.document.edit' | transloco }}</h2>
    <mat-dialog-content>
      <form class="form" id="ged-document-form" (ngSubmit)="save()">
        <mat-form-field><mat-label>{{ 'ged.upload.documentTitle' | transloco }}</mat-label>
          <input matInput name="title" [(ngModel)]="title" maxlength="200" required [disabled]="busy()" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.filter.type' | transloco }}</mat-label>
          <mat-select name="type" [(ngModel)]="typeUUID" required [disabled]="busy()">
            @for (item of data.types; track item.RegDocumentTypeRdtUUID) { <mat-option [value]="item.RegDocumentTypeRdtUUID">{{ item.RdtName }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.issued' | transloco }}</mat-label>
          <input matInput type="date" name="issue" [(ngModel)]="issueDate" [disabled]="busy()" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.expires' | transloco }}</mat-label>
          <input matInput type="date" name="expiry" [(ngModel)]="expiryDate" [disabled]="busy()" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.manage.document.notes' | transloco }}</mat-label>
          <textarea matInput name="notes" [(ngModel)]="notes" rows="3" maxlength="1000" [disabled]="busy()"></textarea></mat-form-field>
        <div class="assist-row">
          <button matButton="tonal" type="button" (click)="assist()" [disabled]="busy() || !data.document.RdvUUID">
            {{ 'ged.assist.suggest' | transloco }}
          </button>
          @if (suggested()) { <span class="suggested" role="status">{{ 'ged.assist.generated' | transloco }}</span> }
        </div>
        @if (warning(); as message) { <p class="warning" role="status">{{ message }}</p> }
        @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button>
      <button matButton="filled" type="submit" form="ged-document-form" [disabled]="busy() || !title.trim() || !typeUUID">{{ 'ged.manage.save' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.form { display: grid; gap: 8px; min-width: min(420px, 80vw); } .assist-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; } .suggested { color: var(--mat-sys-primary, #6750a4); } .warning { margin: 0; } .error { color: var(--mat-sys-error, #b3261e); margin: 0; } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class GedDocumentEditDialogComponent {
  readonly data = inject<GedDocumentEditData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedDocumentEditDialogComponent, boolean>>(MatDialogRef);
  private readonly api = inject(ApiService);
  private readonly manage = inject(GedManageService);
  readonly busy = signal(false);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  readonly suggested = signal(false);
  readonly warning = signal<string | null>(null);
  title = this.data.document.RdcTitle;
  typeUUID = this.data.document.RegDocumentTypeRdtUUID ?? '';
  issueDate = dateInput(this.data.document.RdcIssueDate);
  expiryDate = dateInput(this.data.document.RdcExpiryDate);
  notes = this.data.document.RdcNotes ?? '';

  async assist() {
    const versionUUID = this.data.document.RdvUUID;
    if (!versionUUID || this.busy()) return;
    this.busy.set(true); this.error.set(null); this.warning.set(null);
    try {
      const suggestion = await this.manage.assist(this.data.document.RdcUUID, versionUUID);
      if (suggestion.title?.trim()) this.title = suggestion.title;
      if (suggestion.documentTypeUUID && this.data.types.some((type) => type.RegDocumentTypeRdtUUID === suggestion.documentTypeUUID)) {
        this.typeUUID = suggestion.documentTypeUUID;
      }
      if (suggestion.issueDate) this.issueDate = dateInput(suggestion.issueDate);
      if (suggestion.expiryDate) this.expiryDate = dateInput(suggestion.expiryDate);
      if (suggestion.summary?.trim()) this.notes = suggestion.summary;
      this.suggested.set(true);
      this.warning.set(suggestion.warning ?? null);
    } catch (error) { this.error.set(gedErrorKey(error, { assist: true })); }
    finally { this.busy.set(false); }
  }

  async save() {
    if (!this.title.trim() || !this.typeUUID || this.busy()) return;
    this.busy.set(true); this.error.set(null);
    try {
      await this.api.put(`customer-portal/ged/documents/${encodeURIComponent(this.data.document.RdcUUID)}`, {
        typeUUID: this.typeUUID, title: this.title.trim(), notes: this.notes.trim() || undefined,
        issueDate: this.issueDate || undefined, expiryDate: this.expiryDate || undefined, revision: this.data.document.RdcRevision,
      });
      this.ref.close(true);
    } catch (error) { this.error.set(gedErrorKey(error)); }
    finally { this.busy.set(false); }
  }
}
