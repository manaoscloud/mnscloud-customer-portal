import { Injectable, inject } from '@angular/core';
import { RuntimeConfigService } from '../../core/runtime/runtime-config.service';
import type { ApiEnvelope } from '../../models/session.model';
import { ApiError, ApiService } from '../../services/api.service';
import type { McpProposal, McpProposalDecisionResult } from './mcp-proposal.model';

const JWT_KEY = 'mnscloud_customer_portal_jwt';
const USER_KEY = 'mnscloud_customer_portal_user';

/** 401 codes that mean password re-authentication failed, not that the portal session was revoked. */
const REAUTH_ERROR_CODES = new Set(['MCP_REAUTH_REQUIRED', 'INVALID_PASSWORD', 'WRONG_PASSWORD']);

type WrappedProposal = {
  proposal?: McpProposal;
  item?: McpProposal;
};

function unwrapProposal(data: unknown): McpProposal {
  if (data && typeof data === 'object') {
    const record = data as WrappedProposal & Partial<McpProposal>;
    if (!record.operation && !record.status) {
      if (record.proposal) return record.proposal;
      if (record.item) return record.item;
    }
  }
  return data as McpProposal;
}

function unwrapDecision(data: unknown): McpProposalDecisionResult {
  if (data && typeof data === 'object') {
    const record = data as { proposal?: McpProposalDecisionResult; item?: McpProposalDecisionResult } & McpProposalDecisionResult;
    if (!record.status && !record.operation) {
      if (record.proposal) return record.proposal;
      if (record.item) return record.item;
    }
    return record;
  }
  return {};
}

@Injectable({ providedIn: 'root' })
export class McpProposalsService {
  private readonly api = inject(ApiService);
  private readonly runtime = inject(RuntimeConfigService);

  async getProposal(uuid: string): Promise<McpProposal> {
    const res = await this.api.get<ApiEnvelope<McpProposal | WrappedProposal>>(
      `customer-portal/mcp/proposals/${encodeURIComponent(uuid)}`,
    );
    return unwrapProposal(res.data);
  }

  /**
   * Confirms a proposal with the subscriber's current password.
   * Preserves the portal session when the API rejects an incorrect password with 401
   * `MCP_REAUTH_REQUIRED`, while still revoking the session on genuine 401 session errors.
   */
  async confirmProposal(uuid: string, password: string): Promise<McpProposalDecisionResult> {
    const endpoint = `customer-portal/mcp/proposals/${encodeURIComponent(uuid)}/confirm`;
    const token = localStorage.getItem(JWT_KEY);
    const response = await fetch(`${this.runtime.apiBaseUrl}/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ password }),
    });

    const payload = await response.json().catch(() => ({}));
    const code = typeof payload?.code === 'string' ? payload.code : undefined;

    if (response.status === 401 && token && !REAUTH_ERROR_CODES.has(code ?? '')) {
      localStorage.removeItem(JWT_KEY);
      localStorage.removeItem(USER_KEY);
      this.api.sessionRevoked();
    }

    if (!response.ok) {
      throw new ApiError(
        payload?.error ?? payload?.message ?? payload?.detail ?? 'Request failed.',
        response.status,
        code,
        payload?.fields,
      );
    }

    return unwrapDecision((payload as ApiEnvelope<unknown>)?.data);
  }

  async rejectProposal(uuid: string): Promise<McpProposalDecisionResult> {
    const res = await this.api.post<ApiEnvelope<McpProposalDecisionResult>>(
      `customer-portal/mcp/proposals/${encodeURIComponent(uuid)}/reject`,
      {},
    );
    return unwrapDecision(res.data);
  }
}
