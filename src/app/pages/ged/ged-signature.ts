import { ApiError } from '../../services/api.service';

export type PendingSignature = {
  GsgUUID: string; GsrUUID: string; RdcTitle: string; RdtName?: string | null; GacName?: string | null;
  GsrDueDate?: string | null; GsrMessage?: string | null; GsrSentAt?: string | null; GsgTokenExpiresAt?: string | null;
  RdvPageCount?: number | null; signers?: { name: string; state: string; order?: number }[] | null;
};

/** Hex SHA-256 of the bytes the customer read: what the API compares with the stored version. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Body of the action call; the reason is trimmed, capped at 500 and sent only when declining. */
export function actionBody(action: 'sign' | 'decline', seenSha256: string | null, reason: string): Record<string, string> {
  if (action === 'sign') return { action, seenSha256: seenSha256 ?? '' };
  const text = reason.trim().slice(0, 500);
  return text ? { action, reason: text } : { action };
}

/** Translation key of a refused signature action. */
export function signatureErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'ged.signatures.error.generic';
  if (error.code === 'GED_SIGNATURE_DOCUMENT_CHANGED') return 'ged.signatures.error.changed';
  if (error.code === 'GED_SIGNATURE_DOCUMENT_NOT_OPENED') return 'ged.signatures.error.notOpened';
  if (error.code === 'GED_SIGNATURE_STATE_CONFLICT') return 'ged.signatures.error.conflict';
  if (error.code === 'GED_SIGNATURE_LINK_INVALID' || error.status === 404) return 'ged.signatures.error.invalid';
  return 'ged.signatures.error.generic';
}

/** Key of the success text for the request state returned by the API. */
export function signatureResultKey(state: string | null | undefined): string {
  const value = String(state ?? '').toLowerCase();
  if (value === 'completed' || value === 'signed') return 'ged.signatures.result.completed';
  if (value === 'cancelled' || value === 'canceled' || value === 'declined') return 'ged.signatures.result.declined';
  return 'ged.signatures.result.sent';
}

/** Key of a signer state label (unknown states fall back to pending). */
export function signerStateKey(state: string | null | undefined): string {
  const value = String(state ?? '').toLowerCase();
  return ['signed', 'declined', 'viewed'].includes(value) ? `ged.signatures.signer.${value}` : 'ged.signatures.signer.pending';
}

/** Safe PDF file name from the document title. */
export function signatureFileName(title: string): string {
  const base = (title || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'document';
  return `${base}.pdf`;
}
