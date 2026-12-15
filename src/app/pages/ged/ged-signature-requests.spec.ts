import { describe, expect, it } from 'vitest';
import { actionVisibility, buildSignatureRequestPayload, canRequestSignature, progress, requestSigners, SignatureRequest, validateSigners } from './ged-signature-requests';

const request: SignatureRequest = { GsrUUID: 'r', RegDocumentRdcUUID: 'd', GsrState: 'sent', GsrSignerStatus: [{ name: 'A', email: 'a@x', state: 'signed' }, { name: 'B', email: 'b@x', state: 'pending', GsgUUID: 's', CanResend: 1 }], CanResend: 1, CanCancel: 1 };

describe('GED signature request helpers', () => {
  it('requires a ready PDF, approved review and management permission', () => {
    const document = { RdvUUID: 'v', RdvPageCount: 1, RdvMimeType: 'application/pdf', RdcReviewState: 'approved' };
    expect(canRequestSignature(document, 1)).toBe(true);
    expect(canRequestSignature({ ...document, RdcReviewState: 'pending' }, 1)).toBe(false);
    expect(canRequestSignature(document, 0)).toBe(false);
  });
  it('validates 1-10 signers and builds the exact API payload', () => {
    expect(validateSigners([{ name: ' A ', email: 'A@EXAMPLE.COM', cpf: '123' }])).toBe(true);
    expect(validateSigners([])).toBe(false);
    expect(buildSignatureRequestPayload('A'.repeat(32), [{ name: ' A ', email: 'A@EXAMPLE.COM', cpf: ' 123 ' }], ' hello ', '')).toEqual({ uuid: 'A'.repeat(32), signers: [{ name: 'A', email: 'a@example.com', document: '123' }], message: 'hello' });
  });
  it('counts exact signer progress and exposes server-authorized actions', () => {
    expect(requestSigners(request)).toHaveLength(2);
    expect(progress(request)).toEqual({ signed: 1, total: 2 });
    expect(actionVisibility(request)).toMatchObject({ resend: true, cancel: true, download: false, fetch: false });
    expect(actionVisibility({ ...request, GsrState: 'signed', CanCancel: 0 })).toMatchObject({ fetch: true, cancel: false });
  });
});
