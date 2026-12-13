import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiError, ApiService } from '../../services/api.service';
import { GedChunkedUploadService, GED_MAX_FILE_BYTES, gedUploadErrorKey } from './ged-chunked-upload';

type Account = { GedAccountGacUUID: string; GacName: string; OperationMode: string; CanManageDossiers?: number; CanManageDocuments?: number; CanDelete?: number; ServiceAvailable?: number; StorageLimitBytes?: number; StorageUsedBytes?: number };
type Dossier = { GedDossierGdsUUID: string; GdsName: string; GdsDescription?: string; GdsLocation?: string; GdsStatus?: string; GdsRevision?: number; IsInbox?: number; DocumentCount?: number };
type Document = { RdcUUID: string; RdcTitle: string; RdcRevision?: number; GedDossierGdsUUID?: string; GdsName?: string; CanManage?: number; CanDelete?: number; RdtName?: string };

function data<T>(response: unknown): T { return ((response as { data?: T })?.data ?? response) as T; }
function list<T>(response: unknown): T[] { const value = data<{ items?: T[] } | T[]>(response); return Array.isArray(value) ? value : value.items ?? []; }

@Component({
  selector: 'mcp-ged-self-managed',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (accounts().length > 0) {
      <section class="manage card">
        <div class="heading"><div><h2>{{ 'ged.manage.title' | transloco }}</h2><p>{{ 'ged.manage.description' | transloco }}</p></div>
          @if (accounts().length > 1) { <mat-form-field><mat-label>{{ 'ged.manage.account' | transloco }}</mat-label><mat-select [value]="accountUUID()" (valueChange)="selectAccount($event)">@for (a of accounts(); track a.GedAccountGacUUID) { <mat-option [value]="a.GedAccountGacUUID">{{ a.GacName }}</mat-option> }</mat-select></mat-form-field> }
        </div>
        @if (account(); as current) { @if (current.OperationMode === 'customer') {
          <div class="toolbar"><button matButton="filled" type="button" (click)="createFolder()" [disabled]="busy() || !canManageFolders(current)"><mat-icon>create_new_folder</mat-icon>{{ 'ged.manage.newFolder' | transloco }}</button>
            <button matButton="outlined" type="button" (click)="fileInput.click()" [disabled]="busy() || !current.CanManageDocuments"><mat-icon>upload_file</mat-icon>{{ 'ged.manage.send' | transloco }}</button>
            <button matButton="outlined" type="button" (click)="downloadZip()" [disabled]="selected().size === 0 || busy()"><mat-icon>folder_zip</mat-icon>{{ 'ged.manage.zip' | transloco }}</button>
            @if (busy()) { <button matButton type="button" (click)="cancelUpload()">{{ 'ged.manage.cancel' | transloco }}</button> }
            @if (types().length > 0) { <mat-form-field><mat-label>{{ 'ged.manage.type' | transloco }}</mat-label><mat-select [(ngModel)]="typeUUID">@for (type of types(); track type.RegDocumentTypeRdtUUID) { <mat-option [value]="type.RegDocumentTypeRdtUUID">{{ type.RdtName }}</mat-option> }</mat-select></mat-form-field> }
            <button matButton type="button" (click)="showTrash.set(!showTrash())">{{ (showTrash() ? 'ged.manage.documents' : 'ged.manage.trash') | transloco }}</button></div>
          <input #fileInput hidden type="file" multiple [accept]="'.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.tif,.tiff'" (change)="upload($event)" />
          @if (uploadError()) { <p class="error" role="alert">{{ uploadError() | transloco }}</p> }
          @if (busy()) { <mat-progress-bar mode="determinate" [value]="progress() * 100" /> }
          <div class="columns"><div><h3>{{ 'ged.manage.folders' | transloco }}</h3>@for (folder of folders(); track folder.GedDossierGdsUUID) { <div class="folder" [class.selected]="folder.GedDossierGdsUUID === folderUUID()"><button matButton type="button" (click)="folderUUID.set(folder.GedDossierGdsUUID); loadDocuments()">{{ folder.GdsName }}</button><small>{{ folder.DocumentCount ?? 0 }}</small>@if (!folder.IsInbox) { <button mat-icon-button type="button" (click)="editFolder(folder)"><mat-icon>edit</mat-icon></button><button mat-icon-button type="button" (click)="deleteFolder(folder)"><mat-icon>delete</mat-icon></button> }</div> }</div>
            <div><h3>{{ (showTrash() ? 'ged.manage.trash' : 'ged.manage.documents') | transloco }}</h3>@if (!showTrash()) { @for (doc of documents(); track doc.RdcUUID) { <div class="document"><input type="checkbox" [checked]="selected().has(doc.RdcUUID)" (change)="toggle(doc.RdcUUID)" /><span>{{ doc.RdcTitle }} <small>{{ doc.GdsName }}</small></span>@if (doc.CanManage) { <button mat-icon-button type="button" (click)="newVersion(doc)"><mat-icon>upload</mat-icon></button><button mat-icon-button type="button" (click)="editDocument(doc)"><mat-icon>edit</mat-icon></button><button mat-icon-button type="button" (click)="moveDocument(doc)"><mat-icon>drive_file_move</mat-icon></button> }@if (doc.CanDelete) { <button mat-icon-button type="button" (click)="deleteDocument(doc)"><mat-icon>delete</mat-icon></button> }</div> } } @else { @for (doc of documents(); track doc.RdcUUID) { <div class="document"><span>{{ doc.RdcTitle }}</span><button matButton type="button" (click)="restore(doc)">{{ 'ged.manage.restore' | transloco }}</button></div> } }</div></div>
        } @else { <p>{{ 'ged.manage.reseller' | transloco }}</p> } }
      </section>
    }
  `,
  styles: [`.manage { display:grid; gap:16px; margin-bottom:24px; padding:20px; } .heading,.toolbar,.columns,.folder,.document { display:flex; gap:10px; align-items:center; flex-wrap:wrap; } .heading { justify-content:space-between; } .heading h2,.heading p,h3 { margin:0; } .columns { align-items:start; } .columns > div { flex:1 1 280px; min-width:0; } .folder,.document { padding:6px 0; border-bottom:1px solid color-mix(in srgb, currentColor 14%, transparent); } .folder button:first-child,.document span { flex:1; text-align:left; } .selected { background: color-mix(in srgb, var(--mat-sys-primary) 10%, transparent); } small { opacity:.7; } .error { color:var(--mat-sys-error,#b3261e); }`],
})
export class GedSelfManagedComponent {
  private readonly api = inject(ApiService);
  private readonly uploader = new GedChunkedUploadService(this.api);
  readonly accounts = signal<Account[]>([]); readonly accountUUID = signal(''); readonly folders = signal<Dossier[]>([]); readonly documents = signal<Document[]>([]);
  readonly folderUUID = signal(''); readonly selected = signal(new Set<string>()); readonly busy = signal(false); readonly progress = signal(0); readonly uploadError = signal<string | null>(null); readonly showTrash = signal(false); readonly types = signal<{ RegDocumentTypeRdtUUID: string; RdtName: string }[]>([]); typeUUID = ''; private controller: AbortController | null = null; private versionTarget: Document | null = null;
  constructor() { void this.init(); }
  account() { return this.accounts().find((a) => a.GedAccountGacUUID === this.accountUUID()); }
  canManageFolders(a: Account) { return Number(a.CanManageDossiers) === 1; }
  async init() { try { this.accounts.set(list<Account>(await this.api.get('customer-portal/ged/accounts'))); const options = data<{ types?: { RegDocumentTypeRdtUUID: string; RdtName: string }[] }>(await this.api.get('customer-portal/ged/upload-options')); this.types.set(options.types ?? []); this.typeUUID = this.types()[0]?.RegDocumentTypeRdtUUID ?? ''; const first = this.accounts()[0]; if (first) { this.accountUUID.set(first.GedAccountGacUUID); await this.loadFolders(); } } catch { this.accounts.set([]); } }
  async selectAccount(uuid: string) { this.accountUUID.set(uuid); this.folderUUID.set(''); this.selected.set(new Set()); await this.loadFolders(); }
  async loadFolders() { try { this.folders.set(list<Dossier>(await this.api.get(`customer-portal/ged/accounts/${this.accountUUID()}/dossiers`))); this.folderUUID.set(this.folders()[0]?.GedDossierGdsUUID ?? ''); await this.loadDocuments(); } catch { this.folders.set([]); } }
  async loadDocuments() { if (!this.accountUUID()) return; try { const suffix = this.showTrash() ? `/trash?limit=100&offset=0` : `?accountUUID=${this.accountUUID()}&limit=100&offset=0`; this.documents.set(list<Document>(await this.api.get(`customer-portal/ged/${this.showTrash() ? 'accounts/' + this.accountUUID() : 'documents'}${suffix}`))); } catch { this.documents.set([]); } }
  async createFolder() { const name = window.prompt('Folder name'); if (!name?.trim()) return; await this.mutate(() => this.api.post(`customer-portal/ged/accounts/${this.accountUUID()}/dossiers`, { name: name.trim() })); await this.loadFolders(); }
  async editFolder(folder: Dossier) { const name = window.prompt('Folder name', folder.GdsName); if (!name?.trim()) return; await this.mutate(() => this.api.put(`customer-portal/ged/dossiers/${folder.GedDossierGdsUUID}`, { name: name.trim(), description: folder.GdsDescription ?? '', location: folder.GdsLocation ?? '', status: 1, revision: folder.GdsRevision ?? 0 })); await this.loadFolders(); }
  async deleteFolder(folder: Dossier) { if (!window.confirm('Delete this folder?')) return; await this.mutate(() => this.api.delete(`customer-portal/ged/dossiers/${folder.GedDossierGdsUUID}?revision=${folder.GdsRevision ?? 0}`)); await this.loadFolders(); }
  toggle(uuid: string) { const next = new Set(this.selected()); next.has(uuid) ? next.delete(uuid) : next.add(uuid); this.selected.set(next); }
  async upload(event: Event) { const files = [...((event.target as HTMLInputElement).files ?? [])]; if (!files.length || !this.folderUUID() || !this.typeUUID) return; this.busy.set(true); this.controller = new AbortController(); this.uploadError.set(null); try { for (const file of files) { if (file.size > GED_MAX_FILE_BYTES) throw new ApiError('size', 413); const created = this.versionTarget ?? data<Document>(await this.api.post(`customer-portal/ged/dossiers/${this.folderUUID()}/documents`, { title: file.name.replace(/\.[^.]+$/, ''), typeUUID: this.typeUUID, uuid: crypto.randomUUID() })); await this.uploader.upload({ documentUUID: created.RdcUUID, versionUUID: crypto.randomUUID(), file, revision: created.RdcRevision ?? 0, onProgress: (p) => this.progress.set(p) }, this.controller.signal); this.versionTarget = null; } await this.loadDocuments(); } catch (error) { if ((error as Error)?.name !== 'AbortError') this.uploadError.set(gedUploadErrorKey(error)); } finally { this.busy.set(false); this.controller = null; this.progress.set(0); (event.target as HTMLInputElement).value = ''; } }
  newVersion(doc: Document) { this.versionTarget = doc; this.uploadError.set(null); document.querySelector<HTMLInputElement>('input[type=file][multiple]')?.click(); }
  cancelUpload() { this.controller?.abort(); }
  async deleteDocument(doc: Document) { if (!window.confirm('Delete this document?')) return; await this.mutate(() => this.api.delete(`customer-portal/ged/documents/${doc.RdcUUID}?revision=${doc.RdcRevision ?? 0}`)); await this.loadDocuments(); }
  async restore(doc: Document) { await this.mutate(() => this.api.post(`customer-portal/ged/documents/${doc.RdcUUID}/restore`)); await this.loadDocuments(); }
  async editDocument(doc: Document) { const title = window.prompt('Document title', doc.RdcTitle); if (!title?.trim()) return; await this.mutate(() => this.api.put(`customer-portal/ged/documents/${doc.RdcUUID}`, { typeUUID: '', title: title.trim(), notes: '', revision: doc.RdcRevision ?? 0 })); await this.loadDocuments(); }
  async moveDocument(doc: Document) { const target = window.prompt('Folder UUID', this.folderUUID()); if (!target) return; await this.mutate(() => this.api.post(`customer-portal/ged/documents/${doc.RdcUUID}/move`, { dossierUUID: target, revision: doc.RdcRevision ?? 0 })); await this.loadDocuments(); }
  async downloadZip() { try { const blob = await this.api.postBlob('customer-portal/ged/documents/zip', { documentUUIDs: [...this.selected()] }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `ged-documentos-${new Date().toISOString().slice(0,10).replaceAll('-','')}.zip`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } catch (error) { this.uploadError.set(gedUploadErrorKey(error)); } }
  private async mutate(action: () => Promise<unknown>) { try { await action(); } catch (error) { this.uploadError.set(gedUploadErrorKey(error)); } }
}
