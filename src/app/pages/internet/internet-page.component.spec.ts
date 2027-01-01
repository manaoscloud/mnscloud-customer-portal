import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { AuthService } from '../../core/auth/auth.service';
import { ApiError, ApiService } from '../../services/api.service';
import { InternetPageComponent } from './internet-page.component';
import { InternetService } from './internet.service';
import {
  AddressChangeRequestDialogComponent,
  ContactUpdateRequestDialogComponent,
} from './subscription-request-dialogs.component';
import { makeDiagnose } from './internet-diagnose.fixture';
import { makeUsage, makeUsageDayPoints } from './internet-usage.fixture';
import { SupportTicketDialogComponent } from '../support/support-ticket-dialog.component';
import {
  type CustomerPortalIspDiagnose,
  type CustomerPortalIspInvoice,
  type CustomerPortalIspSubscription,
  type CustomerPortalIspSubscriptionDetail,
  type CustomerPortalIspSubscriptionStatus,
  SpeedTestTimeoutError,
  addLocalDays,
  buildSuspensionRequestBody,
  calculateMbps,
  calculatePingMetrics,
  canManageSubscriptionRequests,
  canRequestSuspension,
  equipmentStateKey,
  formatLocalDateInput,
  formatZipMask,
  invoiceStatusKey,
  isSuspensionStartDateValid,
  isValidEmail,
  isValidStateCode,
  isValidZip,
  mapIspPortalErrorKey,
  mapSpeedTestErrorKey,
  normalizeNotice,
  normalizeSubscriptionStatus,
  noticeKindKey,
  speedComparisonPercent,
  speedLabel,
  trafficLabel,
  workOrderKindKey,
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

  it('maps equipment states and invoice statuses to i18n keys', () => {
    expect(equipmentStateKey('reserved')).toBe('internet.equipmentState.reserved');
    expect(equipmentStateKey('allocated')).toBe('internet.equipmentState.allocated');
    expect(equipmentStateKey('installed')).toBe('internet.equipmentState.installed');
    expect(equipmentStateKey('other')).toBe('internet.equipmentState.unknown');
    expect(equipmentStateKey(null)).toBe('internet.equipmentState.unknown');

    expect(invoiceStatusKey('open')).toBe('internet.invoiceStatus.open');
    expect(invoiceStatusKey('overdue')).toBe('internet.invoiceStatus.overdue');
    expect(invoiceStatusKey('paid')).toBe('internet.invoiceStatus.paid');
    expect(invoiceStatusKey('cancelled')).toBe('internet.invoiceStatus.cancelled');
    expect(invoiceStatusKey('other')).toBe('internet.invoiceStatus.unknown');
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
  let snackBarOpen: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn().mockImplementation((path: string) => {
      if (path.includes('/status')) {
        return Promise.resolve({ data: { status: STATUS } });
      }
      if (path.includes('/notices')) {
        return Promise.resolve({ data: { items: [] } });
      }
      if (path.includes('/invoices')) {
        return Promise.resolve({ data: { items: [], total: 0, limit: 12, offset: 0 } });
      }
      if (path.includes('/requests') || path.includes('/work-orders')) {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });
    apiPost = vi.fn().mockResolvedValue({ data: { result: { unlocked: 1 } } });
    snackBarOpen = vi.fn();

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
        {
          provide: MatSnackBar,
          useValue: { open: snackBarOpen },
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

  it('loads and renders subscription invoices on open with Pix, boleto, and pagination', async () => {
    const overdueInvoice: CustomerPortalIspInvoice = {
      invoiceUUID: 'inv-1',
      invoiceID: '5001',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      issueDate: '2026-11-01',
      dueDate: '2026-11-10',
      amount: 99.9,
      subscriptionAmount: 99.9,
      currency: 'BRL',
      status: 'overdue',
      contractID: 77,
      payment: {
        paymentUUID: 'pay-1',
        status: 'overdue',
        billingType: 'BOLETO',
        invoiceUrl: 'https://pay.example.test/invoice/1',
        reissueOption: 'available',
        paidAt: null,
        barcode: '23790000000000000000000000000000000000000000',
        digitableLine: '23793.38128 60000.000003 00000.000406 1 84340000009990',
        pixCopyPaste: '00020126580014br.gov.bcb.pix0136test-pix-payload',
        pixEncodedImage: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
        boletoUrl: 'https://pay.example.test/boleto/1',
      },
    };
    const paidInvoice: CustomerPortalIspInvoice = {
      invoiceUUID: 'inv-2',
      invoiceID: '5000',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      issueDate: '2026-10-01',
      dueDate: '2026-10-10',
      amount: 99.9,
      subscriptionAmount: 99.9,
      currency: 'BRL',
      status: 'paid',
      contractID: 77,
      payment: null,
    };

    apiGet.mockImplementation((path: string) => {
      if (path === 'customer-portal/isp/subscriptions/sub-1/invoices?limit=12&offset=0') {
        return Promise.resolve({
          data: { items: [overdueInvoice], total: 2, limit: 12, offset: 0 },
        });
      }
      if (path === 'customer-portal/isp/subscriptions/sub-1/invoices?limit=12&offset=1') {
        return Promise.resolve({
          data: { items: [paidInvoice], total: 2, limit: 12, offset: 1 },
        });
      }
      if (path.includes('/status')) return Promise.resolve({ data: { status: STATUS } });
      if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    const toggleBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.invoices-toggle',
    ) as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    toggleBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/invoices?limit=12&offset=0',
    );
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('#5001');
    expect(text).toContain(en['internet.invoiceStatus.overdue']);
    expect(text).toContain('00020126580014br.gov.bcb.pix0136test-pix-payload');
    expect(text).toContain('23793.38128 60000.000003 00000.000406 1 84340000009990');

    const qrImg = el.querySelector('.pix-qrcode-image') as HTMLImageElement;
    expect(qrImg?.getAttribute('src')).toBe(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
    );

    const links = Array.from(el.querySelectorAll('.invoice-actions a')) as HTMLAnchorElement[];
    expect(links.some((a) => a.href === 'https://pay.example.test/boleto/1')).toBe(true);
    expect(links.some((a) => a.href === 'https://pay.example.test/invoice/1')).toBe(true);
    expect(links.every((a) => a.target === '_blank' && a.rel === 'noopener')).toBe(true);

    // Load more
    const moreBtn = el.querySelector('.invoices-more button') as HTMLButtonElement;
    expect(moreBtn).toBeTruthy();
    moreBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/invoices?limit=12&offset=1',
    );
    expect(el.textContent).toContain('#5000');
    expect(el.textContent).toContain(en['internet.invoiceStatus.paid']);
  });

  it('copies Pix copy-and-paste to clipboard and shows toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.copyToClipboard('pix-code-123', 'internet.invoicePixLabel');

    expect(writeText).toHaveBeenCalledWith('pix-code-123');
    expect(snackBarOpen).toHaveBeenCalledWith(
      'internet.invoiceCopied',
      undefined,
      { duration: 3000 },
    );
  });

  it('calls second-copy endpoint and reloads invoices', async () => {
    const overdueInvoice: CustomerPortalIspInvoice = {
      invoiceUUID: 'inv-1',
      invoiceID: '5001',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      issueDate: '2026-11-01',
      dueDate: '2026-11-10',
      amount: 99.9,
      subscriptionAmount: 99.9,
      currency: 'BRL',
      status: 'overdue',
      contractID: 77,
      payment: {
        paymentUUID: 'pay-1',
        status: 'overdue',
        billingType: 'BOLETO',
        invoiceUrl: null,
        reissueOption: 'available',
        paidAt: null,
        barcode: null,
        digitableLine: null,
        pixCopyPaste: null,
        pixEncodedImage: null,
        boletoUrl: null,
      },
    };

    apiGet.mockImplementation((path: string) => {
      if (path.includes('/invoices')) {
        return Promise.resolve({
          data: { items: [overdueInvoice], total: 1, limit: 12, offset: 0 },
        });
      }
      if (path.includes('/status')) return Promise.resolve({ data: { status: STATUS } });
      if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
      return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    await component.loadInvoices('sub-1', 0, false);
    apiGet.mockClear();

    await component.reissueInvoice('sub-1', 'pay-1');

    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/financial/boletos/pay-1/second-copy',
      {},
    );
    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/invoices?limit=12&offset=0',
    );
    expect(snackBarOpen).toHaveBeenCalledWith(
      'internet.invoiceReissued',
      'common.ok',
      { duration: 6000 },
    );
  });

  it('shows overdue warning next to trust-unlock when dunningBlocked or overdueInvoices > 0 and opens Faturas', async () => {
    const overdueSub: CustomerPortalIspSubscription = {
      ...SUBSCRIPTION,
      dunningBlocked: 1,
      trustUnlockActive: 0,
      overdueInvoices: 2,
      openInvoices: 3,
    };
    apiGet.mockImplementation((path: string) => {
      if (path.includes('/invoices')) {
        return Promise.resolve({ data: { items: [], total: 0, limit: 12, offset: 0 } });
      }
      if (path.includes('/status')) return Promise.resolve({ data: { status: STATUS } });
      if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
      return Promise.resolve({ data: { items: [overdueSub] } });
    });

    const fixture = TestBed.createComponent(InternetPageComponent);
    const component = fixture.componentInstance;
    await component.load();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const warning = el.querySelector('.overdue-warning');
    expect(warning).toBeTruthy();
    expect(warning?.textContent).toContain('2');

    const openBtn = warning?.querySelector('button') as HTMLButtonElement;
    expect(openBtn).toBeTruthy();
    openBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.getInvoicesState('sub-1').open).toBe(true);
    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/isp/subscriptions/sub-1/invoices?limit=12&offset=0',
    );
  });

  it('renders an open ticket link per subscription targeting /support?new=1&subscription=<uuid>', async () => {
    const fixture = TestBed.createComponent(InternetPageComponent);
    await fixture.componentInstance.load();
    fixture.detectChanges();

    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('a'),
    ) as HTMLAnchorElement[];
    const ticketLink = links.find((a) =>
      a.textContent?.includes(en['internet.openTicketAction']),
    );
    expect(ticketLink).toBeTruthy();
    expect(ticketLink?.getAttribute('href')).toContain('/support?new=1&subscription=sub-1');
  });

  it('renders a talk to assistant link per subscription targeting /assistant?context=isp&subscription=<uuid>', async () => {
    const fixture = TestBed.createComponent(InternetPageComponent);
    await fixture.componentInstance.load();
    fixture.detectChanges();

    const assistantLink = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="talk-to-assistant-btn"]',
    ) as HTMLAnchorElement | null;
    expect(assistantLink).toBeTruthy();
    expect(assistantLink?.textContent).toContain(en['internet.talkToAssistantAction']);
    expect(assistantLink?.getAttribute('href')).toContain(
      '/assistant?context=isp&subscription=sub-1',
    );
  });

  describe('diagnose flow', () => {
    function mockDiagnoseApi(
      onDiagnose: () => Promise<{ data: CustomerPortalIspDiagnose }>,
    ): void {
      apiGet.mockImplementation((path: string) => {
        if (path.endsWith('/diagnose')) return onDiagnose();
        if (path.includes('/invoices')) {
          return Promise.resolve({ data: { items: [], total: 0, limit: 12, offset: 0 } });
        }
        if (path.includes('/status')) return Promise.resolve({ data: { status: STATUS } });
        if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
        return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
      });
    }

    async function openDiagnoseDialog(diag: CustomerPortalIspDiagnose) {
      mockDiagnoseApi(() => Promise.resolve({ data: diag }));
      const fixture = TestBed.createComponent(InternetPageComponent);
      await fixture.componentInstance.load();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="no-internet-btn"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      const dialogEl = el.querySelector('[data-testid="diagnose-dialog"]') as HTMLElement;
      return { fixture, el, dialogEl };
    }

    function findDialogButton(dialogEl: HTMLElement, label: string): HTMLButtonElement | undefined {
      return Array.from(dialogEl.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(label),
      ) as HTMLButtonElement | undefined;
    }

    it.each<{
      name: string;
      diag: CustomerPortalIspDiagnose;
      expectedTexts: string[];
      expectedButton?: string;
      absentButton?: string;
    }>([
      {
        name: 'normal',
        diag: makeDiagnose({ outcome: 'normal' }),
        expectedTexts: [
          en['internet.diagnose.outcomes.normal.title'],
          en['internet.diagnose.tips.checkCables'],
        ],
        expectedButton: en['internet.diagnose.actions.openTicketStillOffline'],
      },
      {
        name: 'offline',
        diag: makeDiagnose({
          outcome: 'offline',
          connection: { metricsAvailable: 1, isOnline: 0, lastObservedAt: '2026-12-15T08:00:00Z' },
        }),
        expectedTexts: [
          en['internet.diagnose.outcomes.offline.title'],
          en['internet.diagnose.tips.restartRouter'],
        ],
        expectedButton: en['internet.diagnose.actions.openTicket'],
      },
      {
        name: 'payment_pending',
        diag: makeDiagnose({
          outcome: 'payment_pending',
          payment: {
            blocked: 1,
            reduced: 0,
            openCharges: 2,
            overdueCharges: 1,
            oldestDueDate: '2026-12-01',
            billingBlockFrom: null,
          },
          trustUnlock: { active: 0, endsAt: null, available: 1 },
        }),
        expectedTexts: [en['internet.diagnose.outcomes.paymentPending.title'], '2'],
        expectedButton: en['internet.trustUnlockAction'],
      },
      {
        name: 'suspended customer_request',
        diag: makeDiagnose({
          outcome: 'suspended',
          suspension: {
            active: 1,
            kind: 'customer_request',
            startsAt: '2026-12-10T00:00:00Z',
            endsAt: '2026-12-20T00:00:00Z',
            holdUUID: 'hold-9',
            canEnd: 1,
          },
        }),
        expectedTexts: [en['internet.diagnose.outcomes.suspendedCustomer.title']],
        expectedButton: en['internet.endSuspensionAction'],
      },
      {
        name: 'suspended provider without ticket permission',
        diag: makeDiagnose({
          outcome: 'suspended',
          suspension: { active: 1, kind: 'provider', startsAt: null, endsAt: null, canEnd: 0 },
          canOpenTicket: 0,
        }),
        expectedTexts: [en['internet.diagnose.outcomes.suspendedProvider.title']],
        absentButton: en['internet.diagnose.actions.openTicket'],
      },
      {
        name: 'outage',
        diag: makeDiagnose({
          outcome: 'outage',
          outage: {
            active: 1,
            since: '2026-12-15T06:00:00Z',
            subject: 'Fiber cut in Centro',
            message: '<b>Repair</b> in progress',
          },
        }),
        expectedTexts: [
          en['internet.diagnose.outcomes.outage.title'],
          'Fiber cut in Centro',
          '<b>Repair</b> in progress',
        ],
      },
      {
        name: 'cancelled',
        diag: makeDiagnose({ outcome: 'cancelled', serviceState: 'cancelled' }),
        expectedTexts: [en['internet.diagnose.outcomes.cancelled.title']],
      },
    ])('renders $name outcome', async ({ diag, expectedTexts, expectedButton, absentButton }) => {
      const { dialogEl } = await openDiagnoseDialog(diag);

      for (const text of expectedTexts) {
        expect(dialogEl.textContent).toContain(text);
      }
      if (expectedButton) {
        expect(findDialogButton(dialogEl, expectedButton)).toBeTruthy();
      }
      if (absentButton) {
        expect(findDialogButton(dialogEl, absentButton)).toBeUndefined();
      }
      if (diag.outcome === 'outage') {
        expect(dialogEl.querySelector('.outage-message b')).toBeNull();
      }
    });

    it('retries diagnose after error and shows normal outcome', async () => {
      let diagnoseCalls = 0;
      mockDiagnoseApi(() => {
        diagnoseCalls += 1;
        if (diagnoseCalls === 1) {
          return Promise.reject(new ApiError('Server error', 500));
        }
        return Promise.resolve({ data: makeDiagnose({ outcome: 'normal' }) });
      });

      const fixture = TestBed.createComponent(InternetPageComponent);
      await fixture.componentInstance.load();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="no-internet-btn"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      const dialogEl = el.querySelector('[data-testid="diagnose-dialog"]') as HTMLElement;
      expect(dialogEl.textContent).toContain(en['internet.diagnose.error']);

      findDialogButton(dialogEl, en['internet.diagnose.retry'])?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(dialogEl.textContent).toContain(en['internet.diagnose.outcomes.normal.title']);
    });

    it('opens prefilled support ticket dialog from offline outcome', async () => {
      const dialog = TestBed.inject(MatDialog);
      const openSpy = vi.spyOn(dialog, 'open').mockReturnValue({
        afterClosed: () => of({ ticketUUID: 't-1', ticketID: 'SUP-001' }),
      } as never);

      const { dialogEl } = await openDiagnoseDialog(
        makeDiagnose({
          outcome: 'offline',
          connection: { metricsAvailable: 1, isOnline: 0, lastObservedAt: '2026-12-15T08:00:00Z' },
        }),
      );

      findDialogButton(dialogEl, en['internet.diagnose.actions.openTicket'])?.click();

      expect(openSpy).toHaveBeenCalledWith(
        SupportTicketDialogComponent,
        expect.objectContaining({
          data: {
            preselectedSubscriptionUUID: 'sub-1',
            initialSubject: en['internet.diagnose.ticketSubject'],
            initialDescription: en['internet.diagnose.ticketDescription.offline'],
          },
        }),
      );
    });

    it('triggers trust unlock action from payment_pending outcome', async () => {
      const { fixture, dialogEl } = await openDiagnoseDialog(
        makeDiagnose({
          outcome: 'payment_pending',
          trustUnlock: { active: 0, endsAt: null, available: 1 },
        }),
      );

      findDialogButton(dialogEl, en['internet.trustUnlockAction'])?.click();
      await fixture.whenStable();

      expect(apiPost).toHaveBeenCalledWith(
        'customer-portal/isp/subscriptions/sub-1/trust-unlock',
        expect.any(Object),
      );
    });

    it('opens end-suspension confirmation from suspended customer_request outcome', async () => {
      const { fixture, dialogEl } = await openDiagnoseDialog(
        makeDiagnose({
          outcome: 'suspended',
          suspension: {
            active: 1,
            kind: 'customer_request',
            startsAt: '2026-12-10T00:00:00Z',
            endsAt: '2026-12-20T00:00:00Z',
            holdUUID: 'hold-9',
            canEnd: 1,
          },
        }),
      );

      findDialogButton(dialogEl, en['internet.endSuspensionAction'])?.click();
      fixture.detectChanges();

      expect(fixture.componentInstance.endSuspensionTarget()?.suspension.holdUUID).toBe('hold-9');
    });

    it('renders talk to assistant link in diagnose modal only when outcome is not normal', async () => {
      const { dialogEl: normalDialog } = await openDiagnoseDialog(
        makeDiagnose({ outcome: 'normal' }),
      );
      expect(normalDialog.querySelector('[data-testid="diagnose-assistant-btn"]')).toBeNull();

      const { fixture, dialogEl: offlineDialog } = await openDiagnoseDialog(
        makeDiagnose({
          outcome: 'offline',
          connection: { metricsAvailable: 1, isOnline: 0, lastObservedAt: '2026-12-15T08:00:00Z' },
        }),
      );
      const btn = offlineDialog.querySelector(
        '[data-testid="diagnose-assistant-btn"]',
      ) as HTMLAnchorElement | null;
      expect(btn).toBeTruthy();
      expect(btn?.textContent).toContain(en['internet.talkToAssistantAction']);
      const href = btn?.getAttribute('href') ?? '';
      expect(href).toContain('/assistant?');
      expect(href).toContain('context=isp');
      expect(href).toContain('subscription=sub-1');
      expect(href).toContain(
        `message=${encodeURIComponent(en['internet.diagnose.assistantPrefill'])}`,
      );

      const router = TestBed.inject(Router);
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      btn?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.componentInstance.diagnoseTarget()).toBeNull();
    });
  });

  describe('usage history section', () => {
    function mockUsageApi(
      onUsage: (path: string) => Promise<{ data: ReturnType<typeof makeUsage> }>,
    ): void {
      apiGet.mockImplementation((path: string) => {
        if (path.includes('/usage')) return onUsage(path);
        if (path.includes('/invoices')) {
          return Promise.resolve({ data: { items: [], total: 0, limit: 12, offset: 0 } });
        }
        if (path.includes('/status')) return Promise.resolve({ data: { status: STATUS } });
        if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
        return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
      });
    }

    async function setupAndOpenUsage(
      onUsage: (path: string) => Promise<{ data: ReturnType<typeof makeUsage> }>,
    ) {
      mockUsageApi(onUsage);
      const fixture = TestBed.createComponent(InternetPageComponent);
      await fixture.componentInstance.load();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="usage-totals"]')).toBeNull();
      expect(apiGet).not.toHaveBeenCalledWith(expect.stringContaining('/usage'));

      (el.querySelector('[data-testid="usage-toggle"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();
      return { fixture, el };
    }

    it('is collapsed by default, loads monthly usage on open, and switches to daily view with month selector', async () => {
      const monthUsage = makeUsage();
      const dayUsage = makeUsage({
        granularity: 'day',
        month: '2026-12',
        estimated: 1,
        points: makeUsageDayPoints(),
      });
      const { fixture, el } = await setupAndOpenUsage((path) =>
        Promise.resolve({ data: path.includes('granularity=day') ? dayUsage : monthUsage }),
      );

      expect(apiGet).toHaveBeenCalledWith(
        'customer-portal/isp/subscriptions/sub-1/usage?granularity=month',
      );
      expect(el.querySelector('[data-testid="usage-totals"]')?.textContent).toContain(
        trafficLabel(monthUsage.totalDownloadBytes),
      );
      expect(el.querySelectorAll('g.bar-group').length).toBe(12);
      expect(el.querySelector('[data-testid="usage-estimate-note"]')).toBeNull();

      (el.querySelector('[data-testid="usage-granularity-day"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(apiGet).toHaveBeenCalledWith(
        'customer-portal/isp/subscriptions/sub-1/usage?granularity=day&month=2026-12',
      );
      const monthSelect = el.querySelector('[data-testid="usage-month-select"]') as HTMLSelectElement;
      expect(monthSelect).toBeTruthy();
      expect(monthSelect.options.length).toBe(12);
      expect(el.querySelectorAll('g.bar-group').length).toBe(3);
      expect(el.querySelector('[data-testid="usage-estimate-note"]')?.textContent).toContain(
        en['internet.usage.estimateNote'],
      );

      fixture.componentInstance.selectUsageMonth('sub-1', '2026-11');
      await fixture.whenStable();
      expect(apiGet).toHaveBeenCalledWith(
        'customer-portal/isp/subscriptions/sub-1/usage?granularity=day&month=2026-11',
      );
    });

    it('shows empty state when metricsAvailable is 0', async () => {
      const { el } = await setupAndOpenUsage(() =>
        Promise.resolve({
          data: makeUsage({ metricsAvailable: 0, points: [], totalDownloadBytes: 0, totalUploadBytes: 0 }),
        }),
      );

      expect(el.querySelector('[data-testid="usage-empty"]')?.textContent).toContain(
        en['internet.usage.empty'],
      );
      expect(el.querySelector('mcp-usage-chart')).toBeNull();
    });

    it('shows loading state and error state with retry', async () => {
      let rejectFirst!: (err: unknown) => void;
      let calls = 0;
      mockUsageApi(() => {
        calls += 1;
        if (calls === 1) {
          return new Promise((_, reject) => {
            rejectFirst = reject;
          });
        }
        return Promise.resolve({ data: makeUsage() });
      });

      const fixture = TestBed.createComponent(InternetPageComponent);
      await fixture.componentInstance.load();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="usage-toggle"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="usage-loading"]')).toBeTruthy();

      rejectFirst(new ApiError('Invalid ISP usage period', 400));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="usage-error"]')?.textContent).toContain(
        en['internet.errors.invalidUsagePeriod'],
      );

      (el.querySelector('[data-testid="usage-retry"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="usage-totals"]')).toBeTruthy();
      expect(el.querySelector('[data-testid="usage-error"]')).toBeNull();
    });
  });

  describe('Solicitações e ordens de serviço (S6)', () => {
    it('validates S6 model helpers and 409 error mapping', () => {
      expect(canManageSubscriptionRequests('CUSTOMER_OWNER')).toBe(true);
      expect(canManageSubscriptionRequests('CUSTOMER_ADMIN')).toBe(true);
      expect(canManageSubscriptionRequests('CUSTOMER_USER')).toBe(false);
      expect(canManageSubscriptionRequests(null)).toBe(false);

      expect(workOrderKindKey('INSTALLATION')).toBe('internet.workOrderKind.INSTALLATION');
      expect(workOrderKindKey('REPAIR')).toBe('internet.workOrderKind.REPAIR');
      expect(workOrderKindKey('REMOVAL')).toBe('internet.workOrderKind.REMOVAL');
      expect(workOrderKindKey('ADDRESS_CHANGE')).toBe('internet.workOrderKind.ADDRESS_CHANGE');

      expect(formatZipMask('01001000')).toBe('01001-000');
      expect(isValidZip('01001-000')).toBe(true);
      expect(isValidZip('01001')).toBe(false);
      expect(isValidStateCode('SP')).toBe(true);
      expect(isValidStateCode('S1')).toBe(false);
      expect(isValidEmail('user@example.com')).toBe(true);
      expect(isValidEmail('bad')).toBe(false);

      expect(mapIspPortalErrorKey(new ApiError('ISP request already pending', 409), 'x')).toBe(
        'internet.errors.requestAlreadyPending',
      );
      expect(mapIspPortalErrorKey(new ApiError('Conflict', 409), 'x')).toBe(
        'internet.errors.requestAlreadyPending',
      );
    });

    it('renders requests and work orders and gates action buttons to owner/admin', async () => {
      apiGet.mockImplementation((path: string) => {
        if (path.includes('/status')) return Promise.resolve({ data: { status: STATUS } });
        if (path.includes('/notices')) return Promise.resolve({ data: { items: [] } });
        if (path.includes('/requests')) {
          return Promise.resolve({
            data: {
              items: [
                {
                  requestUUID: 'req-1',
                  kind: 'address',
                  status: 'rejected',
                  protocolCode: '20261215-0010',
                  requested: { street: 'Rua Nova', number: '42', district: 'Centro', city: 'SP', state: 'SP', zip: '01001000' },
                  decisionNote: 'Área sem viabilidade',
                  dateCreated: '2026-12-15T10:00:00Z',
                  dateDecided: '2026-12-15T12:00:00Z',
                },
              ],
            },
          });
        }
        if (path.includes('/work-orders')) {
          return Promise.resolve({
            data: {
              items: [
                {
                  workOrderUUID: 'wo-1',
                  kind: 'ADDRESS_CHANGE',
                  status: 'OPEN',
                  scheduledAt: null,
                  dateCreated: '2026-12-15T10:00:00Z',
                },
                {
                  workOrderUUID: 'wo-2',
                  kind: 'INSTALLATION',
                  status: 'SCHEDULED',
                  scheduledAt: '2026-12-20T14:00:00Z',
                  dateCreated: '2026-12-14T10:00:00Z',
                },
              ],
            },
          });
        }
        return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
      });

      TestBed.overrideProvider(AuthService, {
        useValue: { user: () => ({ role: 'CUSTOMER_USER' }) },
      });
      const userFixture = TestBed.createComponent(InternetPageComponent);
      await userFixture.componentInstance.load();
      userFixture.detectChanges();

      const userEl = userFixture.nativeElement as HTMLElement;
      expect(userEl.querySelector('[data-testid="request-address-btn"]')).toBeNull();
      expect(userEl.querySelector('[data-testid="request-contact-btn"]')).toBeNull();
      expect(userEl.querySelector('[data-testid="requests-list"]')?.textContent).toContain(
        '20261215-0010',
      );
      expect(userEl.querySelector('[data-testid="requests-list"]')?.textContent).toContain(
        'Área sem viabilidade',
      );
      const woText = userEl.querySelector('[data-testid="work-orders-list"]')?.textContent ?? '';
      expect(woText).toContain(en['internet.workOrderKind.ADDRESS_CHANGE']);
      expect(woText).toContain(en['internet.workOrderKind.INSTALLATION']);
      expect(woText).toContain(en['internet.workOrders.notScheduled']);

      TestBed.resetTestingModule();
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
          { provide: ApiService, useValue: { get: apiGet, post: apiPost } },
          { provide: MatSnackBar, useValue: { open: snackBarOpen } },
          { provide: AuthService, useValue: { user: () => ({ role: 'CUSTOMER_OWNER' }) } },
        ],
      });
      const ownerFixture = TestBed.createComponent(InternetPageComponent);
      await ownerFixture.componentInstance.load();
      ownerFixture.detectChanges();
      const ownerEl = ownerFixture.nativeElement as HTMLElement;
      expect(ownerEl.querySelector('[data-testid="request-address-btn"]')).toBeTruthy();
      expect(ownerEl.querySelector('[data-testid="request-contact-btn"]')).toBeTruthy();
    });

    it('opens request dialogs, displays the created protocol code, and refreshes lists', async () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () =>
          of({
            requestUUID: 'req-9',
            kind: 'contact',
            status: 'pending',
            protocolCode: '20261215-0099',
            workOrderUUID: null,
            dateCreated: '2026-12-15T15:00:00Z',
          }),
      });

      TestBed.overrideProvider(AuthService, {
        useValue: { user: () => ({ role: 'CUSTOMER_ADMIN' }) },
      });
      TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });

      const fixture = TestBed.createComponent(InternetPageComponent);
      await fixture.componentInstance.load();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="request-address-btn"]') as HTMLButtonElement).click();
      expect(dialogOpen).toHaveBeenCalledWith(
        AddressChangeRequestDialogComponent,
        expect.objectContaining({
          data: { subscriptionUUID: 'sub-1', subscriptionID: 101 },
        }),
      );

      (el.querySelector('[data-testid="request-contact-btn"]') as HTMLButtonElement).click();
      expect(dialogOpen).toHaveBeenCalledWith(
        ContactUpdateRequestDialogComponent,
        expect.objectContaining({
          data: { subscriptionUUID: 'sub-1', subscriptionID: 101 },
        }),
      );

      fixture.detectChanges();
      expect(el.querySelector('[data-testid="request-success-banner"]')?.textContent).toContain(
        '20261215-0099',
      );
      expect(snackBarOpen).toHaveBeenCalled();
      expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/requests');
      expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/subscriptions/sub-1/work-orders');
    });

    it('shows the signup CTA for owners even when they have no subscriptions yet and hides it for plain users', async () => {
      apiGet.mockImplementation((endpoint: string) => {
        if (endpoint === 'customer-portal/isp/subscriptions') {
          return Promise.resolve({ data: { items: [] } });
        }
        if (endpoint === 'customer-portal/isp/signup/plans') {
          return Promise.resolve({ data: { items: [] } });
        }
        return Promise.resolve({ data: {} });
      });

      TestBed.overrideProvider(AuthService, {
        useValue: { user: () => ({ role: 'CUSTOMER_OWNER' }) },
      });

      const ownerFixture = TestBed.createComponent(InternetPageComponent);
      await ownerFixture.componentInstance.load();
      ownerFixture.detectChanges();

      const ownerEl = ownerFixture.nativeElement as HTMLElement;
      const openBtn = ownerEl.querySelector(
        '[data-testid="open-signup-wizard-btn"]',
      ) as HTMLButtonElement;
      expect(openBtn).not.toBeNull();
      expect(ownerEl.querySelector('[data-testid="empty-signup-wizard-btn"]')).not.toBeNull();

      openBtn.click();
      ownerFixture.detectChanges();
      expect(ownerEl.querySelector('mcp-isp-signup-wizard')).not.toBeNull();

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [
          InternetPageComponent,
          TranslocoTestingModule.forRoot({
            langs: { 'en-US': en },
            translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
            preloadLangs: true,
          }),
        ],
        providers: [
          provideRouter([]),
          { provide: ApiService, useValue: { get: apiGet, post: vi.fn() } },
          { provide: AuthService, useValue: { user: () => ({ role: 'CUSTOMER_USER' }) } },
        ],
      });
      const userFixture = TestBed.createComponent(InternetPageComponent);
      await userFixture.componentInstance.load();
      userFixture.detectChanges();
      const userEl = userFixture.nativeElement as HTMLElement;
      expect(userEl.querySelector('[data-testid="open-signup-wizard-btn"]')).toBeNull();
      expect(userEl.querySelector('[data-testid="empty-signup-wizard-btn"]')).toBeNull();
    });
  });

  describe('speed test card', () => {
    interface SpeedTestFixtureOptions {
      role?: string;
      overrideInternetService?: boolean;
      speedTestsResponse?: {
        downloadKbps: number;
        uploadKbps: number;
        items: Record<string, unknown>[];
      };
      internetServiceOverrides?: Partial<Record<keyof InternetService, unknown>>;
    }

    async function setupSpeedTestFixture(options: SpeedTestFixtureOptions = {}) {
      const {
        role = 'CUSTOMER_OWNER',
        overrideInternetService = true,
        speedTestsResponse = { items: [], downloadKbps: 500000, uploadKbps: 250000 },
        internetServiceOverrides = {},
      } = options;

      const speedTestApiGet = vi.fn().mockImplementation((endpoint: string) => {
        if (endpoint === 'customer-portal/isp/subscriptions') {
          return Promise.resolve({ data: { items: [SUBSCRIPTION] } });
        }
        if (endpoint === 'customer-portal/isp/subscriptions/sub-1/speed-tests') {
          return Promise.resolve({ data: speedTestsResponse });
        }
        return Promise.resolve({ data: { items: [] } });
      });

      const internetServiceMock = {
        diagnose: vi.fn(),
        usage: vi.fn(),
        listRequests: vi.fn().mockResolvedValue([]),
        createRequest: vi.fn(),
        listWorkOrders: vi.fn().mockResolvedValue([]),
        listSpeedTests: vi.fn().mockResolvedValue(speedTestsResponse),
        createSpeedTest: vi.fn(),
        speedTestPing: vi.fn().mockResolvedValue(undefined),
        speedTestDownload: vi.fn().mockResolvedValue({ bytes: 10485760 }),
        speedTestUpload: vi.fn().mockResolvedValue({ bytesReceived: 8388608, durationMs: 400 }),
        ...internetServiceOverrides,
      };

      TestBed.overrideProvider(ApiService, { useValue: { get: speedTestApiGet, post: vi.fn() } });
      TestBed.overrideProvider(AuthService, { useValue: { user: () => ({ role }) } });
      if (overrideInternetService) {
        TestBed.overrideProvider(InternetService, { useValue: internetServiceMock });
      }

      const fixture = TestBed.createComponent(InternetPageComponent);
      await fixture.componentInstance.load();
      fixture.detectChanges();

      return {
        fixture,
        el: fixture.nativeElement as HTMLElement,
        internetService: internetServiceMock,
      };
    }

    function rejectOnAbort<T>(signal?: AbortSignal): Promise<T> {
      return new Promise<T>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }

    it('calculates ping median, jitter, Mbps and comparison', () => {
      expect(calculatePingMetrics([10, 30, 20, 40, 25])).toEqual({
        latencyMs: 25,
        jitterMs: 16.3,
      });
      expect(calculateMbps(10_000_000, 1000)).toBe(80);
      expect(speedComparisonPercent(400, 500000)).toBe(80);
    });

    it.each([
      { err: new ApiError('raw internal stack', 403), expected: 'internet.errors.permissionDenied' },
      { err: new ApiError('raw body', 413), expected: 'internet.speedTest.errors.payloadTooLarge' },
      { err: new ApiError('Quota 60s', 429), expected: 'internet.speedTest.errors.quotaExceeded' },
      { err: new ApiError('Concurrent transfer', 409), expected: 'internet.speedTest.errors.concurrentTest' },
      { err: new SpeedTestTimeoutError(), expected: 'internet.speedTest.errors.timeout' },
      { err: new Error('unexpected SQL detail'), expected: 'internet.speedTest.errors.failed' },
    ])('maps speed test error to $expected safely', ({ err, expected }) => {
      expect(mapSpeedTestErrorKey(err)).toBe(expected);
    });

    it.each([
      { role: 'CUSTOMER_USER', canStart: false },
      { role: 'CUSTOMER_OWNER', canStart: true },
      { role: 'CUSTOMER_ADMIN', canStart: true },
    ])('renders history and start button=$canStart for $role', async ({ role, canStart }) => {
      const { el } = await setupSpeedTestFixture({
        role,
        overrideInternetService: false,
        speedTestsResponse: {
          downloadKbps: 500000,
          uploadKbps: 250000,
          items: [
            {
              speedTestUUID: 'st-hist-1',
              latencyMs: 11.2,
              jitterMs: 1.5,
              downloadMbps: 410.5,
              uploadMbps: 205.1,
              downloadBytes: 10485760,
              uploadBytes: 8388608,
              durationMs: 2400,
              planDownloadKbps: 500000,
              planUploadKbps: 250000,
              dateCreated: '2026-12-28T08:00:00Z',
            },
          ],
        },
      });

      const startBtn = el.querySelector('[data-testid="speed-test-start-btn"]');
      if (canStart) {
        expect(startBtn).not.toBeNull();
      } else {
        expect(startBtn).toBeNull();
      }
      expect(el.querySelector('[data-testid="speed-test-history-list"]')?.textContent).toContain(
        '410.5 Mbps',
      );
      expect(el.querySelector('[data-testid="speed-test-plan-speeds"]')?.textContent).toContain(
        '500 Mbps / 250 Mbps',
      );
    });

    it('runs 5 pings, download, upload, stores result and updates history', async () => {
      const createdRecord = {
        speedTestUUID: 'st-created',
        latencyMs: 12.0,
        jitterMs: 1.4,
        downloadMbps: 440.2,
        uploadMbps: 220.4,
        downloadBytes: 10485760,
        uploadBytes: 8388608,
        durationMs: 2200,
        planDownloadKbps: 500000,
        planUploadKbps: 250000,
        userAgent: null,
        dateCreated: '2026-12-28T09:00:00Z',
      };
      let historyItems: (typeof createdRecord)[] = [];
      const createSpeedTest = vi.fn().mockImplementation(async () => {
        historyItems = [createdRecord];
        return createdRecord;
      });
      const listSpeedTests = vi.fn().mockImplementation(async () => ({
        items: historyItems,
        downloadKbps: 500000,
        uploadKbps: 250000,
      }));

      const { fixture, el, internetService } = await setupSpeedTestFixture({
        role: 'CUSTOMER_ADMIN',
        internetServiceOverrides: { listSpeedTests, createSpeedTest },
      });

      await fixture.componentInstance.startSpeedTest(SUBSCRIPTION);
      fixture.detectChanges();

      expect(internetService.speedTestPing).toHaveBeenCalledTimes(5);
      expect(internetService.speedTestDownload).toHaveBeenCalledTimes(1);
      expect(internetService.speedTestUpload).toHaveBeenCalledTimes(1);
      expect(createSpeedTest).toHaveBeenCalledTimes(1);
      expect(el.querySelector('[data-testid="speed-test-latest-result"]')?.textContent).toContain(
        '440.2 Mbps',
      );
      expect(el.querySelector('[data-testid="speed-test-history-list"]')?.textContent).toContain(
        '220.4 Mbps',
      );
    });

    it('aborts in-flight speed test on cancel without saving a record', async () => {
      let capturedSignal: AbortSignal | undefined;
      const speedTestPing = vi.fn().mockImplementation((_uuid: string, signal?: AbortSignal) => {
        capturedSignal = signal;
        return rejectOnAbort<void>(signal);
      });

      const { fixture, el, internetService } = await setupSpeedTestFixture({
        internetServiceOverrides: {
          speedTestPing,
          speedTestDownload: vi.fn(),
          speedTestUpload: vi.fn(),
        },
      });

      const runPromise = fixture.componentInstance.startSpeedTest(SUBSCRIPTION);
      fixture.detectChanges();
      (el.querySelector('[data-testid="speed-test-cancel-btn"]') as HTMLButtonElement).click();
      await runPromise;
      fixture.detectChanges();

      expect(capturedSignal?.aborted).toBe(true);
      expect(internetService.createSpeedTest).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="speed-test-cancelled"]')).not.toBeNull();
    });

    it('aborts createSpeedTest when cancelled during saving phase', async () => {
      let createSignal: AbortSignal | undefined;
      const createSpeedTest = vi
        .fn()
        .mockImplementation((_uuid: string, _body: unknown, signal?: AbortSignal) => {
          createSignal = signal;
          return rejectOnAbort(signal);
        });

      const { fixture, el } = await setupSpeedTestFixture({
        internetServiceOverrides: { createSpeedTest },
      });

      const runPromise = fixture.componentInstance.startSpeedTest(SUBSCRIPTION);
      await vi.waitFor(() => expect(createSpeedTest).toHaveBeenCalledTimes(1));
      fixture.detectChanges();

      (el.querySelector('[data-testid="speed-test-cancel-btn"]') as HTMLButtonElement).click();
      await runPromise;
      fixture.detectChanges();

      expect(createSignal?.aborted).toBe(true);
      expect(el.querySelector('[data-testid="speed-test-cancelled"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="speed-test-latest-result"]')).toBeNull();
    });

    it('shows mapped error without raw payload when quota or concurrency fails', async () => {
      const { fixture, el } = await setupSpeedTestFixture({
        internetServiceOverrides: {
          speedTestPing: vi.fn().mockRejectedValue(new ApiError('raw sql error detail', 429)),
          speedTestDownload: vi.fn(),
          speedTestUpload: vi.fn(),
        },
      });

      await fixture.componentInstance.startSpeedTest(SUBSCRIPTION);
      fixture.detectChanges();

      const errText = el.querySelector('[data-testid="speed-test-error"]')?.textContent ?? '';
      expect(errText).toContain('Speed test limit reached');
      expect(errText).not.toContain('raw sql error detail');
    });
  });

  it('renders all six contextual help links with their expected slugs', async () => {
    const fixture = TestBed.createComponent(InternetPageComponent);
    await fixture.componentInstance.load();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const expectedSlugs = [
      'internet-status',
      'pay-invoice',
      'trust-unlock',
      'temporary-suspension',
      'cancel-subscription',
      'open-support-ticket',
    ];

    for (const slug of expectedSlugs) {
      const link = el.querySelector(`[data-testid="help-link-${slug}"]`) as HTMLAnchorElement | null;
      expect(link).not.toBeNull();
      expect(link?.getAttribute('href')).toBe(`/help/${slug}`);
      expect(link?.textContent).toContain(en['internet.helpAction']);
    }
  });
});
