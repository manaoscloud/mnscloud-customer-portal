import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { CustomerPortalIspSubscription } from '../internet/internet.model';
import {
  type CreateSupportTicketPayload,
  type SupportTicketDetail,
  type SupportTicketConversationMessagePage,
  type SupportTicketFilterStatus,
  type SupportTicketListPage,
  type SupportTicketType,
  normalizeTicketDetail,
  normalizeTicketSummary,
  normalizeTicketType,
  normalizeTicketConversationMessage,
} from './support.model';

@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly api = inject(ApiService);

  async listTicketTypes(): Promise<SupportTicketType[]> {
    const response = await this.api.get<ApiEnvelope<Record<string, unknown>[] | { items?: Record<string, unknown>[] }>>(
      'customer-portal/support/ticket-types',
    );
    const raw = Array.isArray(response.data) ? response.data : (response.data?.items ?? []);
    return raw.map(normalizeTicketType);
  }

  async listTickets(
    status?: SupportTicketFilterStatus,
    limit = 20,
    offset = 0,
  ): Promise<SupportTicketListPage> {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (status) {
      params.set('status', status);
    }
    const response = await this.api.get<
      ApiEnvelope<{ items?: Record<string, unknown>[]; total?: number; limit?: number; offset?: number }>
    >(`customer-portal/support/tickets?${params.toString()}`);
    const data = response.data ?? {};
    const items = Array.isArray(data.items) ? data.items.map(normalizeTicketSummary) : [];
    return {
      items,
      total: Number(data.total ?? items.length),
      limit: Number(data.limit ?? limit),
      offset: Number(data.offset ?? offset),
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
