import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { CustomerPortalIspSubscription } from '../internet/internet.model';
import {
  type CreateSupportTicketPayload,
  type RemoveFollowerResult,
  type SupportTicketAttachment,
  type SupportTicketConversationMessagePage,
  type SupportTicketDetail,
  type SupportTicketFilterStatus,
  type SupportTicketFollowerCandidate,
  type SupportTicketListPage,
  type SupportTicketScope,
  type SupportTicketType,
  normalizeTicketAttachment,
  normalizeTicketConversationMessage,
  normalizeTicketDetail,
  normalizeTicketFollowerCandidate,
  normalizeTicketSummary,
  normalizeTicketType,
  toBoolean,
} from './support.model';

@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly api = inject(ApiService);

  async listTicketTypes(): Promise<SupportTicketType[]> {
    const response = await this.api.get<
      ApiEnvelope<Record<string, unknown>[] | { items?: Record<string, unknown>[] }>
    >('customer-portal/support/ticket-types');
    const raw = Array.isArray(response.data) ? response.data : (response.data?.items ?? []);
    return raw.map(normalizeTicketType);
  }

  async listTickets(
    status?: SupportTicketFilterStatus,
    limit = 20,
    offset = 0,
    scope?: SupportTicketScope,
  ): Promise<SupportTicketListPage> {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (status) {
      params.set('status', status);
    }
    if (scope) {
      params.set('scope', scope);
    }
    const response = await this.api.get<
      ApiEnvelope<{
        items?: Record<string, unknown>[];
        total?: number;
        limit?: number;
        offset?: number;
        scope?: string;
        canListAll?: unknown;
      }>
    >(`customer-portal/support/tickets?${params.toString()}`);
    const data = response.data ?? {};
    const items = Array.isArray(data.items) ? data.items.map(normalizeTicketSummary) : [];
    return {
      items,
      total: Number(data.total ?? items.length),
      limit: Number(data.limit ?? limit),
      offset: Number(data.offset ?? offset),
      scope: data.scope === 'company' ? 'company' : 'mine',
      canListAll: toBoolean(data.canListAll),
    };
  }

  async createTicket(payload: CreateSupportTicketPayload): Promise<SupportTicketDetail> {
    const body: CreateSupportTicketPayload = {
      subject: payload.subject.trim(),
      description: payload.description.trim(),
      ...(payload.typeUUID ? { typeUUID: payload.typeUUID } : {}),
      ...(payload.subscriptionUUID ? { subscriptionUUID: payload.subscriptionUUID } : {}),
      ...(payload.requestKey ? { requestKey: payload.requestKey } : {}),
    };
    const response = await this.api.post<ApiEnvelope<Record<string, unknown>>>(
      'customer-portal/support/tickets',
      body,
    );
    return normalizeTicketDetail(response.data ?? {});
  }

  async getTicket(uuid: string): Promise<SupportTicketDetail> {
    const response = await this.api.get<ApiEnvelope<Record<string, unknown>>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}`,
    );
    return normalizeTicketDetail(response.data ?? {});
  }

  async listTicketConversationMessages(
    uuid: string,
    limit = 50,
    before?: string | null,
  ): Promise<SupportTicketConversationMessagePage> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set('before', before);
    const response = await this.api.get<
      ApiEnvelope<{
        items?: Record<string, unknown>[];
        nextBefore?: string | null;
        limit?: number;
      }>
    >(`customer-portal/support/tickets/${encodeURIComponent(uuid)}/conversation-messages?${params}`);
    const data = response.data ?? {};
    const items = Array.isArray(data.items) ? data.items.map(normalizeTicketConversationMessage) : [];
    return {
      items,
      nextBefore: typeof data.nextBefore === 'string' ? data.nextBefore : null,
      limit: Number(data.limit ?? limit),
    };
  }

  async replyTicket(uuid: string, message: string): Promise<SupportTicketDetail> {
    const response = await this.api.post<ApiEnvelope<Record<string, unknown>>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/replies`,
      { message: message.trim() },
    );
    return normalizeTicketDetail(response.data ?? {});
  }

  async closeTicket(uuid: string): Promise<SupportTicketDetail> {
    const response = await this.api.post<ApiEnvelope<Record<string, unknown>>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/close`,
      {},
    );
    return normalizeTicketDetail(response.data ?? {});
  }

  async listFollowerCandidates(uuid: string): Promise<SupportTicketFollowerCandidate[]> {
    const response = await this.api.get<ApiEnvelope<{ items?: Record<string, unknown>[] }>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/follower-candidates`,
    );
    const items = Array.isArray(response.data?.items) ? response.data.items : [];
    return items.map(normalizeTicketFollowerCandidate);
  }

  async addFollower(uuid: string, portalUserUUID: string): Promise<SupportTicketDetail> {
    const response = await this.api.post<ApiEnvelope<Record<string, unknown>>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/followers`,
      { portalUserUUID },
    );
    return normalizeTicketDetail(response.data ?? {});
  }

  async removeFollower(uuid: string, portalUserUUID: string): Promise<RemoveFollowerResult> {
    const response = await this.api.delete<ApiEnvelope<Record<string, unknown>>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/followers/${encodeURIComponent(portalUserUUID)}`,
    );
    const data = response.data ?? {};
    if (toBoolean(data['left'] ?? data['Left'])) {
      return {
        left: true,
        ticketUUID: String(data['ticketUUID'] ?? data['TicketUUID'] ?? uuid),
      };
    }
    return {
      left: false,
      detail: normalizeTicketDetail(data),
    };
  }

  async uploadAttachment(uuid: string, file: File): Promise<SupportTicketAttachment> {
    const form = new FormData();
    form.append('file', file);
    const response = await this.api.postForm<ApiEnvelope<Record<string, unknown>>>(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/attachments`,
      form,
    );
    return normalizeTicketAttachment(response.data ?? {});
  }

  async downloadAttachment(uuid: string, attachmentUUID: string): Promise<Blob> {
    return this.api.getBlob(
      `customer-portal/support/tickets/${encodeURIComponent(uuid)}/attachments/${encodeURIComponent(attachmentUUID)}`,
    );
  }

  async listInternetSubscriptions(): Promise<CustomerPortalIspSubscription[]> {
    try {
      const response = await this.api.get<ApiEnvelope<{ items?: CustomerPortalIspSubscription[] }>>(
        'customer-portal/isp/subscriptions',
      );
      return Array.isArray(response.data?.items) ? response.data.items : [];
    } catch {
      return [];
    }
  }
}
