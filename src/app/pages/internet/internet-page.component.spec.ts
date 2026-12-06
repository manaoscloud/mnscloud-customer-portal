import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import { InternetPageComponent } from './internet-page.component';
import {
  type CustomerPortalIspSubscription,
  type CustomerPortalIspSubscriptionStatus,
  buildSuspensionRequestBody,
  canRequestSuspension,
  mapIspPortalErrorKey,
  normalizeNotice,
  normalizeSubscriptionStatus,
  noticeKindKey,
  speedLabel,
  trafficLabel,
} from './internet.model';

const SUBSCRIPTION: CustomerPortalIspSubscription = {
  subscriptionUUID: 'sub-1',
  subscriptionID: 101,
  status: 'active',
  effectiveState: 'active',
  planName: 'Fibra 500M',
  downloadKbps: 500000,
  uploadKbps: 250000,
  technology: 'FTTH',
  framedIp: '100.64.10.20',
  accessUsername: 'user101',
  activationDate: '2026-01-01',
  cancellationDate: null,
  addressStreet: 'Rua Principal',
  addressNumber: '100',
  addressDistrict: 'Centro',
  addressCity: 'São Paulo',
  addressState: 'SP',
  addressZip: '01001-000',
  addressMunicipalityCode: '3550308',
  dunningBlocked: 0,
  trustUnlockActive: 0,
};

const STATUS: CustomerPortalIspSubscriptionStatus = {
  subscriptionUUID: 'sub-1',
  isOnline: 1,
  ipAddress: '100.64.10.20',
  username: 'user101',
  sessionStartedAt: '2026-11-25T10:00:00Z',
  monthlyDownloadBytes: 42949672960,
  monthlyUploadBytes: 10737418240,
};

