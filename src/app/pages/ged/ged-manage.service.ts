import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';
import { GedConfirmDialogComponent } from './ged-confirm-dialog.component';
import { GedDocumentEditDialogComponent } from './ged-document-edit-dialog.component';
import { GedFolderDialogComponent } from './ged-folder-dialog.component';
import { GedMoveDialogComponent } from './ged-move-dialog.component';
import { GedSendDialogComponent } from './ged-send-dialog.component';
import {
  DocumentType, GedAccount, GedDossier, GedPortalGrant, GedPortalUser, GedReviewItem, GedTrashItem, ManagedDocument,
  canDownloadZip, downloadName, writableFolders, zipFileName,
} from './ged-manage';
import { GrantBody, ReviewBody } from './ged-access';
import { unwrap } from './ged-upload';
import { GedAuditPage, GedAuditVerify, GedRetentionPage, RetentionFilter } from './ged-retention';

type ListBody<T> = T[] | { items?: T[] };
const itemsOf = <T>(body: ListBody<T>): T[] => (Array.isArray(body) ? body : (body?.items ?? []));

export type GedAssistSuggestion = {
  title: string;
  documentTypeUUID: string | null;
  documentTypeName: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  summary: string | null;
  warning: string | null;
};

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
  async assist(documentUUID: string, versionUUID: string): Promise<GedAssistSuggestion> {
    return unwrap<GedAssistSuggestion>(await this.api.post(
      `customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/versions/${encodeURIComponent(versionUUID)}/assist`,
    ));
  }
  async portalUsers(accountUUID: string): Promise<GedPortalUser[]> {
    return itemsOf(unwrap<ListBody<GedPortalUser>>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/users?limit=200&offset=0`)));
  }
  async grants(accountUUID: string): Promise<GedPortalGrant[]> {
    return itemsOf(unwrap<ListBody<GedPortalGrant>>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/grants?limit=500&offset=0`)));
  }
  async retention(accountUUID: string, filter: RetentionFilter, limit = 20, offset = 0): Promise<GedRetentionPage> {
    const query = new URLSearchParams({ filter, limit: String(limit), offset: String(offset) });
    return unwrap<GedRetentionPage>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/retention?${query}`));
  }
  setCustomerHold(documentUUID: string, hold: boolean, reason: string | undefined, revision: number): Promise<unknown> {
    return this.api.put(`customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/customer-hold`, { hold, ...(reason ? { reason } : {}), revision });
  }
  requestDisposal(documentUUID: string, reason: string, revision: number): Promise<unknown> {
    return this.api.post(`customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/disposal`, { reason, revision });
  }
  decideDisposal(documentUUID: string, approve: boolean, notes: string | undefined, revision: number): Promise<unknown> {
    return this.api.post(`customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/disposal/decision`, { approve, ...(notes ? { notes } : {}), revision });
  }
  async audit(accountUUID: string, filters: { action: string; documentUUID: string; from: string; to: string }, limit = 20, offset = 0): Promise<GedAuditPage> {
    const query = new URLSearchParams({ ...filters, limit: String(limit), offset: String(offset) });
    return unwrap<GedAuditPage>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/audit?${query}`));
  }
  async verifyAudit(accountUUID: string): Promise<GedAuditVerify> {
    return unwrap<GedAuditVerify>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/audit/verify`));
  }
  /** Creates (no revision) or changes a grant; all flags off removes it. */
  saveGrant(dossierUUID: string, portalUserUUID: string, body: GrantBody): Promise<unknown> {
    return this.api.put(`customer-portal/ged/dossiers/${encodeURIComponent(dossierUUID)}/grants/${encodeURIComponent(portalUserUUID)}`, body);
  }
  async reviewQueue(accountUUID: string): Promise<GedReviewItem[]> {
    return itemsOf(unwrap<ListBody<GedReviewItem>>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/review-queue?limit=100&offset=0`)));
  }
  review(documentUUID: string, body: ReviewBody): Promise<unknown> {
    return this.api.post(`customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/review`, body);
  }
  /** Opens the latest version of a document under review (same content route as the S1 download). */
  async openVersion(item: GedReviewItem): Promise<void> {
    if (!item.LatestVersionUUID) return;
    const blob = await this.api.getBlob(`customer-portal/ged/documents/${encodeURIComponent(item.DocumentUUID)}/versions/${encodeURIComponent(item.LatestVersionUUID)}/content`);
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url; link.download = downloadName(item.Title, blob.type); link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    const folders = writableFolders(await this.dossiers(accountUUID));
    return this.closed(() => this.dialog.open(GedMoveDialogComponent, { data: { document, folders }, autoFocus: 'dialog' }));
  }
  /** New documents in a folder (several files) or, with `document`, a new version of it. */
  async send(account: GedAccount, folderUUID?: string, document?: ManagedDocument): Promise<boolean> {
    const [folders, types] = await Promise.all([this.dossiers(account.AccountUUID), this.documentTypes()]);
    return this.closed(() => this.dialog.open(GedSendDialogComponent, {
      data: { account, folders: writableFolders(folders), types, folderUUID, document }, width: '640px', maxWidth: '95vw', disableClose: true, autoFocus: 'dialog',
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
