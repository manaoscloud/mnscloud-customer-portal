import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { GedDossier, ManagedDocument, gedErrorKey } from './ged-manage';

export type GedMoveData = { document: ManagedDocument; folders: GedDossier[] };

@Component({
  selector: 'mcp-ged-move-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'ged.manage.move.title' | transloco }}</h2>
    <mat-dialog-content>
      <p>{{ data.document.RdcTitle }}</p>
      <mat-form-field class="field"><mat-label>{{ 'ged.manage.move.target' | transloco }}</mat-label>
        <mat-select name="target" [(ngModel)]="target" [disabled]="busy()">
          @for (item of targets; track item.DossierUUID) { <mat-option [value]="item.DossierUUID">{{ item.Name }}</mat-option> }
        </mat-select></mat-form-field>
      @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'ged.manage.cancel' | transloco }}</button>
      <button matButton="filled" type="button" (click)="move()" [disabled]="busy() || !target">{{ 'ged.manage.move.confirm' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.field { width: min(420px, 80vw); } .error { color: var(--mat-sys-error, #b3261e); } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class GedMoveDialogComponent {
  readonly data = inject<GedMoveData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedMoveDialogComponent, boolean>>(MatDialogRef);
  private readonly api = inject(ApiService);
  readonly busy = signal(false);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  readonly targets = this.data.folders.filter((f) => f.DossierUUID !== this.data.document.GedDossierGdsUUID);
  target = '';

  async move() {
    if (!this.target || this.busy()) return;
    this.busy.set(true); this.error.set(null);
    try {
      await this.api.post(`customer-portal/ged/documents/${encodeURIComponent(this.data.document.RdcUUID)}/move`,
        { dossierUUID: this.target, revision: this.data.document.RdcRevision });
      this.ref.close(true);
    } catch (error) { this.error.set(gedErrorKey(error)); }
    finally { this.busy.set(false); }
  }
}
