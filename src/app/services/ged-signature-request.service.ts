import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { unwrap } from '../pages/ged/ged-upload';
import { SignatureRequest, SignatureSigner } from '../pages/ged/ged-signature-requests';

@Injectable({ providedIn: 'root' })
export class GedSignatureRequestService {
  private readonly api = inject(ApiService);
  async list(accountUUID: string): Promise<SignatureRequest[]> {
    const body = unwrap<{ items?: SignatureRequest[] }>(await this.api.get(`customer-portal/ged/accounts/${encodeURIComponent(accountUUID)}/signature-requests?limit=100&offset=0`));
    return body?.items ?? [];
  }
  async get(requestUUID: string): Promise<SignatureRequest> {
    return unwrap<SignatureRequest>(await this.api.get(`customer-portal/ged/signature-requests/${encodeURIComponent(requestUUID)}`));
  }
  create(documentUUID: string, body: { uuid?: string; signers: SignatureSigner[]; message?: string; dueDate?: string; icp?: boolean }) {
    return this.api.post(`customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/signatures`, body);
  }
  cancel(requestUUID: string) { return this.api.post(`customer-portal/ged/signature-requests/${encodeURIComponent(requestUUID)}/cancel`); }
  resend(requestUUID: string, signerUUID: string) { return this.api.post(`customer-portal/ged/signature-requests/${encodeURIComponent(requestUUID)}/signers/${encodeURIComponent(signerUUID)}/resend`); }
  fetchSigned(requestUUID: string) { return this.api.post(`customer-portal/ged/signature-requests/${encodeURIComponent(requestUUID)}/fetch-signed`); }
  async download(requestUUID: string): Promise<Blob> { return this.api.getBlob(`customer-portal/ged/signature-requests/${encodeURIComponent(requestUUID)}/signed-copy`); }
}
