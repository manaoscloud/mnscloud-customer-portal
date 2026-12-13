import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { GedDossier, folderIsProtected, gedErrorKey } from './ged-manage';

export type GedFolderDialogData = { accountUUID: string; folder?: GedDossier };

@Component({
  selector: 'mcp-ged-folder-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSlideToggleModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ (data.folder ? 'ged.manage.folder.edit' : 'ged.manage.folder.create') | transloco }}</h2>
    <mat-dialog-content>
      <form class="form" id="ged-folder-form" (ngSubmit)="save()">
        <mat-form-field><mat-label>{{ 'ged.manage.folder.name' | transloco }}</mat-label>
          <input matInput name="name" [(ngModel)]="name" maxlength="120" required [disabled]="busy()" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.manage.folder.description' | transloco }}</mat-label>
          <textarea matInput name="description" [(ngModel)]="description" rows="3" maxlength="500" [disabled]="busy()"></textarea></mat-form-field>
        <mat-form-field><mat-label>{{ 'ged.manage.folder.location' | transloco }}</mat-label>
          <input matInput name="location" [(ngModel)]="location" maxlength="200" [disabled]="busy()" /></mat-form-field>
        @if (data.folder && !protectedFolder) {
          <mat-slide-toggle name="archived" [(ngModel)]="archived" [disabled]="busy()">{{ 'ged.manage.folder.archived' | transloco }}</mat-slide-toggle>
        }
        @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button>
      <button matButton="filled" type="submit" form="ged-folder-form" [disabled]="busy() || !name.trim()">{{ 'ged.manage.save' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.form { display: grid; gap: 8px; min-width: min(420px, 80vw); } .error { color: var(--mat-sys-error, #b3261e); margin: 0; } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class GedFolderDialogComponent {
  readonly data = inject<GedFolderDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedFolderDialogComponent, boolean>>(MatDialogRef);
  private readonly api = inject(ApiService);
  readonly busy = signal(false);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  readonly protectedFolder = !!this.data.folder && folderIsProtected(this.data.folder);
  name = this.data.folder?.Name ?? '';
  description = this.data.folder?.Description ?? '';
  location = this.data.folder?.Location ?? '';
  archived = !!this.data.folder && Number(this.data.folder.Status) === 0;

  async save() {
    if (!this.name.trim() || this.busy()) return;
    this.busy.set(true); this.error.set(null);
    const body = { name: this.name.trim(), description: this.description.trim() || undefined, location: this.location.trim() || undefined };
    try {
      if (this.data.folder) {
        await this.api.put(`customer-portal/ged/dossiers/${encodeURIComponent(this.data.folder.DossierUUID)}`,
          { ...body, status: this.archived ? 0 : 1, revision: this.data.folder.Revision });
      } else {
        await this.api.post(`customer-portal/ged/accounts/${encodeURIComponent(this.data.accountUUID)}/dossiers`, { uuid: crypto.randomUUID(), ...body });
      }
      this.ref.close(true);
    } catch (error) { this.error.set(gedErrorKey(error)); }
    finally { this.busy.set(false); }
  }
}
