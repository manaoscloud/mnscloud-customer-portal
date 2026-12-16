import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { TranslocoPipe } from '@jsverse/transloco';
import { GedManageService } from './ged-manage.service';
import { GedSignatureRequestsSectionComponent } from './ged-signature-requests-section.component';
import { GedRetentionSectionComponent } from './ged-retention-section.component';
import { GedAuditSectionComponent } from './ged-audit-section.component';
import {
  GedAccount, GedDossier, GedTrashItem, ZIP_MAX_DOCUMENTS, canDownloadZip, folderFlag, folderIsProtected, formatBytes, gedErrorKey, isOn, storagePercent,
} from './ged-manage';

/** Folders, upload, ZIP and trash of one account in customer mode. The document list stays in the page. */
@Component({
  selector: 'mcp-ged-self-managed',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatProgressBarModule, MatTabsModule, TranslocoPipe, GedSignatureRequestsSectionComponent, GedRetentionSectionComponent, GedAuditSectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="manage" [attr.aria-label]="'ged.manage.title' | transloco">
      <div class="head">
        <div>
          <h2>{{ 'ged.manage.title' | transloco }}</h2>
          <p class="meta">{{ 'ged.manage.storage' | transloco: storage() }}</p>
          @if (account().StorageLimitBytes) { <mat-progress-bar mode="determinate" [value]="percent()" [attr.aria-label]="'ged.manage.storageBar' | transloco" /> }
        </div>
        <div class="toolbar">
          @if (canUpload() && canUploadHere()) { <button matButton="filled" type="button" (click)="send()"><mat-icon>upload_file</mat-icon>{{ 'ged.manage.send.open' | transloco }}</button> }
          <button matButton="outlined" type="button" (click)="zip()" [disabled]="!zipEnabled() || busy()">
            <mat-icon>folder_zip</mat-icon>{{ 'ged.manage.zip' | transloco }} ({{ selection().length }}/{{ max }})</button>
          @if (canDelete()) {
            <button matButton="outlined" type="button" (click)="trash.set(!trash())"><mat-icon>delete</mat-icon>{{ (trash() ? 'ged.manage.documents' : 'ged.manage.trash') | transloco }}</button>
          }
        </div>
      </div>
      @if (!isOn(account().ServiceAvailable)) { <p class="card" role="status">{{ 'ged.manage.error.suspended' | transloco }}</p> }
      @if (error(); as e) { <p class="card error" role="alert">{{ e.key | transloco: e.params }}</p> }

      @if (trash()) {
        <h3>{{ 'ged.manage.trash' | transloco }}</h3>
        @if (trashItems().length === 0) { <p class="card">{{ 'ged.manage.trashEmpty' | transloco }}</p> }
        @for (item of trashItems(); track item.DocumentUUID) {
          <article class="card row"><div><strong>{{ item.Title }}</strong>
            <p class="meta">{{ item.DossierName }} · {{ 'ged.manage.deletedAt' | transloco }} {{ item.DeletedAt | date: 'short' }}</p></div>
            <button matButton="outlined" type="button" (click)="restore(item)" [disabled]="busy() || !canRestore()"><mat-icon>restore_from_trash</mat-icon>{{ 'ged.manage.restore' | transloco }}</button>
          </article>
        }
      } @else {
        <div class="head"><h3>{{ 'ged.manage.folders' | transloco }}</h3>
          @if (canFolders()) { <button matButton type="button" (click)="editFolder()"><mat-icon>create_new_folder</mat-icon>{{ 'ged.manage.newFolder' | transloco }}</button> }</div>
        <ul class="folders">
          <li><button matButton [class.on]="!dossierUUID()" type="button" (click)="dossierChange.emit('')">{{ 'ged.filter.all' | transloco }}</button></li>
          @for (folder of folders(); track folder.DossierUUID) {
            <li class="folder" [class.archived]="folder.Status === 0">
              <button matButton [class.on]="dossierUUID() === folder.DossierUUID" type="button" (click)="dossierChange.emit(folder.DossierUUID)"
                [attr.aria-pressed]="dossierUUID() === folder.DossierUUID">
                <mat-icon>{{ folder.Status === 0 ? 'inventory_2' : 'folder' }}</mat-icon>{{ folder.Name }} ({{ folder.DocumentCount }})</button>
              @if (canFolders() && writable(folder)) {
                <button matIconButton type="button" (click)="editFolder(folder)" [attr.aria-label]="'ged.manage.folder.edit' | transloco"><mat-icon>edit</mat-icon></button>
                @if (!protectedFolder(folder)) {
                  <button matIconButton type="button" (click)="deleteFolder(folder)" [attr.aria-label]="'ged.manage.folder.deleteTitle' | transloco"><mat-icon>delete</mat-icon></button>
                }
              }
            </li>
          }
        </ul>
      }
    </section>
    <mat-tab-group><mat-tab [label]="'ged.signatureRequests.tab' | transloco"><mcp-ged-signature-requests-section [account]="account()" /></mat-tab>
      @if (account().CanManageRetention !== false && account().CanManageRetention !== 0) { <mat-tab [label]="'ged.retention.tab' | transloco"><mcp-ged-retention-section [account]="account()" /></mat-tab> }
      @if (account().CanReadAudit !== false && account().CanReadAudit !== 0) { <mat-tab [label]="'ged.audit.tab' | transloco"><mcp-ged-audit-section [account]="account()" /></mat-tab> }
    </mat-tab-group>
  `,
  styles: [`
    .manage { display: grid; gap: 12px; margin-bottom: 24px; }
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .head > div:first-child { min-width: 220px; flex: 1 1 260px; } h2, h3 { margin: 0; } .meta { margin: 4px 0; opacity: .8; }
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; }
    .folders { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
    .folder { display: flex; align-items: center; } .archived { opacity: .7; } .on { background: var(--mat-sys-secondary-container, #e8def8); }
    .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 16px; }
    .error { color: var(--mat-sys-error, #b3261e); }
  `],
})
export class GedSelfManagedComponent {
  private readonly manage = inject(GedManageService);
  readonly account = input.required<GedAccount>();
  readonly dossierUUID = input('');
  readonly selection = input<string[]>([]);
  readonly trash = model(false);
  readonly dossierChange = output<string>();
  /** Something changed on the server: the page reloads its document list. */
  readonly changed = output<void>();
  readonly folders = signal<GedDossier[]>([]);
  readonly trashItems = signal<GedTrashItem[]>([]);
  readonly busy = signal(false);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  readonly max = ZIP_MAX_DOCUMENTS;
  readonly isOn = isOn;
  readonly protectedFolder = folderIsProtected;
  readonly percent = computed(() => storagePercent(this.account()));
  readonly storage = computed(() => {
    const a = this.account();
    return { used: formatBytes(a.StorageUsedBytes), limit: a.StorageLimitBytes ? formatBytes(a.StorageLimitBytes) : '∞' };
  });
  readonly canFolders = computed(() => isOn(this.account().CanManageDossiers) && isOn(this.account().ServiceAvailable));
  readonly canUpload = computed(() => isOn(this.account().CanManageDocuments) && isOn(this.account().ServiceAvailable));
  /** With a folder selected, sending needs write on it (the server enforces it too). */
  readonly canUploadHere = computed(() => {
    const folder = this.folders().find((f) => f.DossierUUID === this.dossierUUID());
    return !folder || folderFlag(folder.CanWrite);
  });
  readonly writable = (folder: GedDossier): boolean => folderFlag(folder.CanWrite);
  readonly canDelete = computed(() => isOn(this.account().CanDelete));
  readonly canRestore = computed(() => this.canDelete() && isOn(this.account().ServiceAvailable));
  readonly zipEnabled = computed(() => canDownloadZip(this.selection()));

  constructor() {
    effect(() => { const uuid = this.account().AccountUUID; void this.reloadFolders(uuid); });
    effect(() => { if (this.trash()) void this.reloadTrash(); });
  }

  async reloadFolders(uuid = this.account().AccountUUID) {
    try { this.folders.set(await this.manage.dossiers(uuid)); } catch (e) { this.error.set(gedErrorKey(e)); }
  }
  private async reloadTrash() {
    try { this.trashItems.set(await this.manage.trash(this.account().AccountUUID)); } catch (e) { this.error.set(gedErrorKey(e)); }
  }
  private async run(task: () => Promise<unknown>) {
    this.busy.set(true); this.error.set(null);
    try { await task(); } catch (e) { this.error.set(gedErrorKey(e)); } finally { this.busy.set(false); }
  }
  private async refresh() {
    await this.reloadFolders(); if (this.trash()) await this.reloadTrash();
    this.changed.emit();
  }
  async editFolder(folder?: GedDossier) { if (await this.manage.editFolder(this.account().AccountUUID, folder)) await this.refresh(); }
  async deleteFolder(folder: GedDossier) {
    if (await this.manage.deleteFolder(folder)) { if (this.dossierUUID() === folder.DossierUUID) this.dossierChange.emit(''); await this.refresh(); }
  }
  async send() {
    const folder = this.folders().find((f) => f.DossierUUID === this.dossierUUID() && f.Status === 1)?.DossierUUID;
    if (await this.manage.send(this.account(), folder)) await this.refresh();
  }
  zip() { return this.run(() => this.manage.downloadZip(this.selection())); }
  restore(item: GedTrashItem) { return this.run(async () => { await this.manage.restore(item); await this.refresh(); }); }
}
