import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import { InternetPageComponent } from './internet-page.component';
import {
  type CustomerPortalIspSubscription,
  type CustomerPortalIspSubscriptionDetail,
  type CustomerPortalIspSubscriptionStatus,
  addLocalDays,
  buildSuspensionRequestBody,
  canRequestSuspension,
  equipmentStateKey,
  formatLocalDateInput,
  isSuspensionStartDateValid,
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
  metricsAvailable: 1,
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
      canRequestSuspension(
        normalizeSubscriptionStatus({ ...STATUS, suspendEnabled: 0, suspendAvailable: 1 }),
      ),
    ).toBe(false);
    expect(
      canRequestSuspension(
        normalizeSubscriptionStatus({ ...STATUS, suspendEnabled: 1, suspendAvailable: 0 }),
      ),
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

  it('maps equipment states to i18n keys', () => {
    expect(equipmentStateKey('reserved')).toBe('internet.equipmentState.reserved');
    expect(equipmentStateKey('allocated')).toBe('internet.equipmentState.allocated');
    expect(equipmentStateKey('installed')).toBe('internet.equipmentState.installed');
    expect(equipmentStateKey('other')).toBe('internet.equipmentState.unknown');
    expect(equipmentStateKey(null)).toBe('internet.equipmentState.unknown');
  });

  it('builds suspension request payload with local midnight converted to ISO UTC and validates start date bounds', () => {
    expect(buildSuspensionRequestBody(15, '', '2026-12-06')).toEqual({ days: 15 });
    expect(buildSuspensionRequestBody(15, '   ', '2026-12-06')).toEqual({ days: 15 });
    expect(buildSuspensionRequestBody(15, '2026-12-06', '2026-12-06')).toEqual({ days: 15 });

    const expectedMid = new Date(2026, 11, 15).toISOString();
    expect(expectedMid).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(buildSuspensionRequestBody(30, '2026-12-15', '2026-12-06')).toEqual({
      startsAt: expectedMid,
      days: 30,
    });

    // Exact upper boundary: today + 30 days (2026-12-06 + 30 = 2027-01-05)
    const expectedMax = new Date(2027, 0, 5).toISOString();
    expect(isSuspensionStartDateValid('2027-01-05', '2026-12-06')).toBe(true);
    expect(buildSuspensionRequestBody(10, '2027-01-05', '2026-12-06')).toEqual({
      startsAt: expectedMax,
      days: 10,
    });

    // Rejects past dates, dates > today + 30 days, non-date strings, and invalid calendar dates
    expect(isSuspensionStartDateValid('2026-12-05', '2026-12-06')).toBe(false);
    expect(buildSuspensionRequestBody(15, '2026-12-05', '2026-12-06')).toBeNull();

    expect(isSuspensionStartDateValid('2027-01-06', '2026-12-06')).toBe(false);
    expect(buildSuspensionRequestBody(15, '2027-01-06', '2026-12-06')).toBeNull();

    expect(isSuspensionStartDateValid('not-a-date', '2026-12-06')).toBe(false);
    expect(buildSuspensionRequestBody(15, 'not-a-date', '2026-12-06')).toBeNull();

    expect(isSuspensionStartDateValid('2026-12-15T00:00:00Z', '2026-12-06')).toBe(false);
    expect(buildSuspensionRequestBody(15, '2026-12-15T00:00:00Z', '2026-12-06')).toBeNull();

    expect(isSuspensionStartDateValid('2026-02-30', '2026-02-10')).toBe(false);
    expect(buildSuspensionRequestBody(15, '2026-02-30', '2026-02-10')).toBeNull();
  });

  it('maps exact trimmed allowlisted API errors to i18n keys without substring matching or leaking raw text', () => {
    expect(
      mapIspPortalErrorKey(
        new ApiError('  ISP portal suspension is disabled  ', 403),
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
        new ApiError('Internet portal access is unavailable', 400),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.permissionDenied');
    expect(
      mapIspPortalErrorKey(
        new ApiError('Internet subscription not found or not published', 404),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.subscriptionNotFound');
    expect(
      mapIspPortalErrorKey(new ApiError('Forbidden', 403), 'internet.errors.suspensionFailed'),
    ).toBe('internet.errors.permissionDenied');
    // Must not match by substring
    expect(
      mapIspPortalErrorKey(
        new ApiError('Prefix: ISP portal suspension is disabled (details)', 400),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.suspensionFailed');
    expect(
      mapIspPortalErrorKey(
        new ApiError('Internal SQL trace: ISP subscription not found', 500),
        'internet.errors.suspensionFailed',
      ),
    ).toBe('internet.errors.suspensionFailed');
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

  it('shows measured status and traffic, or a not-measured state without fake numbers', async () => {
    const fixture = TestBed.createComponent(InternetPageComponent);
    await fixture.componentInstance.load();
    fixture.detectChanges();
    let text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['internet.online']);
    expect(text).toContain('40.0 GB');

    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({
          data: {
            status: {
              ...STATUS,
              metricsAvailable: 0,
              isOnline: null,
              sessionStartedAt: null,
              monthlyDownloadBytes: null,
              monthlyUploadBytes: null,
            },
          },
        });
      }
      if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });
    await fixture.componentInstance.load();
    fixture.detectChanges();
    text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['internet.statusNotMeasured']);
    expect(text).not.toContain(en['internet.offline']);
    expect(text).not.toContain('0 GB');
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
      {
        planUUID: planUUID2,
        name: 'Fibra 1 Giga Gamer',
        downloadKbps: 1000000,
        uploadKbps: 500000,
      },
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
    expect(component.changePlanSuccess()).toBe('internet.changePlanSuccessWithPlan');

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

    // Rejects invalid start dates (past, > 30 days ahead, non-date string) with client validation message and no request
    const yesterdayStr = formatLocalDateInput(addLocalDays(new Date(), -1));
    const tooFarStr = formatLocalDateInput(addLocalDays(new Date(), 31));
    component.onSuspendDaysInput('20');
    for (const invalidDate of [yesterdayStr, tooFarStr, 'not-a-date']) {
      component.onSuspendStartDateInput(invalidDate);
      expect(component.isSuspendStartDateValid()).toBe(false);
      await component.submitSuspend();
      fixture.detectChanges();
      expect(apiPost).not.toHaveBeenCalled();
      expect(component.actionErrorKey()).toBe('internet.errors.suspendStartDateInvalid');
      expect(compiled.textContent).toContain(
        'Enter a start date between today and the next 30 days.',
      );
    }

    // Valid future start date and days: sends local midnight converted to ISO UTC
    const futureDate = addLocalDays(new Date(), 4);
    const futureDateStr = formatLocalDateInput(futureDate);
    const expectedStartsAt = new Date(
      futureDate.getFullYear(),
      futureDate.getMonth(),
      futureDate.getDate(),
    ).toISOString();
    component.onSuspendStartDateInput(futureDateStr);
    component.onSuspendDaysInput('20');
    expect(component.isSuspendStartDateValid()).toBe(true);
    expect(component.isSuspendDaysValid()).toBe(true);

    await component.submitSuspend();

    expect(apiPost).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/suspension', {
      startsAt: expectedStartsAt,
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

  it('shows notices load error line instead of empty message when loadNotices fails', async () => {
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: STATUS } });
      }
      if (path.includes('/notices')) {
        return Promise.reject(new ApiError('Internal error', 500));
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.noticesError()['sub-1']).toBe(true);
    expect(compiled.textContent).toContain('Could not load notices.');
    expect(compiled.textContent).not.toContain('No notices recorded.');

    // Recovers when a subsequent load succeeds
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: STATUS } });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });
    await component.loadNotices('sub-1');
    fixture.detectChanges();

    expect(component.noticesError()['sub-1']).toBe(false);
    expect(compiled.textContent).toContain('No notices recorded.');
    expect(compiled.textContent).not.toContain('Could not load notices.');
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

    apiPost.mockRejectedValueOnce(new ApiError('Internet portal access is unavailable', 403));
    await component.submitSuspend();
    fixture.detectChanges();
    expect(component.actionErrorKey()).toBe('internet.errors.permissionDenied');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'You do not have permission to perform this action.',
    );

    apiPost.mockRejectedValueOnce(
      new ApiError('Internet subscription not found or not published', 404),
    );
    await component.submitSuspend();
    fixture.detectChanges();
    expect(component.actionErrorKey()).toBe('internet.errors.subscriptionNotFound');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Subscription not found.');
  });

  it('renders pending plan with formatted date and comodato equipment from fresh list load', async () => {
    const listSub: CustomerPortalIspSubscription = {
      ...SUBSCRIPTION,
      pendingPlanUUID: 'plan-2',
      pendingPlanName: 'Fibra 1 Giga',
      pendingPlanDate: '2026-12-20',
      equipments: [
        {
          serialNumber: 'SN-ONT-001',
          macAddress: 'AA:BB:CC:DD:EE:FF',
          gponSn: 'GPON12345678',
          state: 'installed',
          productName: 'ONT Wi-Fi 6 AX3000',
        },
      ],
    };

    apiGet.mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: STATUS } });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [listSub] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const text = compiled.textContent ?? '';
    expect(text).toContain('Fibra 1 Giga');
    expect(text).toContain(component.formatDate('2026-12-20'));
    expect(text).toContain('ONT Wi-Fi 6 AX3000');
    expect(text).toContain('SN-ONT-001');
    expect(text).toContain('AA:BB:CC:DD:EE:FF');
    expect(text).toContain('GPON12345678');
    expect(text).toContain(en['internet.equipmentState.installed']);
  });

  it('opens subscription details dialog, calls GET detail endpoint, and handles errors', async () => {
    const detailSub: CustomerPortalIspSubscriptionDetail = {
      ...SUBSCRIPTION,
      addressComplement: 'Apto 402',
      contractID: 9876,
      installationAddress: {
        street: 'Rua Principal',
        number: '100',
        complement: 'Apto 402',
        district: 'Centro',
        city: 'São Paulo',
        state: 'SP',
        zip: '01001-000',
        municipalityCode: '3550308',
      },
      equipments: [
        {
          serialNumber: 'SN-DET-01',
          macAddress: '11:22:33:44:55:66',
          gponSn: null,
          state: 'allocated',
          productName: 'Roteador Mesh',
        },
      ],
    };

    apiGet.mockImplementation((path: string) => {
      if (path === 'customer-portal/isp/subscriptions/sub-1') {
        return Promise.resolve({ data: { item: detailSub } });
      }
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: STATUS } });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    await component.openDetails(SUBSCRIPTION);
    fixture.detectChanges();

    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1');
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain(en['internet.detailDialogTitle']);
    expect(text).toContain('9876');
    expect(text).toContain('Apto 402');
    expect(text).toContain('Fibra 500M');
    expect(text).toContain('500 Mbps / 250 Mbps');
    expect(text).toContain('FTTH');
    expect(text).toContain('user101');
    expect(text).toContain('Roteador Mesh');
    expect(text).toContain('SN-DET-01');
    expect(text).toContain(en['internet.equipmentState.allocated']);

    // Error state on failed detail fetch
    apiGet.mockRejectedValueOnce(new ApiError('Not found', 404));
    await component.openDetails(SUBSCRIPTION);
    fixture.detectChanges();
    expect(component.detailError()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(en['internet.detailError']);
  });
});
