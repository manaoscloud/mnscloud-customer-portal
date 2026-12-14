import { ApiError } from '../../services/api.service';

export type SignatureSigner = { SignerUUID?: string; name: string; email: string; document?: string; cpf?: string; role?: string; state?: string; signedAt?: string | null; CanResend?: boolean | number };
export type SignatureRequest = {
  RequestUUID: string; DocumentUUID: string; DocumentTitle?: string; RdcTitle?: string; FolderName?: string; DossierName?: string;
  ProviderLabel?: string; Provider?: string; State: string; Level?: string; VerificationCode?: string; DueDate?: string | null;
  SentAt?: string | null; CompletedAt?: string | null; SignedVersionUUID?: string | null; CanResend?: boolean | number;
  CanCancel?: boolean | number; CanDownloadSigned?: boolean | number; Signers?: SignatureSigner[]; signers?: SignatureSigner[];
};

export const requestSigners = (request: SignatureRequest): SignatureSigner[] => request.Signers ?? request.signers ?? [];
export const signedCount = (request: SignatureRequest): number => requestSigners(request).filter((s) => ['signed', 'completed'].includes(String(s.state).toLowerCase())).length;
export const isReadyForSignature = (document: { RdvUUID?: string | null; RdvPageCount?: number; RdcReviewState?: string | null }): boolean =>
  !!document.RdvUUID && Number(document.RdvPageCount ?? 0) > 0 && ['approved', 'not-required', 'not_required'].includes(String(document.RdcReviewState ?? 'not-required').toLowerCase());
export const signatureRequestErrorKey = (error: unknown): string => {
  if (!(error instanceof ApiError)) return 'ged.signatureRequests.error.generic';
  if (error.code === 'GED_ACCOUNT_SUSPENDED') return 'ged.signatureRequests.error.suspended';
  if (error.status === 400 || error.status === 422) return 'ged.signatureRequests.error.invalid';
  if (error.status === 409) return 'ged.signatureRequests.error.conflict';
  return error.status === 404 ? 'ged.signatureRequests.error.notFound' : 'ged.signatureRequests.error.generic';
};
