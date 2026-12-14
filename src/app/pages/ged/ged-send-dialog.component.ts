import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { uploadVersion } from './ged-chunked-upload';
import {
  DocumentType, GedAccount, GedCreatedDocument, GedDossier, ManagedDocument, formatBytes, gedErrorKey, titleFromFileName, validateManageFile,
} from './ged-manage';
import { unwrap } from './ged-upload';

/** `document` set = a new version of that document (one file); otherwise new documents in a folder. */
export type GedSendData = { account: GedAccount; folders: GedDossier[]; types: DocumentType[]; folderUUID?: string; document?: ManagedDocument };
type Status = 'pending' | 'uploading' | 'done' | 'error';
type Item = {
  id: number; file: File; title: string; status: Status; progress: number;
  error?: { key: string; params?: Record<string, string> }; created?: GedCreatedDocument;
};

@Component({
  selector: 'mcp-ged-send-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ (version ? 'ged.manage.send.versionTitle' : 'ged.manage.send.title') | transloco }}</h2>
    <mat-dialog-content>
      <div class="form">
        @if (version) { <p>{{ data.document?.RdcTitle }}</p> }
        @else {
          <mat-form-field><mat-label>{{ 'ged.manage.send.folder' | transloco }}</mat-label>
            <mat-select name="folder" [(ngModel)]="folderUUID" [disabled]="busy()" required>
              @for (f of data.folders; track f.DossierUUID) { <mat-option [value]="f.DossierUUID">{{ f.Name }}</mat-option> }
            </mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'ged.filter.type' | transloco }}</mat-label>
            <mat-select name="type" [(ngModel)]="typeUUID" [disabled]="busy()" required>
              @for (t of data.types; track t.RegDocumentTypeRdtUUID) { <mat-option [value]="t.RegDocumentTypeRdtUUID">{{ t.RdtName }}</mat-option> }
            </mat-select></mat-form-field>
          @if (selectedTypeRequiresReview()) { <p class="review-hint" role="status">{{ 'ged.review.requiresApproval' | transloco }}</p> }
        }
        <div class="file">
          <label for="ged-send-files">{{ (version ? 'ged.upload.file' : 'ged.manage.send.files') | transloco }}</label>
          <input id="ged-send-files" type="file" [multiple]="!version" (change)="pick($event)" [disabled]="busy()" />
          <small>{{ 'ged.manage.send.help' | transloco }}</small>
        </div>
        @if (rejected().length) { <p class="error" role="alert">{{ 'ged.manage.error.tooLargeFiles' | transloco: { names: rejected().join(', ') } }}</p> }
        @for (item of items(); track item.id) {
          <div class="item" [class.failed]="item.status === 'error'">
            @if (version) { <strong>{{ item.file.name }}</strong> }
            @else {
              <mat-form-field class="title"><mat-label>{{ 'ged.upload.documentTitle' | transloco }}</mat-label>
                <input matInput [name]="'title' + item.id" [ngModel]="item.title" (ngModelChange)="setTitle(item.id, $event)" maxlength="200" [disabled]="busy() || item.status === 'done'" /></mat-form-field>
            }
            <small>{{ item.file.name }} · {{ size(item.file.size) }}</small>
            @if (item.status === 'uploading' || item.status === 'done') {
              <mat-progress-bar mode="determinate" [value]="item.progress" [attr.aria-label]="item.file.name" />
            }
            <small role="status">{{ ('ged.manage.send.status.' + item.status) | transloco }}</small>
            @if (item.error; as e) { <small class="error" role="alert">{{ e.key | transloco: e.params }}</small> }
          </div>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions>
      @if (busy()) { <button matButton type="button" (click)="cancel()">{{ 'ged.manage.send.cancelUpload' | transloco }}</button> }
      @else { <button matButton type="button" (click)="close()">{{ 'ged.viewer.close' | transloco }}</button> }
      <button matButton="filled" type="button" (click)="send()" [disabled]="!canSend()">{{ 'ged.upload.send' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .form { display: grid; gap: 8px; min-width: min(520px, 80vw); }
    .file, .item { display: grid; gap: 4px; } .item { padding: 8px 0; border-top: 1px solid var(--mat-sys-outline-variant, #ccc); }
    .error { color: var(--mat-sys-error, #b3261e); margin: 0; } small { opacity: .85; } small.error { opacity: 1; }
    mat-dialog-actions { justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
  `],
})
export class GedSendDialogComponent {
  readonly data = inject<GedSendData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<GedSendDialogComponent, boolean>>(MatDialogRef);
  private readonly api = inject(ApiService);
  readonly version = !!this.data.document;
  readonly items = signal<Item[]>([]);
  readonly rejected = signal<string[]>([]);
  readonly busy = signal(false);
  folderUUID = this.data.folderUUID ?? this.data.folders[0]?.DossierUUID ?? '';
  typeUUID = this.data.document?.RegDocumentTypeRdtUUID ?? '';
  private nextId = 1;
  private changed = false;
  private abort: AbortController | null = null;
  readonly canSend = computed(() => !this.busy() && this.items().some((i) => i.status === 'pending' || i.status === 'error')
    && (this.version || (!!this.folderUUID && !!this.typeUUID)));

  size = formatBytes;
  selectedTypeRequiresReview() { return !!this.data.types.find((type) => type.RegDocumentTypeRdtUUID === this.typeUUID && (type.RdtRequireReview === true || Number(type.RdtRequireReview) === 1)); }

  pick(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    const accepted: Item[] = []; const refused: string[] = [];
    for (const file of files) {
      if (validateManageFile(file)) refused.push(file.name);
      else accepted.push({ id: this.nextId++, file, title: titleFromFileName(file.name), status: 'pending', progress: 0 });
    }
    this.rejected.set(refused);
    this.items.set(accepted);
    input.value = '';
  }
  setTitle(id: number, title: string) { this.patch(id, { title }); }
  private patch(id: number, change: Partial<Item>) { this.items.update((list) => list.map((i) => (i.id === id ? { ...i, ...change } : i))); }

  async send() {
    if (!this.canSend()) return;
    this.busy.set(true); this.abort = new AbortController();
    const signal = this.abort.signal;
    for (const item of this.items()) {
      if (item.status === 'done') continue;
      if (signal.aborted) break;
      if (!this.version && !item.title.trim()) { this.patch(item.id, { status: 'error', error: { key: 'ged.manage.error.titleRequired' } }); continue; }
      this.patch(item.id, { status: 'uploading', progress: 0, error: undefined });
      try {
        const created = item.created ?? await this.create(item);
        this.patch(item.id, { created });
        await uploadVersion(this.api, { documentUUID: created.DocumentUUID, revision: created.Revision, file: item.file }, {
          signal, onProgress: (sent, total) => this.patch(item.id, { progress: total ? Math.round((sent / total) * 100) : 100 }),
        });
        this.patch(item.id, { status: 'done', progress: 100 }); this.changed = true;
      } catch (error) {
        this.patch(item.id, { status: 'error', error: gedErrorKey(error, { limitBytes: this.data.account.StorageLimitBytes, usedBytes: this.data.account.StorageUsedBytes }) });
        if (item.created) this.changed = true; // the document exists even when its file did not arrive
      }
    }
    this.busy.set(false); this.abort = null;
    if (!this.items().some((i) => i.status !== 'done')) this.close();
  }
  private async create(item: Item): Promise<GedCreatedDocument> {
    if (this.data.document) return { DocumentUUID: this.data.document.RdcUUID, Revision: this.data.document.RdcRevision ?? 0, Title: this.data.document.RdcTitle };
    const response = await this.api.post(`customer-portal/ged/dossiers/${encodeURIComponent(this.folderUUID)}/documents`,
      { uuid: crypto.randomUUID(), typeUUID: this.typeUUID, title: item.title.trim() });
    return unwrap<GedCreatedDocument>(response);
  }
  cancel() { this.abort?.abort(); }
  close() { this.ref.close(this.changed); }
}
