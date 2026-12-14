import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';
import { GedConfirmDialogComponent } from './ged-confirm-dialog.component';
import { GedDocumentEditDialogComponent } from './ged-document-edit-dialog.component';
import { GedFolderDialogComponent } from './ged-folder-dialog.component';
import { GedMoveDialogComponent } from './ged-move-dialog.component';
import { GedSendDialogComponent } from './ged-send-dialog.component';
import {
  DocumentType, GedAccount, GedDossier, GedTrashItem, ManagedDocument, activeFolders, canDownloadZip, zipFileName,
} from './ged-manage';
import { unwrap } from './ged-upload';

type ListBody<T> = T[] | { items?: T[] };
const itemsOf = <T>(body: ListBody<T>): T[] => (Array.isArray(body) ? body : (body?.items ?? []));

/** Reads and dialog-driven actions of the self-managed GED account (customer mode). */
@Injectable({ providedIn: 'root' })
export class GedManageService {
  private readonly api = inject(ApiService);
  private readonly dialog = inject(MatDialog);
  private types: DocumentType[] | null = null;

  async accounts(): Promise<GedAccount[]> {
    return itemsOf(unwrap<ListBody<GedAccount>>(await this.api.get('customer-portal/ged/accounts')));
  }
  async dossiers(accountUUID: string): Promise<GedDossier[]> {
    return itemsOf(unwrap<ListBody<GedDossier>>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/dossiers`)));
  }
  async trash(accountUUID: string): Promise<GedTrashItem[]> {
    return itemsOf(unwrap<ListBody<GedTrashItem>>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/trash?limit=100&offset=0`)));
  }
  async documentTypes(): Promise<DocumentType[]> {
    if (!this.types) this.types = unwrap<{ types?: DocumentType[] }>(await this.api.get('customer-portal/ged/upload-options')).types ?? [];
    return this.types;
  }

  private async closed(open: () => { afterClosed(): { subscribe(cb: (v: boolean | undefined) => void): unknown } }): Promise<boolean> {
    return new Promise((resolve) => { open().afterClosed().subscribe((value) => resolve(value === true)); });
  }

  editFolder(accountUUID: string, folder?: GedDossier): Promise<boolean> {
    return this.closed(() => this.dialog.open(GedFolderDialogComponent, { data: { accountUUID, folder }, autoFocus: 'dialog' }));
  }
  deleteFolder(folder: GedDossier): Promise<boolean> {
    return this.confirm('ged.manage.folder.deleteTitle', 'ged.manage.folder.deleteMessage', { name: folder.Name },
      () => this.api.delete(`customer-portal/ged/dossiers/${encodeURIComponent(folder.DossierUUID)}?revision=${folder.Revision}`));
  }
  deleteDocument(document: ManagedDocument): Promise<boolean> {
    return this.confirm('ged.manage.document.deleteTitle', 'ged.manage.document.deleteMessage', { name: document.RdcTitle },
      () => this.api.delete(`customer-portal/ged/documents/${encodeURIComponent(document.RdcUUID)}?revision=${document.RdcRevision ?? 0}`));
  }
  restore(item: GedTrashItem): Promise<unknown> {
    return this.api.post(`customer-portal/ged/documents/${encodeURIComponent(item.DocumentUUID)}/restore`);
  }
  async editDocument(document: ManagedDocument): Promise<boolean> {
    const types = await this.documentTypes();
    return this.closed(() => this.dialog.open(GedDocumentEditDialogComponent, { data: { document, types }, autoFocus: 'dialog' }));
  }
  async moveDocument(document: ManagedDocument, accountUUID: string): Promise<boolean> {
    const folders = activeFolders(await this.dossiers(accountUUID));
    return this.closed(() => this.dialog.open(GedMoveDialogComponent, { data: { document, folders }, autoFocus: 'dialog' }));
  }
  /** New documents in a folder (several files) or, with `document`, a new version of it. */
  async send(account: GedAccount, folderUUID?: string, document?: ManagedDocument): Promise<boolean> {
    const [folders, types] = await Promise.all([this.dossiers(account.AccountUUID), this.documentTypes()]);
    return this.closed(() => this.dialog.open(GedSendDialogComponent, {
      data: { account, folders: activeFolders(folders), types, folderUUID, document }, width: '640px', maxWidth: '95vw', disableClose: true, autoFocus: 'dialog',
    }));
  }
  async downloadZip(uuids: string[]): Promise<void> {
    if (!canDownloadZip(uuids)) return;
    const blob = await this.api.postBlob('customer-portal/ged/documents/zip', { documentUUIDs: uuids });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url; link.download = zipFileName(); link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  private confirm(titleKey: string, messageKey: string, params: Record<string, string>, action: () => Promise<unknown>): Promise<boolean> {
    return this.closed(() => this.dialog.open(GedConfirmDialogComponent, {
      data: { titleKey, messageKey, params, confirmKey: 'ged.manage.delete', action }, autoFocus: 'dialog',
    }));
  }
}