describe('internet model', () => {
  it('formats speeds and traffic correctly', () => {
    expect(speedLabel(0)).toBe('0 Mbps');
    expect(speedLabel(500000)).toBe('500 Mbps');
    expect(speedLabel(1000000)).toBe('1.0 Gbps');
    expect(trafficLabel(0)).toBe('0 GB');
    expect(trafficLabel(42949672960)).toBe('40.0 GB');
  });

  it('normalizes PascalCase and camelCase status payloads and checks suspension eligibility', () => {
    const pascal = normalizeSubscriptionStatus({
      ...STATUS,
      SuspendEnabled: 1,
      SuspendMaxDays: 90,
      SuspendAvailable: 1,
      ActiveSuspension: null,
      BillingBlockFrom: '2026-12-20T00:00:00Z',
    });
    expect(pascal.suspendEnabled).toBe(1);
    expect(pascal.suspendMaxDays).toBe(90);
    expect(pascal.suspendAvailable).toBe(1);
    expect(pascal.billingBlockFrom).toBe('2026-12-20T00:00:00Z');
    expect(canRequestSuspension(pascal)).toBe(true);

    const withActive = normalizeSubscriptionStatus({
      ...STATUS,
      SuspendEnabled: 1,
      SuspendAvailable: 1,
      ActiveSuspension: {
        HoldUUID: 'hold-1',
        Protocol: 'BLQ-1111-2222-3333',
        StartsAt: '2026-12-06T00:00:00Z',
        EndsAt: '2026-12-21T00:00:00Z',
        State: 'active',
      },
    });
    expect(withActive.activeSuspension?.holdUUID).toBe('hold-1');
    expect(withActive.activeSuspension?.protocol).toBe('BLQ-1111-2222-3333');
    expect(canRequestSuspension(withActive)).toBe(false);

    expect(
      canRequestSuspension(normalizeSubscriptionStatus({ ...STATUS, suspendEnabled: 0, suspendAvailable: 1 })),
    ).toBe(false);
    expect(
      canRequestSuspension(normalizeSubscriptionStatus({ ...STATUS, suspendEnabled: 1, suspendAvailable: 0 })),
    ).toBe(false);
  });

  it('normalizes notices and maps notice kinds', () => {
    const notice = normalizeNotice(
      {
        NoticeUUID: 'not-1',
        Kind: 'billing_notice',
        Protocol: 'AVS-1234-5678-9012',
        SentAt: '2026-12-05T12:00:00Z',
      },
      0,
    );
    expect(notice).toEqual({
      noticeUUID: 'not-1',
      kind: 'billing_notice',
      protocol: 'AVS-1234-5678-9012',
      date: '2026-12-05T12:00:00Z',
      holdReason: null,
      startsAt: null,
      endsAt: null,
    });
    expect(noticeKindKey('billing_notice')).toBe('internet.noticeKind.billing_notice');
    expect(noticeKindKey('hold_started')).toBe('internet.noticeKind.hold_started');
    expect(noticeKindKey('hold_released')).toBe('internet.noticeKind.hold_released');
    expect(noticeKindKey('suspension_requested')).toBe('internet.noticeKind.suspension_requested');
    expect(noticeKindKey('something_else')).toBe('internet.noticeKind.unknown');
  });

  it('builds suspension request payload with optional future start date', () => {
    expect(buildSuspensionRequestBody(15, '', '2026-12-06')).toEqual({ days: 15 });
    expect(buildSuspensionRequestBody(15, '2026-12-06', '2026-12-06')).toEqual({ days: 15 });
    expect(buildSuspensionRequestBody(30, '2026-12-15', '2026-12-06')).toEqual({
      startsAt: '2026-12-15T00:00:00.000Z',
      days: 30,
    });
  });

  it('maps known suspension and trust-unlock API errors to i18n keys without leaking raw text', () => {
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP portal suspension is disabled', 403),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.portalSuspensionDisabled');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP portal suspension is not available', 409),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.portalSuspensionNotAvailable');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP customer suspension window is invalid', 400),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.suspensionWindowInvalid');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP hold is already closed', 409),
        'internet.errors.endSuspensionFailed',
      ),
    ).toBe('internet.errors.suspensionAlreadyClosed');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP trust unlock limit reached', 409),
        'internet.errors.trustUnlockFailed',
      ),
    ).toBe('internet.errors.trustUnlockLimitReached');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP trust unlock is disabled', 403),
        'internet.errors.trustUnlockFailed',
      ),
    ).toBe('internet.errors.trustUnlockDisabled');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP trust unlock requires a dunning block', 400),
        'internet.errors.trustUnlockFailed',
      ),
    ).toBe('internet.errors.trustUnlockRequiresDunning');
    expect(
      mapIspPortalErrorKey(
        new ApiError('ISP trust unlock is already active', 409),
        'internet.errors.trustUnlockFailed',
      ),
    ).toBe('internet.errors.trustUnlockAlreadyActive');
    expect(
      mapIspPortalErrorKey(
        new ApiError('Forbidden', 403),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.permissionDenied');
    expect(
      mapIspPortalErrorKey(
        new ApiError('Internal SQL trace should never appear', 500),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.suspensionFailed');
  });
});

