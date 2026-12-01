import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
  UrlTree,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import { routes } from '../../app.routes';
import { authGuard } from '../../core/auth/auth.guard';
import { ApiError } from '../../services/api.service';
import type { McpProposal } from './mcp-proposal.model';
import { McpProposalPageComponent } from './mcp-proposal-page.component';
import { McpProposalsService } from './mcp-proposals.service';

const PROPOSAL_UUID = '11111111-2222-4333-8444-555555555555';
const FUTURE_EXPIRES_AT = '2099-01-15T14:30:00.000Z';
const PAST_EXPIRES_AT = '2020-01-15T14:30:00.000Z';

const PENDING_PROPOSAL: McpProposal = {
  uuid: PROPOSAL_UUID,
  summary: 'Create a support ticket for link diagnostics',
  targetLabel: 'Fiber Circuit #104',
  operation: 'customer_portal.support.tickets.create',
  method: 'POST',
  path: '/customer-portal/support/tickets',
  body: { subject: 'Packet loss check', priority: 'normal' },
  status: 'proposed',
  expiresAt: FUTURE_EXPIRES_AT,
};

describe('McpProposalPageComponent', () => {
  let getProposal: ReturnType<typeof vi.fn>;
  let confirmProposal: ReturnType<typeof vi.fn>;
  let rejectProposal: ReturnType<typeof vi.fn>;
  let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function setup(initialUuid?: string) {
    getProposal = vi.fn().mockResolvedValue(PENDING_PROPOSAL);
    confirmProposal = vi.fn().mockResolvedValue({
      uuid: PROPOSAL_UUID,
      status: 'executed',
      resultMessage: 'Ticket created.',
    });
    rejectProposal = vi.fn().mockResolvedValue({
      uuid: PROPOSAL_UUID,
      status: 'rejected',
    });
    params$ = new BehaviorSubject(
      convertToParamMap(initialUuid === undefined ? {} : { uuid: initialUuid }),
    );

    TestBed.configureTestingModule({
      imports: [
        McpProposalPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        {
          provide: McpProposalsService,
          useValue: { getProposal, confirmProposal, rejectProposal },
        },
        { provide: ActivatedRoute, useValue: { paramMap: params$.asObservable() } },
      ],
    });
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('registers /mcp/proposals/:uuid behind authGuard with returnUrl preservation', () => {
    const portalShellRoute = routes.find((route) => route.path === '');
    expect(portalShellRoute?.canActivate).toContain(authGuard);
    expect(portalShellRoute?.canActivateChild).toContain(authGuard);
    const proposalRoute = portalShellRoute?.children?.find(
      (child) => child.path === 'mcp/proposals/:uuid',
    );
    expect(proposalRoute).toBeDefined();

    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const target = `/mcp/proposals/${PROPOSAL_UUID}`;
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as never, { url: target } as never),
    ) as UrlTree;

    expect(result).toBeInstanceOf(UrlTree);
    expect(result.queryParams['returnUrl']).toBe(target);
    expect(TestBed.inject(Router).serializeUrl(result)).toBe(
      `/auth/login?returnUrl=${encodeURIComponent(target)}`,
    );
  });

  it('renders all proposal details and confirmation controls for an active proposal', async () => {
    setup(PROPOSAL_UUID);

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getProposal).toHaveBeenCalledWith(PROPOSAL_UUID);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(PENDING_PROPOSAL.summary);
    expect(el.textContent).toContain(PENDING_PROPOSAL.targetLabel);
    expect(el.textContent).toContain(PENDING_PROPOSAL.operation);
    expect(el.textContent).toContain(PENDING_PROPOSAL.method);
    expect(el.textContent).toContain(PENDING_PROPOSAL.path);
    expect(el.textContent).toContain('Packet loss check');
    expect(el.textContent).toContain(en['mcpProposals.status.proposed']);
    expect(el.querySelector('input[type="password"]')).not.toBeNull();
    expect(el.querySelector('button[type="submit"]')).not.toBeNull();
    expect(el.textContent).toContain(en['mcpProposals.cancel']);
  });

  it('requires a password before submitting confirmation', async () => {
    setup(PROPOSAL_UUID);

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect(confirmProposal).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      en['mcpProposals.error.passwordRequired'],
    );
  });

  it('confirms with password, prevents duplicate submits, and transitions to executed state', async () => {
    setup(PROPOSAL_UUID);
    let resolveConfirm!: (value: { status: string; resultMessage: string }) => void;
    confirmProposal.mockReturnValue(
      new Promise((resolve) => {
        resolveConfirm = resolve;
      }),
    );

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.onPasswordChange('my-portal-password');
    const first = fixture.componentInstance.confirm();
    const second = fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect(confirmProposal).toHaveBeenCalledTimes(1);
    expect(confirmProposal).toHaveBeenCalledWith(PROPOSAL_UUID, 'my-portal-password');
    expect(fixture.componentInstance.submittingAction()).toBe('confirm');

    resolveConfirm({ status: 'executed', resultMessage: 'Ticket created.' });
    await Promise.all([first, second]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.password()).toBe('');
    expect(el.textContent).toContain(en['mcpProposals.status.executed']);
    expect(el.textContent).toContain(en['mcpProposals.state.executed']);
    expect(el.textContent).toContain('Ticket created.');
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });

  it('cancels a proposal via reject and hides confirmation controls', async () => {
    setup(PROPOSAL_UUID);

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    await fixture.componentInstance.reject();
    fixture.detectChanges();

    expect(rejectProposal).toHaveBeenCalledWith(PROPOSAL_UUID);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.status.rejected']);
    expect(el.textContent).toContain(en['mcpProposals.state.rejected']);
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });

  it('handles wrong password inline while keeping the proposal pending for retry', async () => {
    setup(PROPOSAL_UUID);
    confirmProposal.mockRejectedValueOnce(
      new ApiError('Incorrect password.', 401, 'MCP_REAUTH_REQUIRED'),
    );

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.onPasswordChange('wrong-pass');
    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.error.wrongPassword']);
    expect(fixture.componentInstance.isActionable()).toBe(true);
    expect(el.querySelector('input[type="password"]')).not.toBeNull();

    fixture.componentInstance.onPasswordChange('correct-pass');
    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect(confirmProposal).toHaveBeenLastCalledWith(PROPOSAL_UUID, 'correct-pass');
    expect(el.textContent).toContain(en['mcpProposals.state.executed']);
  });

  it('handles password lockout (429) cleanly', async () => {
    setup(PROPOSAL_UUID);
    confirmProposal.mockRejectedValueOnce(new ApiError('Too many attempts.', 429));

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.onPasswordChange('wrong-pass');
    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      en['mcpProposals.error.rateLimited'],
    );
    expect(fixture.componentInstance.isActionable()).toBe(true);
  });

  it('treats a proposed item whose expiresAt is in the past as expired without action controls', async () => {
    setup(PROPOSAL_UUID);
    getProposal.mockResolvedValue({ ...PENDING_PROPOSAL, expiresAt: PAST_EXPIRES_AT });

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.status.expired']);
    expect(el.textContent).toContain(en['mcpProposals.state.expired']);
    expect(el.querySelector('input[type="password"]')).toBeNull();
    expect(el.querySelector('button[type="submit"]')).toBeNull();
  });

  it('transitions cleanly to expired state when confirm returns 410 or MCP_PROPOSAL_EXPIRED', async () => {
    setup(PROPOSAL_UUID);
    confirmProposal.mockRejectedValueOnce(
      new ApiError('Proposal expired.', 410, 'MCP_PROPOSAL_EXPIRED'),
    );

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.onPasswordChange('my-pass');
    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.status.expired']);
    expect(el.textContent).toContain(en['mcpProposals.state.expired']);
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });

  it('shows terminal invalid error when uuid param is missing or API returns 404', async () => {
    setup(undefined);
    const missingFixture = TestBed.createComponent(McpProposalPageComponent);
    missingFixture.detectChanges();
    await missingFixture.whenStable();
    missingFixture.detectChanges();

    expect(getProposal).not.toHaveBeenCalled();
    expect((missingFixture.nativeElement as HTMLElement).textContent).toContain(
      en['mcpProposals.error.invalid'],
    );

    TestBed.resetTestingModule();
    setup('00000000-0000-4000-8000-000000000000');
    getProposal.mockRejectedValueOnce(new ApiError('Proposal not found.', 404, 'MCP_PROPOSAL_NOT_FOUND'));
    const notFoundFixture = TestBed.createComponent(McpProposalPageComponent);
    notFoundFixture.detectChanges();
    await notFoundFixture.whenStable();
    notFoundFixture.detectChanges();

    const el = notFoundFixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.error.invalid']);
    expect(el.querySelectorAll('button')).toHaveLength(0);
  });

  it('renders already-decided proposals read-only with no action controls', async () => {
    setup(PROPOSAL_UUID);
    getProposal.mockResolvedValue({
      ...PENDING_PROPOSAL,
      status: 'executed',
      expiresAt: PAST_EXPIRES_AT,
      resultMessage: 'Done.',
    });

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.status.executed']);
    expect(el.textContent).toContain(en['mcpProposals.state.executed']);
    expect(el.textContent).toContain('Done.');
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });

  it('handles 409 already-decided conflicts during confirmation cleanly', async () => {
    setup(PROPOSAL_UUID);
    confirmProposal.mockRejectedValueOnce(
      new ApiError('Proposal already decided.', 409, 'MCP_PROPOSAL_ALREADY_DECIDED'),
    );

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.onPasswordChange('my-pass');
    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.error.alreadyDecided']);
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });

  it('handles MCP_PROPOSAL_STALE conflict cleanly', async () => {
    setup(PROPOSAL_UUID);
    confirmProposal.mockRejectedValueOnce(
      new ApiError('Proposal is stale.', 409, 'MCP_PROPOSAL_STALE'),
    );

    const fixture = TestBed.createComponent(McpProposalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.onPasswordChange('my-pass');
    await fixture.componentInstance.confirm();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['mcpProposals.error.stale']);
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });
});
