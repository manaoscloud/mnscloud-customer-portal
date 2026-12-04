import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../services/api.service';
import type { AssistantConversation } from './assistant.model';
import { AssistantService } from './assistant.service';

const CONV: AssistantConversation = {
  conversationUUID: '11111111-2222-4333-8444-555555555555',
  title: 'Second copy of my invoice',
  active: true,
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
};

describe('AssistantService', () => {
  let service: AssistantService;
  let apiGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn();
    TestBed.configureTestingModule({
      providers: [AssistantService, { provide: ApiService, useValue: { get: apiGet } }],
    });
    service = TestBed.inject(AssistantService);
  });

  it('reads the conversation page items returned by the API', async () => {
    apiGet.mockResolvedValue({
      status: 'success',
      data: { items: [CONV], total: 1, limit: 20, offset: 0 },
    });
    await expect(service.listConversations()).resolves.toEqual([CONV]);
    expect(apiGet).toHaveBeenCalledWith('customer-portal/assistant/conversations');
  });

  it('returns an empty list for an empty page', async () => {
    apiGet.mockResolvedValue({ data: { items: [], total: 0, limit: 20, offset: 0 } });
    await expect(service.listConversations()).resolves.toEqual([]);
  });

  it('never returns a non-array when the payload has no items', async () => {
    apiGet.mockResolvedValue({ data: { total: 0 } });
    await expect(service.listConversations()).resolves.toEqual([]);
    apiGet.mockResolvedValue({});
    await expect(service.listConversations()).resolves.toEqual([]);
  });
});
