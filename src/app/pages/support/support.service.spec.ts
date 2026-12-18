import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiError, ApiService } from '../../services/api.service';
import { SupportService } from './support.service';
import {
  generateTicketRequestKey,
  mapSupportPortalErrorKey,
  normalizeTicketDetail,
  normalizeTicketSummary,
  normalizeTicketType,
  ticketStatusBadgeClass,
  ticketStatusKey,
} from './support.model';

describe('support model', () => {
  it('normalizes ticket types, summaries and details from camelCase and PascalCase', () => {
    expect(
      normalizeTicketType({ TypeUUID: 'type-1', Name: 'Suporte', IsDefault: 1 }),
    ).toEqual({
      typeUUID: 'type-1',
      name: 'Suporte',
      isDefault: true,
    });

    const summary = normalizeTicketSummary({
      TicketUUID: 't-1',
      TicketID: 'SUP-001',
      Subject: 'Sem conexão',
      Status: 'pending',
      TypeName: 'Suporte',
      ModuleCode: 'isp',
      SubscriptionUUID: 'sub-1',
      SubscriptionID: 101,
      OpenedAt: '2026-12-14T10:00:00Z',
      LastActivityAt: '2026-12-14T11:00:00Z',
      AwaitingCustomer: 1,
    });
    expect(summary.ticketUUID).toBe('t-1');
    expect(summary.ticketID).toBe('SUP-001');
    expect(summary.subscriptionID).toBe(101);
    expect(summary.awaitingCustomer).toBe(true);

    const detail = normalizeTicketDetail({
      ticketUUID: 't-1',
      ticketID: 'SUP-001',
      subject: 'Sem conexão',
      status: 'open',
      typeName: 'Suporte',
      description: 'ONU sem sinal',
      canReply: 1,
      events: [
        {
          eventUUID: 'ev-1',
          type: 'reply',
          authorKind: 'agent',
          message: 'Estamos verificando.',
          createdAt: '2026-12-14T11:30:00Z',
        },
      ],
    });
    expect(detail.description).toBe('ONU sem sinal');
    expect(detail.canReply).toBe(true);
    expect(detail.events).toHaveLength(1);
    expect(detail.events[0].authorKind).toBe('agent');
  });

  it('maps status keys, badge classes and API errors', () => {
    expect(ticketStatusKey('in_progress')).toBe('support.status.inProgress');
    expect(ticketStatusBadgeClass('pending')).toBe('warning');
    expect(ticketStatusBadgeClass('closed')).toBe('muted');

    expect(
      mapSupportPortalErrorKey(
        new ApiError('Support portal access is unavailable', 403),
        'support.errors.loadFailed',
      ),
    ).toBe('support.errors.permissionDenied');

    expect(
      mapSupportPortalErrorKey(
        new ApiError('Support ticket is closed', 409),
        'support.errors.replyFailed',
      ),
    ).toBe('support.errors.ticketClosed');

    expect(
      mapSupportPortalErrorKey(
        new ApiError('Support ticket request key conflict', 409),
        'support.errors.createFailed',
      ),
    ).toBe('support.errors.requestKeyConflict');

    expect(
      mapSupportPortalErrorKey(
        new ApiError('Too many support tickets', 429),
        'support.errors.createFailed',
      ),
    ).toBe('support.errors.tooManyTickets');

    expect(
      mapSupportPortalErrorKey(new ApiError('Other', 403), 'support.errors.loadFailed'),
    ).toBe('support.errors.permissionDenied');
  });

  it('generates non-empty request keys', () => {
    const key = generateTicketRequestKey();
    expect(typeof key).toBe('string');
    expect(key.length).toBeGreaterThan(8);
  });
});

