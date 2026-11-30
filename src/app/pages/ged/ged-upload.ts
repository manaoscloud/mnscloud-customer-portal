import { ApiError } from '../../services/api.service';

export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const UPLOAD_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.tif,.tiff';
const EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'tif', 'tiff']);

export type UploadOptions = {
  accounts: { GedAccountGacUUID: string; GacName: string }[];
  types: { RegDocumentTypeRdtUUID: string; RdtName: string }[];
};
export type PortalRequest = {
  GdrUUID: string; GedAccountGacUUID: string; GacName: string; RegDocumentTypeRdtUUID: string; RdtName: string;
  GdrTitle: string; GdrNotes?: string | null; GdrDueDate?: string | null; GdrState: string; GacPortalUploadEnabled?: number | null;
};
export type Submission = {
  RdcUUID: string; RdcTitle: string; RdtName?: string | null; GacName?: string | null; RdcReviewState?: string | null;
  RdcReviewNotes?: string | null; RdcDateCreated?: string | null; RdvState?: string | null;
};
export type UploadDraft = { accountUUID: string; typeUUID: string; title: string; requestUUID?: string };

/** Accepts the body whether or not the API wraps it in the usual `{ data }` envelope. */
export function unwrap<T>(response: unknown): T {
  const body = response as { data?: T } | null;
  return (body && typeof body === 'object' && 'data' in body && body.data !== undefined ? body.data : response) as T;
}

/** Translation key of why the file cannot be sent, or null when it can. Checked before any request. */
export function validateUploadFile(file: { name: string; size: number } | null | undefined): string | null {
  if (!file) return 'ged.upload.error.fileRequired';
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  if (!EXTENSIONS.has(extension)) return 'ged.upload.error.type';
  if (file.size <= 0) return 'ged.upload.error.empty';
  if (file.size > UPLOAD_MAX_BYTES) return 'ged.upload.error.size';
  return null;
}

/** Whether the draft has everything the API requires. */
export function uploadDraftComplete(draft: UploadDraft, file: unknown): boolean {
  return !!(draft.accountUUID && draft.typeUUID && draft.title.trim() && file);
}

/** Identifiers of one submission: reused on every retry so the API can treat it as the same upload. */
export function newSubmissionIds(random: () => string = () => crypto.randomUUID()): { documentUUID: string; versionUUID: string } {
  return { documentUUID: random(), versionUUID: random() };
}

export function buildUploadForm(draft: UploadDraft, file: File, ids: { documentUUID: string; versionUUID: string }): FormData {
  const form = new FormData();
  form.set('accountUUID', draft.accountUUID);
  form.set('typeUUID', draft.typeUUID);
  form.set('title', draft.title.trim());
  if (draft.requestUUID) form.set('requestUUID', draft.requestUUID);
  form.set('documentUUID', ids.documentUUID);
  form.set('versionUUID', ids.versionUUID);
  form.set('file', file, file.name);
  return form;
}

/** Translation key for a failed upload. */
export function uploadErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'ged.upload.error.generic';
  switch (error.status) {
    case 413: return 'ged.upload.error.size';
    case 400: return 'ged.upload.error.type';
    case 422: return 'ged.upload.error.rejected';
    case 403: return 'ged.upload.error.forbidden';
    case 429: return 'ged.upload.error.limit';
    case 409: return 'ged.upload.error.retry';
    default: return 'ged.upload.error.generic';
  }
}

/** Review state shown to the customer: anything not decided is still under review. */
export function reviewStateKey(state: string | null | undefined): 'approved' | 'rejected' | 'pending' {
  const value = String(state ?? '').toLowerCase();
  return value === 'approved' ? 'approved' : value === 'rejected' ? 'rejected' : 'pending';
}

/** A request the customer can answer now. */
export function requestCanSend(request: PortalRequest): boolean {
  return Number(request.GacPortalUploadEnabled) === 1 && String(request.GdrState).toLowerCase() === 'open';
}

export function draftFromRequest(request: PortalRequest): UploadDraft {
  return { accountUUID: request.GedAccountGacUUID, typeUUID: request.RegDocumentTypeRdtUUID, title: request.GdrTitle, requestUUID: request.GdrUUID };
}
