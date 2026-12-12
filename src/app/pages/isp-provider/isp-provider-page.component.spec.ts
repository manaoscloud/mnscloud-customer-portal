import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import { IspProviderPageComponent } from './isp-provider-page.component';
import type { Account } from './isp-provider.model';

const BASE = 'customer-portal/isp/accounts';
const A: Account = { IanUUID: 'account-a', IanName: 'Example A', CanReadNetwork: 1,
  CanReadPlans: 1, CanWritePlans: 1, CanReadSubscribers: 1, CanWriteSubscribers: 1, CanReadUsage: 1 };
const B: Account = { ...A, IanUUID: 'account-b', IanName: 'Example B' };
const page = (items: unknown[], total = items.length) => ({ data: { items, total, limit: 25, offset: 0 } });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
describe('provider account page', () => {
  const get = vi.fn(); const post = vi.fn(); const put = vi.fn();
  const closed = new Subject<void>();
  const dialog = { close: vi.fn(), afterClosed: () => closed, disableClose: false };
  const open = vi.fn(() => dialog);
  beforeEach(() => {
    TestBed.resetTestingModule(); vi.clearAllMocks();
    get.mockImplementation((url: string) => {
      if (url.startsWith(`${BASE}?`)) return Promise.resolve(page([A, B]));
      if (url.endsWith('/summary')) return Promise.resolve({ data: { item: url.includes('account-b') ? B : A } });
      return Promise.resolve(page([]));
    });
    post.mockResolvedValue({ data: { item: {} } }); put.mockResolvedValue({ data: { item: {} } });
    TestBed.configureTestingModule({
      imports: [IspProviderPageComponent, TranslocoTestingModule.forRoot({ langs: { 'en-US': en },
        translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' }, preloadLangs: true })],
      providers: [{ provide: ApiService, useValue: { get, post, put } }],
    });
    // MatDialogModule (component imports) provides the real MatDialog; override it at every level.
    TestBed.overrideProvider(MatDialog, { useValue: { open } });
  });
  async function setup() {
    const fixture = TestBed.createComponent(IspProviderPageComponent);
    fixture.detectChanges(); await fixture.whenStable();
    return { fixture, component: fixture.componentInstance };
  }
  it('renders account summary and hides denied sections and writes', async () => {
    const { fixture, component } = await setup();
    get.mockResolvedValueOnce({ data: { item: { IanUUID: A.IanUUID, IanName: A.IanName,
      ContractStatus: 'suspended', IdentityComplete: 0, ActiveSubscriptionsCount: 7 } } });
    await component.selectAccount(A.IanUUID); fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Suspended'); expect(text).toContain('7');
    expect(text).not.toContain('Create'); expect(component.readable('network')).toBe(false);
    component.open(); expect(open).not.toHaveBeenCalled();
  });
  it('scopes every list to the selected account and sends server pagination and filters', async () => {
    const { component } = await setup();
    await component.selectAccount(A.IanUUID);
    await component.selectSection('subscriptions');
    component.search = 'Example & name'; component.filter = 'active';
    await component.loadRecords(25);
    expect(get).toHaveBeenLastCalledWith(`${BASE}/account-a/subscriptions?limit=25&offset=25&search=Example+%26+name&status=active`);
    expect(post).not.toHaveBeenCalled();
  });
  it('discards responses from an account selected earlier', async () => {
    const { component } = await setup();
    const old = deferred<unknown>(); get.mockReturnValueOnce(old.promise);
    const first = component.selectAccount(A.IanUUID);
    await component.selectAccount(B.IanUUID);
    old.resolve({ data: { item: A } }); await first;
    expect(component.account()?.IanUUID).toBe(B.IanUUID);
    expect(component.summary()?.['IanName']).toBe(B.IanName);
  });
  it('clears scoped data on an indistinguishable access refusal', async () => {
    const { component } = await setup();
    await component.selectAccount(A.IanUUID);
    get.mockRejectedValueOnce(new ApiError('private diagnostic', 404));
    await component.selectSection('network');
    expect(component.account()).toBeNull(); expect(component.rows()).toEqual([]);
    expect(component.summary()).toBeNull(); expect(component.loading()).toBe(false);
    expect(component.error()).toBe('ispProvider.accessChanged');
  });
  it.each(['activate', 'suspend', 'resume', 'cancel'] as const)('confirms %s with the selected subscription revision', async action => {
    const { component } = await setup();
    await component.selectAccount(A.IanUUID); await component.selectSection('subscriptions');
    const state = action === 'activate' ? 'pending' : action === 'resume' ? 'suspended' : 'active';
    component.open({ IsbUUID: 'subscription-a', IsbStatus: state, IsbRevision: 4, SubscriberName: 'Example subscriber' }, action);
    expect(open).toHaveBeenCalled(); expect(post).not.toHaveBeenCalled();
    await component.save({ reportValidity: () => true } as HTMLFormElement);
    expect(post).toHaveBeenCalledWith(`${BASE}/account-a/subscriptions/subscription-a/${action}`, expect.objectContaining({ revision: 4 }));
    expect(dialog.close).toHaveBeenCalled();
  });
  it('blocks duplicate submissions and preserves the form after a growth refusal', async () => {
    const { component } = await setup();
    await component.selectAccount(A.IanUUID); await component.selectSection('subscriptions');
    component.open({ IsbUUID: 'subscription-a', IsbStatus: 'pending', IsbRevision: 2 }, 'activate');
    const write = deferred<unknown>(); post.mockReturnValueOnce(write.promise);
    const form = { reportValidity: () => true } as HTMLFormElement;
    const saving = component.save(form); await component.save(form);
    expect(post).toHaveBeenCalledTimes(1);
    write.resolve({ data: { item: {} } }); await saving;
    component.open({ IsbUUID: 'subscription-b', IsbStatus: 'pending', IsbRevision: 1 }, 'activate');
    post.mockRejectedValueOnce(new ApiError('private diagnostic', 402));
    await component.save(form);
    expect(component.formError()).toBe('ispProvider.contractRequired');
    expect(component.original?.['IsbUUID']).toBe('subscription-b');
    expect(component.saving()).toBe(false);
  });
  it('creates and edits plans with scoped profiles and a revision only on edits', async () => {
    const { component } = await setup();
    await component.selectAccount(A.IanUUID); await component.selectSection('plans');
    get.mockImplementation((url: string) => Promise.resolve(url.includes('/profiles?') ?
      page([{ AapUUID: 'profile-a', AapName: 'Example profile' }]) : page([])));
    component.open(); await Promise.resolve();
    component.form = { name: 'Example plan', downloadKbps: 1000, uploadKbps: 1000,
      authenticationProfileUUID: 'profile-a', status: 1 };
    await component.save({ reportValidity: () => true } as HTMLFormElement);
    expect(post).toHaveBeenCalledWith(`${BASE}/account-a/plans`, expect.objectContaining({ name: 'Example plan', authenticationProfileUUID: 'profile-a' }));
    expect(post.mock.calls[0][1]).not.toHaveProperty('revision');
    component.open({ IpnUUID: 'plan-a', IpnRevision: 5, IpnName: 'Example plan',
      AuthenticationProfileAapUUID: 'profile-a', IpnDownloadKbps: 1000, IpnUploadKbps: 1000 });
    await Promise.resolve();
    await component.save({ reportValidity: () => true } as HTMLFormElement);
    expect(put).toHaveBeenCalledWith(`${BASE}/account-a/plans/plan-a`, expect.objectContaining({ revision: 5 }));
  });
  it('creates a subscriber with account-local lookup values and no scope override', async () => {
    const { component } = await setup();
    await component.selectAccount(A.IanUUID); await component.selectSection('subscriptions');
    get.mockImplementation((url: string) => Promise.resolve(url.includes('/customers?') ?
      page([{ RcuUUID: 'customer-a', RcuName: 'Example subscriber' }]) :
      page([{ IpnUUID: 'plan-a', IpnName: 'Example plan' }])));
    component.open(); await Promise.resolve();
    component.form = { customerUUID: 'customer-a', planUUID: 'plan-a', portalEnabled: 0, tenantUUID: 'ignored' };
    await component.save({ reportValidity: () => true } as HTMLFormElement);
    expect(post).toHaveBeenCalledWith(`${BASE}/account-a/subscriptions`, expect.objectContaining({ customerUUID: 'customer-a', planUUID: 'plan-a', portalEnabled: 0 }));
    expect(post.mock.calls[0][1]).not.toHaveProperty('tenantUUID');
  });
});
