import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type {
  AssistantContext,
  AssistantConversation,
  AssistantMessage,
  AssistantProposal,
} from './assistant.model';

export type AssistantRequestOptions = {
  context?: AssistantContext | null;
  subscriptionUUID?: string | null;
};

export type ConversationDetails = {
  conversation: AssistantConversation;
  messages: AssistantMessage[];
};

export type AskResponse = {
  conversation?: AssistantConversation;
  question: AssistantMessage;
  answer: AssistantMessage;
};

@Injectable({ providedIn: 'root' })
export class AssistantService {
  private readonly api = inject(ApiService);

  /** The API returns a page (`data.items`); an array is never assumed from `data` itself. */
  async listConversations(): Promise<AssistantConversation[]> {
    const res = await this.api.get<{
      data?: { items?: AssistantConversation[] } | AssistantConversation[];
    }>('customer-portal/assistant/conversations');
    const data = res?.data;
    if (Array.isArray(data)) return data;
    return Array.isArray(data?.items) ? data.items : [];
  }

  async getConversation(uuid: string): Promise<ConversationDetails> {
    const res = await this.api.get<{ data: ConversationDetails }>(
      `customer-portal/assistant/conversations/${uuid}`,
    );
    return res.data;
  }

  async startConversation(
    question: string,
    locale = 'pt-BR',
    options?: AssistantRequestOptions,
  ): Promise<AskResponse> {
    const body: {
      question: string;
      locale: string;
      context?: AssistantContext;
      subscriptionUUID?: string;
    } = {
      question,
      locale,
    };
    if (options?.context) {
      body.context = options.context;
    }
    if (options?.subscriptionUUID) {
      body.subscriptionUUID = options.subscriptionUUID;
    }
    const res = await this.api.post<{ data: AskResponse }>(
      'customer-portal/assistant/conversations',
      body,
    );
    return res.data;
  }

  async ask(conversationUUID: string, question: string, locale = 'pt-BR'): Promise<AskResponse> {
    const res = await this.api.post<{ data: AskResponse }>(
      `customer-portal/assistant/conversations/${conversationUUID}/messages`,
      {
        question,
        locale,
      },
    );
    return res.data;
  }

  async confirmProposal(proposalUUID: string): Promise<AssistantProposal> {
    const res = await this.api.post<{ data: { proposal: AssistantProposal } }>(
      `customer-portal/assistant/proposals/${proposalUUID}/confirm`,
    );
    return res.data.proposal;
  }

  async rejectProposal(proposalUUID: string): Promise<AssistantProposal> {
    const res = await this.api.post<{ data: { proposal: AssistantProposal } }>(
      `customer-portal/assistant/proposals/${proposalUUID}/reject`,
    );
    return res.data.proposal;
  }

  async deleteConversation(conversationUUID: string): Promise<void> {
    await this.api.delete(`customer-portal/assistant/conversations/${conversationUUID}`);
  }
}
