import { ApiError } from '../../services/api.service';

/** Largest file the API accepts for one document version. */
export const MANAGE_MAX_BYTES = 100 * 1024 * 1024;
/** Most documents in one ZIP download. */
export const ZIP_MAX_DOCUMENTS = 50;

export type GedAccount = {
  AccountUUID: string; Name: string; OperationMode: string; StorageLimitBytes: number | null; StorageUsedBytes: number;
  ServiceAvailable: number | boolean; CanManageDossiers: number | boolean; CanManageDocuments: number | boolean; CanDelete: number | boolean;
};
export type GedDossier = {
  DossierUUID: string; Name: string; Description?: string | null; Location?: string | null; Status: number; Revision: number;
  IsInbox: number | boolean; DocumentCount: number;
};
export type GedTrashItem = { DocumentUUID: string; Title: string; Revision: number; DossierUUID: string; DossierName: string; DeletedAt: string };
export type GedCreatedDocument = { DocumentUUID: string; Revision: number; Title: string; ReviewState?: string | null };
export type DocumentType = { RegDocumentTypeRdtUUID: string; RdtName: string };

/** The document fields the self-management actions need (a row of the document list). */
export type ManagedDocument = {
  RdcUUID: string; RdcTitle: string; RdcRevision?: number; GedDossierGdsUUID?: string; RegDocumentTypeRdtUUID?: string | null;
  RdcIssueDate?: string | null; RdcExpiryDate?: string | null; RdcNotes?: string | null;
  OperationMode?: string; CanManage?: number | boolean; CanDelete?: number | boolean;
};

export const isOn = (value: unknown): boolean => value === true || Number(value) === 1;

export const isCustomerMode = (account: GedAccount | null | undefined): boolean => account?.OperationMode === 'customer';

/** Folders documents can be sent or moved to: active ones only. */
export function activeFolders(dossiers: GedDossier[]): GedDossier[] {
  return dossiers.filter((d) => Number(d.Status) === 1);
}

/** The inbox folder of the portal cannot be archived or deleted. */
export function folderIsProtected(dossier: GedDossier): boolean {
  return isOn(dossier.IsInbox);
}

/** Document title proposed for a file: the file name without its last extension. */
export function titleFromFileName(name: string): string {
  const base = (name ?? '').replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  const title = (dot > 0 ? base.slice(0, dot) : base).replace(/\s+/g, ' ').trim();
  return title.slice(0, 200);
}

/** Translation key of why a file cannot be sent, or null when it can. */
export function validateManageFile(file: { size: number }): string | null {
  if (file.size <= 0) return 'ged.manage.error.empty';
  if (file.size > MANAGE_MAX_BYTES) return 'ged.manage.error.tooLarge';
  return null;
}

/** Adds or removes a document from the ZIP selection, never beyond the limit. */
export function toggleSelection(selected: string[], uuid: string, max = ZIP_MAX_DOCUMENTS): { selected: string[]; limited: boolean } {
  if (selected.includes(uuid)) return { selected: selected.filter((id) => id !== uuid), limited: false };
  if (selected.length >= max) return { selected, limited: true };
  return { selected: [...selected, uuid], limited: false };
}

/** Selects every given document up to the limit (in list order). */
export function selectAll(uuids: string[], max = ZIP_MAX_DOCUMENTS): { selected: string[]; limited: boolean } {
  return { selected: uuids.slice(0, max), limited: uuids.length > max };
}

export const canDownloadZip = (selected: string[]): boolean => selected.length >= 1 && selected.length <= ZIP_MAX_DOCUMENTS;

/** `ged-documentos-YYYYMMDD.zip` in the user's calendar day. */
export function zipFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `ged-documentos-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.zip`;
}

/** Input type=date value from an API date or datetime. */
export const dateInput = (value: string | null | undefined): string => (value ? String(value).slice(0, 10) : '');

export type ErrorContext = { limitBytes?: number | null; usedBytes?: number | null };

/** Translation key (and parameters) of a failed request: the error code decides first, then the HTTP status. */
export function gedErrorKey(error: unknown, context: ErrorContext = {}): { key: string; params?: Record<string, string> } {
  if (error instanceof DOMException && error.name === 'AbortError') return { key: 'ged.manage.error.cancelled' };
  if (!(error instanceof ApiError)) return { key: 'ged.manage.error.network' };
  switch (error.code) {
    case 'GED_STORAGE_QUOTA_EXCEEDED':
      return context.limitBytes
        ? { key: 'ged.manage.error.quotaDetail', params: { limit: formatBytes(context.limitBytes), used: formatBytes(context.usedBytes ?? 0) } }
        : { key: 'ged.manage.error.quota' };
    case 'GED_ACCOUNT_SUSPENDED': return { key: 'ged.manage.error.suspended' };
    case 'GED_DOSSIER_IN_USE': return { key: 'ged.manage.error.folderInUse' };
    case 'GED_DOCUMENT_RETAINED': return { key: 'ged.manage.error.retained' };
    case 'DOCUMENT_MULTIPART_UNSUPPORTED': return { key: 'ged.manage.error.unsupported' };
    case 'GED_ZIP_TOO_LARGE': return { key: 'ged.manage.error.zipTooLarge' };
  }
  switch (error.status) {
    case 409: return { key: 'ged.manage.error.conflict' };
    case 413: case 400: case 422: return { key: 'ged.manage.error.invalid' };
    case 404: return { key: 'ged.manage.error.notFound' };
    case 429: return { key: 'ged.manage.error.limit' };
    default: return { key: 'ged.manage.error.generic' };
  }
}

/** Human size such as `1.5 GiB`. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = Math.max(0, Number(bytes) || 0);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${unit === 0 ? value : value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

/** Percentage of the storage limit in use (0 when unlimited). */
export function storagePercent(account: Pick<GedAccount, 'StorageLimitBytes' | 'StorageUsedBytes'>): number {
  const limit = Number(account.StorageLimitBytes) || 0;
  return limit > 0 ? Math.min(100, Math.round((Number(account.StorageUsedBytes) / limit) * 100)) : 0;
}