describe('SupportService', () => {
  let service: SupportService;
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn();
    apiPost = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        SupportService,
        { provide: ApiService, useValue: { get: apiGet, post: apiPost } },
      ],
    });
    service = TestBed.inject(SupportService);
  });

  it('lists ticket types and tickets with status filter', async () => {
    apiGet.mockResolvedValueOnce({
      data: [{ typeUUID: 'type-1', name: 'Suporte Técnico', isDefault: 1 }],
    });
    const types = await service.listTicketTypes();
    expect(apiGet).toHaveBeenCalledWith('customer-portal/support/ticket-types');
    expect(types).toEqual([{ typeUUID: 'type-1', name: 'Suporte Técnico', isDefault: true }]);

    apiGet.mockResolvedValueOnce({
      data: {
        items: [{ ticketUUID: 't-1', ticketID: 'SUP-001', subject: 'Teste', status: 'open' }],
        total: 1,
        limit: 20,
        offset: 0,
      },
    });
    const page = await service.listTickets('open', 20, 0);
    expect(apiGet).toHaveBeenCalledWith('customer-portal/support/tickets?limit=20&offset=0&status=open');
    expect(page.total).toBe(1);
    expect(page.items[0].ticketUUID).toBe('t-1');
  });

  it('creates, gets, replies and closes a ticket', async () => {
    apiPost.mockResolvedValueOnce({
      data: { ticketUUID: 't-2', ticketID: 'SUP-002', subject: 'Lentidão', status: 'open', canReply: true },
    });
    const created = await service.createTicket({
      subject: '  Lentidão  ',
      description: '  Velocidade baixa  ',
      typeUUID: 'type-1',
      subscriptionUUID: 'sub-1',
      requestKey: 'req-123',
    });
    expect(apiPost).toHaveBeenCalledWith('customer-portal/support/tickets', {
      subject: 'Lentidão',
      description: 'Velocidade baixa',
      typeUUID: 'type-1',
      subscriptionUUID: 'sub-1',
      requestKey: 'req-123',
    });
    expect(created.ticketUUID).toBe('t-2');

    apiGet.mockResolvedValueOnce({
      data: { ticketUUID: 't-2', ticketID: 'SUP-002', subject: 'Lentidão', status: 'open', canReply: true, events: [] },
    });
    const detail = await service.getTicket('t-2');
    expect(apiGet).toHaveBeenCalledWith('customer-portal/support/tickets/t-2');
    expect(detail.ticketID).toBe('SUP-002');

    apiPost.mockResolvedValueOnce({
      data: { ticketUUID: 't-2', status: 'open', canReply: true, events: [] },
    });
    await service.replyTicket('t-2', '  Obrigado  ');
    expect(apiPost).toHaveBeenCalledWith('customer-portal/support/tickets/t-2/replies', {
      message: 'Obrigado',
    });

    apiPost.mockResolvedValueOnce({
      data: { ticketUUID: 't-2', status: 'closed', canReply: false, events: [] },
    });
    const closed = await service.closeTicket('t-2');
    expect(apiPost).toHaveBeenCalledWith('customer-portal/support/tickets/t-2/close', {});
    expect(closed.canReply).toBe(false);
  });

  it('loads customer-visible conversation history with the cursor', async () => {
    apiGet.mockResolvedValueOnce({
      data: {
        items: [
          {
            ConversationUUID: 'c-1',
            MessageUUID: 'm-1',
            Direction: 'inbound',
            AuthorKind: 'customer',
            AuthorName: 'Cliente',
            Body: 'Olá',
            Media: null,
            MediaPending: 0,
            AttachmentReference: null,
            PendingAttachmentReference: null,
            CreatedAt: '2026-12-18T12:00:00Z',
          },
        ],
        nextBefore: '2026-12-18T12:00:00Z',
        limit: 1,
      },
    });

    const page = await service.listTicketConversationMessages(
      't-1',
      1,
      '2026-12-18T13:00:00Z',
    );

    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/support/tickets/t-1/conversation-messages?limit=1&before=2026-12-18T13%3A00%3A00Z',
    );
    expect(page.items[0].body).toBe('Olá');
    expect(page.nextBefore).toBe('2026-12-18T12:00:00Z');
  });

  it('returns empty subscriptions when ISP module is unavailable', async () => {
    apiGet.mockRejectedValueOnce(new ApiError('Forbidden', 403));
    const subs = await service.listInternetSubscriptions();
    expect(subs).toEqual([]);
  });
});
