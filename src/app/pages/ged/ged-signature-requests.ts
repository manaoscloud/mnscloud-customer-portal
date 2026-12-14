import { ApiError } from '../../services/api.service';

export type SignatureSigner = { GsgUUID?: string; name: string; email: string; state?: string; signedAt?: string | null; CanResend?: boolean | number };
export type SignatureRequest = {
  GsrUUID: string; RegDocumentRdcUUID: string; RdcTitle?: string; Folder?: string; Provider?: string; GsrProvider?: string;
  GsrState: string; GsrLevel?: string; GsrVerificationCode?: string; GsrDueDate?: string | null; GsrSentAt?: string | null;
  GsrCompletedAt?: string | null; SignedRegDocumentVersionRdvUUID?: string | null; GsrSigners?: SignatureSigner[];
  GsrSignerStatus?: SignatureSigner[]; CanResend?: boolean | number; CanCancel?: boolean | number; CanDownloadSigned?: boolean | number;
};
export type SignatureSignerInput = { name: string; email: string; cpf?: string };
export type SignatureRequestInput = { uuid: string; signers: Array<{ name: string; email: string; document?: string }>; message?: string; dueDate?: string };

export const isOn = (value: unknown): boolean => value === true || Number(value) === 1;
export const requestSigners = (request: SignatureRequest): SignatureSigner[] => request.GsrSignerStatus ?? [];
export const signedCount = (request: SignatureRequest): number => requestSigners(request).filter((s) => ['signed', 'completed'].includes(String(s.state).toLowerCase())).length;
export const progress = (request: SignatureRequest): { signed: number; total: number } => ({ signed: signedCount(request), total: requestSigners(request).length });
export const isReadyForSignature = (document: { RdvUUID?: string | null; RdvPageCount?: number; RdvMimeType?: string | null; RdcReviewState?: string | null }): boolean =>
  !!document.RdvUUID && Number(document.RdvPageCount ?? 0) > 0 && (!document.RdvMimeType || document.RdvMimeType === 'application/pdf') && ['approved', 'not-required'].includes(String(document.RdcReviewState ?? '').toLowerCase());
export const canRequestSignature = (document: Parameters<typeof isReadyForSignature>[0], canManage: unknown): boolean => isOn(canManage) && isReadyForSignature(document);
export function validateSigners(signers: SignatureSignerInput[]): boolean {
  return Array.isArray(signers) && signers.length >= 1 && signers.length <= 10 && signers.every((s) => !!s.name.trim() && s.name.trim().length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim()) && s.email.trim().length <= 254);
}
export function buildSignatureRequestPayload(uuid: string, signers: SignatureSignerInput[], message: string, dueDate: string): SignatureRequestInput {
  const payload: SignatureRequestInput = { uuid, signers: signers.map(({ name, email, cpf }) => ({ name: name.trim(), email: email.trim().toLowerCase(), ...(cpf?.trim() ? { document: cpf.trim() } : {}) })) };
  if (message.trim()) payload.message = message.trim();
  if (dueDate) payload.dueDate = dueDate;
  return payload;
}
export const actionVisibility = (request: SignatureRequest) => ({ resend: isOn(request.CanResend), cancel: isOn(request.CanCancel), download: isOn(request.CanDownloadSigned), fetch: request.GsrState === 'signed' && !isOn(request.CanDownloadSigned) });
export const signatureRequestErrorKey = (error: unknown): string => {
  if (!(error instanceof ApiError)) return 'ged.signatureRequests.error.generic';
  if (error.code === 'GED_ACCOUNT_SUSPENDED') return 'ged.signatureRequests.error.suspended';
  if (error.code === 'GED_SIGNATURE_INVALID') return 'ged.signatureRequests.error.invalid';
  if (error.code === 'GED_SIGNATURE_STATE_CONFLICT') return 'ged.signatureRequests.error.conflict';
  return error.status === 404 ? 'ged.signatureRequests.error.notFound' : 'ged.signatureRequests.error.generic';
};
