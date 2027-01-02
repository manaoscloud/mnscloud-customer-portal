import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import en from '../../../../public/i18n/en-US.json';
import { AuthService } from '../../core/auth/auth.service';
import { ApiError } from '../../services/api.service';
import { SupportService } from './support.service';
import { SupportPageComponent } from './support-page.component';
import { SupportTicketDialogComponent } from './support-ticket-dialog.component';
import { SupportTicketDetailComponent } from './support-ticket-detail.component';
import type { SupportTicketDetail, SupportTicketSummary } from './support.model';

const TICKET_SUMMARY: SupportTicketSummary = {
  ticketUUID: 't-1',
  ticketID: 'SUP-2026-0001',
  subject: 'Conexão instável',
  status: 'pending',
  typeName: 'Suporte Técnico',
  moduleCode: 'isp',
  subscriptionUUID: 'sub-1',
  subscriptionID: 101,
  openedAt: '2026-12-14T10:00:00Z',
  lastActivityAt: '2026-12-14T11:00:00Z',
  awaitingCustomer: true,
  priorityName: 'Alta',
  priorityColor: '#d92d20',
  slaResolutionDeadline: '2026-12-15T10:00:00Z',
  isMine: true,
};

const TICKET_DETAIL: SupportTicketDetail = {
  ...TICKET_SUMMARY,
  description: 'Quedas frequentes desde ontem.',
  closedAt: null,
  canReply: true,
  slaResponseDeadline: '2026-12-14T12:00:00Z',
  firstResponseAt: null,
  agentName: null,
  teamName: 'Suporte N1',
  canManageFollowers: true,
  followers: [{ portalUserUUID: 'u-2', name: 'Carlos' }],
  attachments: [
    {
      attachmentUUID: 'att-1',
      fileName: 'log.txt',
      contentType: 'text/plain',
      sizeBytes: 512,
      createdAt: '2026-12-14T10:30:00Z',
      byCustomer: true,
    },
  ],
  events: [
    {
      eventUUID: 'ev-1',
      type: 'reply',
      authorKind: 'agent',
      message: 'Pode reiniciar a ONU?',
      statusFrom: null,
      statusTo: null,
      createdAt: '2026-12-14T11:00:00Z',
    },
  ],
};

describe('SupportPageComponent', () => {
  let queryParams$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let supportMock: {
    listTickets: ReturnType<typeof vi.fn>;
    listTicketTypes: ReturnType<typeof vi.fn>;
    listInternetSubscriptions: ReturnType<typeof vi.fn>;
    createTicket: ReturnType<typeof vi.fn>;
    getTicket: ReturnType<typeof vi.fn>;
    replyTicket: ReturnType<typeof vi.fn>;
    closeTicket: ReturnType<typeof vi.fn>;
  };
  let dialogOpen: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queryParams$ = new BehaviorSubject(convertToParamMap({}));
    supportMock = {
      listTickets: vi.fn().mockResolvedValue({
        items: [TICKET_SUMMARY],
        total: 1,
        limit: 20,
        offset: 0,
        scope: 'mine',
        canListAll: false,
      }),
      listTicketTypes: vi.fn().mockResolvedValue([]),
      listInternetSubscriptions: vi.fn().mockResolvedValue([]),
      createTicket: vi.fn(),
      getTicket: vi.fn(),
      replyTicket: vi.fn(),
      closeTicket: vi.fn(),
    };
    dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => of(undefined) });

    TestBed.configureTestingModule({
      imports: [
        SupportPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: SupportService, useValue: supportMock },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams$.asObservable() } },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  });

  it('keeps the assistant tile and renders the ticket list with awaiting badge', async () => {
    const fixture = TestBed.createComponent(SupportPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['support.assistantTitle']);
    expect(text).toContain('SUP-2026-0001');
    expect(text).toContain('Conexão instável');
    expect(text).toContain(en['support.awaitingCustomer']);
  });

  it('reloads tickets when switching tabs', async () => {
    const fixture = TestBed.createComponent(SupportPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.onTabChange(2);
    await fixture.whenStable();

    expect(supportMock.listTickets).toHaveBeenCalledWith('open', 20, 0, 'mine');
    expect(supportMock.listTickets).toHaveBeenCalledWith('closed', 20, 0, 'mine');
  });

  it('shows scope toggle when canListAll is true and reloads with selected scope', async () => {
    supportMock.listTickets.mockResolvedValueOnce({
      items: [TICKET_SUMMARY],
      total: 1,
      limit: 20,
      offset: 0,
      scope: 'mine',
      canListAll: true,
    });
    const fixture = TestBed.createComponent(SupportPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['support.scope.mine']);
    expect(text).toContain(en['support.scope.company']);
    expect(text).toContain('Alta');

    fixture.componentInstance.onScopeChange('company');
    await fixture.whenStable();
    expect(supportMock.listTickets).toHaveBeenCalledWith('open', 20, 0, 'company');
  });

  it('opens the new ticket dialog when query params have new=1 and subscription', async () => {
    queryParams$.next(convertToParamMap({ new: '1', subscription: 'sub-1' }));
    const fixture = TestBed.createComponent(SupportPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(dialogOpen).toHaveBeenCalledWith(
      SupportTicketDialogComponent,
      expect.objectContaining({
        data: { preselectedSubscriptionUUID: 'sub-1' },
      }),
    );
  });

  it('shows permission denied message on 403 and translated message on 429', async () => {
    supportMock.listTickets.mockRejectedValueOnce(
      new ApiError('Support portal access is unavailable', 403),
    );
    const fixture = TestBed.createComponent(SupportPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    let text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['support.errors.permissionDenied']);

    supportMock.listTickets.mockRejectedValueOnce(new ApiError('Too many support tickets', 429));
    await fixture.componentInstance.loadTickets();
    fixture.detectChanges();
    text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['support.errors.tooManyTickets']);
  });
});

