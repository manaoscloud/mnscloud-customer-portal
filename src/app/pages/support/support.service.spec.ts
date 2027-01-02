import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiError, ApiService } from '../../services/api.service';
import { SupportService } from './support.service';
import {
  formatAttachmentSize,
  generateTicketRequestKey,
  isAllowedAttachmentFile,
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
      PriorityName: 'Alta',
      PriorityColor: '#d92d20',
      SlaResolutionDeadline: '2026-12-15T10:00:00Z',
      IsMine: 1,
    });
    expect(summary.ticketUUID).toBe('t-1');
    expect(summary.ticketID).toBe('SUP-001');
    expect(summary.subscriptionID).toBe(101);
    expect(summary.awaitingCustomer).toBe(true);
    expect(summary.priorityName).toBe('Alta');
    expect(summary.priorityColor).toBe('#d92d20');
    expect(summary.slaResolutionDeadline).toBe('2026-12-15T10:00:00Z');
    expect(summary.isMine).toBe(true);

    const detail = normalizeTicketDetail({
      ticketUUID: 't-1',
      ticketID: 'SUP-001',
      subject: 'Sem conexão',
      status: 'open',
      typeName: 'Suporte',
      description: 'ONU sem sinal',
      canReply: 1,
      agentName: null,
      teamName: 'NOC',
      canManageFollowers: 1,
      slaResponseDeadline: '2026-12-14T12:00:00Z',
      firstResponseAt: '2026-12-14T11:15:00Z',
      followers: [{ portalUserUUID: 'u-1', name: 'Maria' }],
      attachments: [
        {
          attachmentUUID: 'att-1',
          fileName: 'onu.png',
          contentType: 'image/png',
          sizeBytes: 2048,
          createdAt: '2026-12-14T10:05:00Z',
          byCustomer: 1,
        },
      ],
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
    expect(detail.agentName).toBeNull();
    expect(detail.teamName).toBe('NOC');
    expect(detail.canManageFollowers).toBe(true);
    expect(detail.followers).toEqual([{ portalUserUUID: 'u-1', name: 'Maria' }]);
    expect(detail.attachments).toHaveLength(1);
    expect(detail.attachments[0].byCustomer).toBe(true);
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

    expect(
      mapSupportPortalErrorKey(
        new ApiError('Conflict', 409, 'FOLLOWER_ALREADY_EXISTS'),
        'support.errors.followerAddFailed',
      ),
    ).toBe('support.errors.followerAlreadyAdded');

    expect(
      mapSupportPortalErrorKey(
        new ApiError('Conflict', 409, 'CANNOT_REMOVE_OWNER'),
        'support.errors.followerRemoveFailed',
      ),
    ).toBe('support.errors.cannotRemoveOwner');

    expect(
      mapSupportPortalErrorKey(new ApiError('Too large', 413), 'support.errors.attachmentUploadFailed'),
    ).toBe('support.errors.attachmentTooLarge');

    expect(isAllowedAttachmentFile({ name: 'test.pdf', type: 'application/pdf', size: 1024 })).toBe(true);
    expect(isAllowedAttachmentFile({ name: 'big.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 })).toBe(false);
    expect(isAllowedAttachmentFile({ name: 'run.exe', type: 'application/x-msdownload', size: 100 })).toBe(false);
    expect(formatAttachmentSize(2048)).toBe('2.0 KB');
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
  let apiPostForm: ReturnType<typeof vi.fn>;
  let apiDelete: ReturnType<typeof vi.fn>;
  let apiGetBlob: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn();
    apiPost = vi.fn();
    apiPostForm = vi.fn();
    apiDelete = vi.fn();
    apiGetBlob = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        SupportService,
        {
          provide: ApiService,
          useValue: {
            get: apiGet,
            post: apiPost,
            postForm: apiPostForm,
            delete: apiDelete,
            getBlob: apiGetBlob,
          },
        },
      ],
    });
    service = TestBed.inject(SupportService);
  });

  it('lists ticket types and tickets with status and scope filter', async () => {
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
        scope: 'company',
        canListAll: 1,
      },
    });
    const page = await service.listTickets('open', 20, 0, 'company');
    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/support/tickets?limit=20&offset=0&status=open&scope=company',
    );
    expect(page.total).toBe(1);
    expect(page.scope).toBe('company');
    expect(page.canListAll).toBe(true);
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

  it('manages followers and attachments', async () => {
    apiGet.mockResolvedValueOnce({
      data: { items: [{ portalUserUUID: 'u-2', name: 'João', isFollower: 0 }] },
    });
    const candidates = await service.listFollowerCandidates('t-1');
    expect(apiGet).toHaveBeenCalledWith('customer-portal/support/tickets/t-1/follower-candidates');
    expect(candidates).toEqual([{ portalUserUUID: 'u-2', name: 'João', isFollower: false }]);

    apiPost.mockResolvedValueOnce({
      data: { ticketUUID: 't-1', followers: [{ portalUserUUID: 'u-2', name: 'João' }] },
    });
    const added = await service.addFollower('t-1', 'u-2');
    expect(apiPost).toHaveBeenCalledWith('customer-portal/support/tickets/t-1/followers', {
      portalUserUUID: 'u-2',
    });
    expect(added.followers).toHaveLength(1);

    apiDelete.mockResolvedValueOnce({ data: { ticketUUID: 't-1', left: 1 } });
    const leftResult = await service.removeFollower('t-1', 'u-2');
    expect(apiDelete).toHaveBeenCalledWith('customer-portal/support/tickets/t-1/followers/u-2');
    expect(leftResult).toEqual({ left: true, ticketUUID: 't-1' });

    apiDelete.mockResolvedValueOnce({ data: { ticketUUID: 't-1', followers: [] } });
    const removedResult = await service.removeFollower('t-1', 'u-2');
    expect(removedResult.left).toBe(false);

    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    apiPostForm.mockResolvedValueOnce({
      data: {
        attachmentUUID: 'att-1',
        fileName: 'note.txt',
        contentType: 'text/plain',
        sizeBytes: 5,
        createdAt: '2026-12-14T12:00:00Z',
        byCustomer: 1,
      },
    });
    const uploaded = await service.uploadAttachment('t-1', file);
    expect(apiPostForm).toHaveBeenCalledWith(
      'customer-portal/support/tickets/t-1/attachments',
      expect.any(FormData),
    );
    expect(uploaded.attachmentUUID).toBe('att-1');

    const blob = new Blob(['hello'], { type: 'text/plain' });
    apiGetBlob.mockResolvedValueOnce(blob);
    const downloaded = await service.downloadAttachment('t-1', 'att-1');
    expect(apiGetBlob).toHaveBeenCalledWith('customer-portal/support/tickets/t-1/attachments/att-1');
    expect(downloaded).toBe(blob);
  });
});
