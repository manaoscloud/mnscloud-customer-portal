import { describe, expect, it } from 'vitest';
import { isReadyForSignature, requestSigners, signedCount, SignatureRequest } from './ged-signature-requests';

describe('GED signature request helpers', () => {
  it('only enables requests for a ready reviewed version', () => {
    expect(isReadyForSignature({ RdvUUID: 'v', RdvPageCount: 1, RdcReviewState: 'approved' })).toBe(true);
    expect(isReadyForSignature({ RdvUUID: 'v', RdvPageCount: 1, RdcReviewState: 'pending' })).toBe(false);
    expect(isReadyForSignature({ RdvUUID: null, RdvPageCount: 1, RdcReviewState: 'approved' })).toBe(false);
  });

  it('normalizes API signer casing and counts completed signers', () => {
    const request: SignatureRequest = { RequestUUID: 'r', DocumentUUID: 'd', State: 'sent', Signers: [{ name: 'A', email: 'a@x', state: 'signed' }, { name: 'B', email: 'b@x', state: 'pending' }] };
    expect(requestSigners(request)).toHaveLength(2);
    expect(signedCount(request)).toBe(1);
    expect(requestSigners({ ...request, Signers: undefined, signers: request.Signers })).toHaveLength(2);
  });
});