describe('SupportTicketDialogComponent', () => {
  it('loads types and subscriptions, preselects subscription, and handles 409 error', async () => {
    const close = vi.fn();
    const createTicket = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('Support ticket request key conflict', 409))
      .mockResolvedValueOnce(TICKET_DETAIL);

    TestBed.configureTestingModule({
      imports: [
        SupportTicketDialogComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
        }),
      ],
      providers: [
        {
          provide: SupportService,
          useValue: {
            listTicketTypes: vi
              .fn()
              .mockResolvedValue([{ typeUUID: 'type-1', name: 'Suporte', isDefault: true }]),
            listInternetSubscriptions: vi
              .fn()
              .mockResolvedValue([{ subscriptionUUID: 'sub-1', subscriptionID: 101, planName: 'Fibra' }]),
            createTicket,
          },
        },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { preselectedSubscriptionUUID: 'sub-1' } },
      ],
    });

    const fixture = TestBed.createComponent(SupportTicketDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    const comp = fixture.componentInstance;
    expect(comp.typeUUID).toBe('type-1');
    expect(comp.subscriptionUUID).toBe('sub-1');

    comp.subject = 'Sem internet';
    comp.description = 'Luz vermelha na ONU';
    await comp.submit();
    fixture.detectChanges();

    expect(comp.errorKey()).toBe('support.errors.requestKeyConflict');
    expect(close).not.toHaveBeenCalled();

    await comp.submit();
    expect(close).toHaveBeenCalledWith(TICKET_DETAIL);
  });
});

describe('SupportTicketDetailComponent', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let supportMock: {
    listTicketConversationMessages: ReturnType<typeof vi.fn>;
    getTicket: ReturnType<typeof vi.fn>;
    replyTicket: ReturnType<typeof vi.fn>;
    closeTicket: ReturnType<typeof vi.fn>;
    removeFollower: ReturnType<typeof vi.fn>;
    uploadAttachment: ReturnType<typeof vi.fn>;
    downloadAttachment: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ uuid: 't-1' }));
    supportMock = {
      getTicket: vi.fn().mockResolvedValue(TICKET_DETAIL),
      listTicketConversationMessages: vi.fn().mockResolvedValue({ items: [], nextBefore: null, limit: 50 }),
      replyTicket: vi.fn().mockResolvedValue({
        ...TICKET_DETAIL,
        status: 'open',
        awaitingCustomer: false,
      }),
      closeTicket: vi.fn().mockResolvedValue({
        ...TICKET_DETAIL,
        status: 'closed',
        canReply: false,
        closedAt: '2026-12-14T12:00:00Z',
      }),
      removeFollower: vi.fn().mockResolvedValue({
        left: false,
        detail: { ...TICKET_DETAIL, followers: [] },
      }),
      uploadAttachment: vi.fn(),
      downloadAttachment: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [
        SupportTicketDetailComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: SupportService, useValue: supportMock },
        { provide: AuthService, useValue: { user: () => ({ uuid: 'u-1' }) } },
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    });
  });

  it('renders detail, priority, agent fallback, followers and attachments', async () => {
    const fixture = TestBed.createComponent(SupportTicketDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('SUP-2026-0001');
    expect(text).toContain('Quedas frequentes desde ontem.');
    expect(text).toContain('Pode reiniciar a ONU?');
    expect(text).toContain('Alta');
    expect(text).toContain(en['support.detail.supportTeam']);
    expect(text).toContain('Suporte N1');
    expect(text).toContain('Carlos');
    expect(text).toContain('log.txt');

    await fixture.componentInstance.removeFollower({ portalUserUUID: 'u-2', name: 'Carlos' });
    expect(supportMock.removeFollower).toHaveBeenCalledWith('t-1', 'u-2');
    expect(fixture.componentInstance.ticket()?.followers).toEqual([]);

    fixture.componentInstance.replyMessage = 'Reiniciei agora';
    await fixture.componentInstance.submitReply();
    expect(supportMock.replyTicket).toHaveBeenCalledWith('t-1', 'Reiniciei agora');
    expect(fixture.componentInstance.replyMessage).toBe('');

    await fixture.componentInstance.confirmClose();
    fixture.detectChanges();
    expect(supportMock.closeTicket).toHaveBeenCalledWith('t-1');
    expect(fixture.componentInstance.ticket()?.canReply).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent ?? '').toContain(
      en['support.detail.closedNotice'],
    );
  });

  it('navigates back to support list when follower leaves a ticket they only followed', async () => {
    supportMock.getTicket.mockResolvedValueOnce({
      ...TICKET_DETAIL,
      isMine: false,
      canManageFollowers: false,
      followers: [{ portalUserUUID: 'u-1', name: 'Eu' }],
    });
    supportMock.removeFollower.mockResolvedValueOnce({ left: true, ticketUUID: 't-1' });
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(SupportTicketDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent ?? '').toContain(
      en['support.detail.leaveTicketAction'],
    );

    await fixture.componentInstance.leaveTicket();
    expect(supportMock.removeFollower).toHaveBeenCalledWith('t-1', 'u-1');
    expect(navigateSpy).toHaveBeenCalledWith(['/support']);
  });
});