describe('InternetPageComponent', () => {
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn().mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: STATUS } });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });
    apiPost = vi.fn().mockResolvedValue({ data: { result: { unlocked: 1 } } });

    TestBed.configureTestingModule({
      imports: [
        InternetPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: ApiService,
          useValue: { get: apiGet, post: apiPost },
        },
      ],
    });
  });

  it('loads subscriptions on mount', async () => {
    const fixture = TestBed.createComponent(InternetPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions');
    expect(fixture.componentInstance.subscriptions().length).toBe(1);
    expect(fixture.componentInstance.subscriptions()[0].planName).toBe('Fibra 500M');
  });

  it('triggers trust unlock when requested', async () => {
    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    const blockedSub = { ...SUBSCRIPTION, dunningBlocked: 1 };
    await component.unlock(blockedSub);

    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/trust-unlock',
      expect.any(Object),
    );
    expect(component.unlockSuccess()).toBe(true);
  });

  it('loads eligible plans from backend with distinct UUIDs, submits selection, renders pending plan, and forbids submit when no eligible plans exist', async () => {
    const subUUID = '11111111-1111-4111-8111-111111111111';
    const planUUID1 = '22222222-2222-4222-8222-222222222222';
    const planUUID2 = '33333333-3333-4333-8333-333333333333';

    const testSub: CustomerPortalIspSubscription = {
      ...SUBSCRIPTION,
      subscriptionUUID: subUUID,
    };

    const eligibleList = [
      { planUUID: planUUID1, name: 'Fibra 600M Turbo', downloadKbps: 600000, uploadKbps: 300000 },
      { planUUID: planUUID2, name: 'Fibra 1 Giga Gamer', downloadKbps: 1000000, uploadKbps: 500000 },
    ];

    apiGet.mockImplementation((path: string) => {
      if (path.includes('/eligible-plans')) {
        return Promise.resolve({ data: { items: eligibleList } });
      }
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: { ...STATUS, subscriptionUUID: subUUID } } });
      }
      return Promise.resolve({
        data: {
          items: [testSub],
        },
      });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();

    const sub = component.subscriptions()[0];
    expect(sub.subscriptionUUID).toBe(subUUID);

    // 1. Open change plan dialog: loads eligible plans from backend
    await component.openChangePlan(sub);
    expect(apiGet).toHaveBeenCalledWith(
      `customer-portal/isp/subscriptions/${subUUID}/eligible-plans`,
    );
    expect(component.eligiblePlans().length).toBe(2);
    expect(component.selectedPlanUUID()).toBe(planUUID1);

    // 2. Select distinct plan UUID
    component.selectedPlanUUID.set(planUUID2);
    component.changePlanNotes.set('Solicito upgrade para 1 Gbps');

    apiPost.mockImplementation(async () => {
      testSub.pendingPlanName = 'Fibra 1 Giga Gamer';
      testSub.pendingPlanUUID = planUUID2;
      testSub.pendingPlanDate = '2026-11-26';
      return {
        data: {
          item: {
            subscriptionUUID: subUUID,
            pendingPlanUUID: planUUID2,
            pendingPlanName: 'Fibra 1 Giga Gamer',
            pendingPlanDate: '2026-11-26',
          },
        },
      };
    });

    await component.submitChangePlan();

    // 3. Confirm URL carries subscription ID and body carries selected plan ID
    expect(apiPost).toHaveBeenCalledWith(
      `customer-portal/isp/subscriptions/${subUUID}/change-plan`,
      { planUUID: planUUID2, notes: 'Solicito upgrade para 1 Gbps' },
    );

    // 4. Confirm screen renders pending plan
    const updatedSub = component.subscriptions().find((s) => s.subscriptionUUID === subUUID);
    expect(updatedSub?.pendingPlanName).toBe('Fibra 1 Giga Gamer');
    expect(component.changePlanSuccess()).toContain('Fibra 1 Giga Gamer');

    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Fibra 1 Giga Gamer');

    // 5. When no eligible option exists, submission is forbidden
    apiPost.mockClear();
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/eligible-plans')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [testSub] } });
    });

    await component.openChangePlan(sub);
    expect(component.eligiblePlans().length).toBe(0);
    expect(component.selectedPlanUUID()).toBe('');

    fixture.detectChanges();
    // Direct submitChangePlan must early-return and not invoke apiPost
    await component.submitChangePlan();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('shows temporary suspension action when enabled and available, validates days, submits request, and displays protocol', async () => {
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({
          data: {
            status: {
              ...STATUS,
              SuspendEnabled: 1,
              SuspendMaxDays: 60,
              SuspendAvailable: 1,
              ActiveSuspension: null,
              BillingBlockFrom: null,
            },
          },
        });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });
    apiPost.mockResolvedValue({
      data: {
        item: {
          HoldUUID: 'hold-99',
          Protocol: 'BLQ-1234-5678-9999',
          StartsAt: '2026-12-10T00:00:00Z',
          EndsAt: '2026-12-30T00:00:00Z',
          State: 'scheduled',
        },
      },
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Temporarily suspend');

    component.openSuspend(SUBSCRIPTION);
    fixture.detectChanges();
    expect(compiled.textContent).toContain(
      'The service remains suspended during the period; billing follows your contract rules',
    );

    // Rejects days outside 1..SuspendMaxDays
    component.onSuspendDaysInput('0');
    expect(component.isSuspendDaysValid()).toBe(false);
    await component.submitSuspend();
    expect(apiPost).not.toHaveBeenCalled();

    component.onSuspendDaysInput('61');
    expect(component.isSuspendDaysValid()).toBe(false);
    await component.submitSuspend();
    expect(apiPost).not.toHaveBeenCalled();

    // Valid future start date and days
    component.suspendStartDate.set('2026-12-10');
    component.onSuspendDaysInput('20');
    expect(component.isSuspendDaysValid()).toBe(true);

    await component.submitSuspend();

    expect(apiPost).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/suspension', {
      startsAt: '2026-12-10T00:00:00.000Z',
      days: 20,
    });
    expect(component.suspensionResult()?.protocol).toBe('BLQ-1234-5678-9999');

    fixture.detectChanges();
    expect(compiled.textContent).toContain('BLQ-1234-5678-9999');
  });

  it('renders active suspension card and ends suspension after confirmation', async () => {
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({
          data: {
            status: {
              ...STATUS,
              SuspendEnabled: 1,
              SuspendMaxDays: 120,
              SuspendAvailable: 0,
              ActiveSuspension: {
                HoldUUID: 'hold-42',
                Protocol: 'BLQ-4242-0000-1111',
                StartsAt: '2026-12-06T00:00:00Z',
                EndsAt: '2026-12-26T00:00:00Z',
                State: 'active',
              },
            },
          },
        });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });
    apiPost.mockResolvedValue({ data: { ok: true } });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('BLQ-4242-0000-1111');
    expect(compiled.textContent).toContain('End suspension');
    expect(compiled.textContent).not.toContain('Temporarily suspend');

    const active = component.statuses()['sub-1']?.activeSuspension!;
    component.openEndSuspension(SUBSCRIPTION, active);
    fixture.detectChanges();
    expect(compiled.textContent).toContain('End temporary suspension');

    await component.confirmEndSuspension();

    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/suspension/hold-42/end',
      {},
    );
    expect(component.endSuspensionSuccess()).toBe(true);
  });

  it('renders billing block banner and notices section', async () => {
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({
          data: {
            status: {
              ...STATUS,
              BillingBlockFrom: '2026-12-20T00:00:00Z',
            },
          },
        });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({
          data: {
            items: [
              {
                noticeUUID: 'n-1',
                kind: 'billing_notice',
                protocol: 'AVS-1000-2000-3000',
                date: '2026-12-05T10:00:00Z',
              },
              {
                noticeUUID: 'n-2',
                kind: 'suspension_requested',
                protocol: 'BLQ-9000-8000-7000',
                date: '2026-12-06T12:00:00Z',
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    await fixture.componentInstance.load();
    fixture.detectChanges();

    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/notices?limit=20&offset=0',
    );
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Payment overdue: service may be suspended starting on');
    expect(compiled.textContent).toContain('Notices');
    expect(compiled.textContent).toContain('Billing notice');
    expect(compiled.textContent).toContain('AVS-1000-2000-3000');
    expect(compiled.textContent).toContain('Suspension requested');
    expect(compiled.textContent).toContain('BLQ-9000-8000-7000');
  });

  it('shows mapped translated errors for suspension and trust unlock failures', async () => {
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({
          data: {
            status: {
              ...STATUS,
              SuspendEnabled: 1,
              SuspendMaxDays: 120,
              SuspendAvailable: 1,
            },
          },
        });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [{ ...SUBSCRIPTION, dunningBlocked: 1 }] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    apiPost.mockRejectedValueOnce(new ApiError('ISP trust unlock limit reached', 409));
    await component.unlock({ ...SUBSCRIPTION, dunningBlocked: 1 });
    fixture.detectChanges();
    expect(component.actionErrorKey()).toBe('internet.errors.trustUnlockLimitReached');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'You have reached the trust unlock limit for the last 30 days.',
    );

    component.openSuspend(SUBSCRIPTION);
    component.onSuspendDaysInput('15');
    apiPost.mockRejectedValueOnce(new ApiError('ISP portal suspension is not available', 409));
    await component.submitSuspend();
    fixture.detectChanges();
    expect(component.actionErrorKey()).toBe('internet.errors.portalSuspensionNotAvailable');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Temporary suspension is not currently available for this subscription.',
    );
  });
});
