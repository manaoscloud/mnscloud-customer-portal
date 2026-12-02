import { PosSellersComponent, type PosSeller } from './pos-sellers.component';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import { groupByShop, PosPageComponent, type PosTerminal } from './pos-page.component';

const terminal = (uuid: string, shop: string, cashOpen = false): PosTerminal => ({
  terminalUUID: uuid,
  terminalName: `Caixa ${uuid}`,
  accountUUID: shop,
  accountName: `Loja ${shop}`,
  activated: cashOpen,
  deviceName: cashOpen ? 'Counter device' : null,
  devicePlatform: cashOpen ? 'web' : null,
  activeSellerName: cashOpen ? 'Maria' : null,
  cashOpen,
});

describe('POS portal page', () => {
  let calls: [string, string, unknown?][];
  let listFails: ApiError | null;
  let postFails: boolean;
  let postResult: unknown;

  beforeEach(() => {
    calls = [];
    listFails = null;
    postFails = false;
    postResult = {
      ActivationCode: 'ABCD-EFGH',
      ExpiresAt: '2026-11-30T15:15:00Z',
      TerminalUUID: 'T2',
    };
    const api = {
      get: async (url: string) => {
        calls.push(['GET', url]);
        if (listFails) throw listFails;
        if (url.includes('/sellers')) return { data: { items: [] } };
        if (url.includes('/employees')) return { data: { items: [{ employeeUUID: 'E1', employeeName: 'Employee' }] } };
        return {
          data: {
            items: [terminal('T1', 'A', true), terminal('T2', 'A'), terminal('T3', 'B')],
          },
        };
      },
      put: async (url: string, body: unknown) => {
        calls.push(['PUT', url, body]);
        if (postFails) throw new ApiError('private detail', 500);
        return { data: {} };
      },
      delete: async (url: string) => {
        calls.push(['DELETE', url]);
        if (postFails) throw new ApiError('private detail', 500);
        return { data: {} };
      },
      post: async (url: string, body: unknown) => {
        calls.push(['POST', url, body]);
        if (postFails) throw new ApiError('nope', 500);
        return { data: postResult };
      },
    };
    TestBed.configureTestingModule({
      imports: [
        PosPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [{ provide: ApiService, useValue: api }],
    });
  });

  it('groups terminals by shop', async () => {
    expect(
      groupByShop([terminal('T1', 'A'), terminal('T3', 'B'), terminal('T2', 'A')]).map(
        (s) => s.terminals.length,
      ),
    ).toEqual([2, 1]);
    const fixture = TestBed.createComponent(PosPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('article.shop').length).toBe(2);
    expect(el.querySelectorAll('.terminal').length).toBe(3);
    expect(el.querySelectorAll('.chip').length).toBe(1);
    expect(el.textContent).toContain('Counter device (web)');
    expect(el.textContent).toContain('Active seller: Maria');
    expect(el.textContent).toContain('No active seller');
    expect(el.querySelectorAll<HTMLButtonElement>('.terminal button')[0].disabled).toBe(true);
    expect(calls[0]).toEqual(['GET', 'customer-portal/pos/terminals']);
  });

  it('shows the empty state, not an error, when the portal has no POS access', async () => {
    listFails = new ApiError('x', 404, 'POS_PORTAL_UNAVAILABLE');
    const fixture = TestBed.createComponent(PosPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.error()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No point of sale available',
    );
  });

  it('shows the one-time activation response and clears it on dismissal', async () => {
    const fixture = TestBed.createComponent(PosPageComponent);
    await fixture.whenStable();
    await fixture.componentInstance.activate(terminal('T2', 'A'));
    fixture.detectChanges();
    expect(calls).toContainEqual(['POST', 'customer-portal/pos/terminals/T2/activation', {}]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('ABCD-EFGH');
    expect(el.textContent).toContain('Activate Caixa T2');
    expect(el.textContent).toContain('Expires:');
    el.querySelector<HTMLButtonElement>('.activation button')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.activation()).toBeNull();
    expect(el.textContent).not.toContain('ABCD-EFGH');
  });

  it('refuses already activated terminals and duplicate requests', async () => {
    const fixture = TestBed.createComponent(PosPageComponent);
    await fixture.whenStable();
    await fixture.componentInstance.activate(terminal('T1', 'A', true));
    const first = fixture.componentInstance.activate(terminal('T2', 'A'));
    await fixture.componentInstance.activate(terminal('T3', 'B'));
    await first;
    expect(calls.filter(([method]) => method === 'POST')).toHaveLength(1);
  });

  it('clears the previous code and reports activation failures without raw errors', async () => {
    const fixture = TestBed.createComponent(PosPageComponent);
    await fixture.whenStable();
    await fixture.componentInstance.activate(terminal('T2', 'A'));
    postFails = true;
    await fixture.componentInstance.activate(terminal('T3', 'B'));
    fixture.detectChanges();
    expect(fixture.componentInstance.activation()).toBeNull();
    expect(fixture.componentInstance.activating()).toBeNull();
    expect(fixture.componentInstance.activationError()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('nope');
  });

  it.each([
    null,
    {},
    { ActivationCode: 'ABCD-EFGH' },
    {
      ActivationCode: 'ABCD-EFGH',
      ExpiresAt: '2026-11-30T15:15:00Z',
      TerminalUUID: 'T3',
    },
  ])('rejects an incomplete or mismatched activation response', async (response) => {
    postResult = response;
    const fixture = TestBed.createComponent(PosPageComponent);
    await fixture.whenStable();
    await fixture.componentInstance.activate(terminal('T2', 'A'));
    expect(fixture.componentInstance.activationError()).toBe(true);
    expect(fixture.componentInstance.activation()).toBeNull();
  });

  it('reports unexpected list errors', async () => {
    listFails = new ApiError('private detail', 500);
    const fixture = TestBed.createComponent(PosPageComponent);
    await fixture.whenStable();
    expect(fixture.componentInstance.error()).toBe(true);
    expect(fixture.componentInstance.terminals()).toEqual([]);
  });

  it('confirms revocation only for activated terminals and reloads the list', async () => {
    const fixture = TestBed.createComponent(PosPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.terminal button'));
    const revoke = buttons.filter(b => b.textContent?.includes('Revoke device'));
    expect(revoke).toHaveLength(1);
    revoke[0].click();
    expect(calls.filter(([m]) => m === 'POST')).toHaveLength(0);
    await fixture.componentInstance.revokeDevice(terminal('T1', 'A', true));
    expect(calls).toContainEqual(['POST', 'customer-portal/pos/terminals/T1/revoke-device', {}]);
    expect(calls.filter(([m, url]) => m === 'GET' && url.endsWith('/terminals'))).toHaveLength(2);
    expect(fixture.componentInstance.revoked()).toBe(true);
    expect(fixture.componentInstance.revokeTarget()).toBeNull();
  });

  it('rejects duplicate revocations and reports failures without raw details', async () => {
    const fixture = TestBed.createComponent(PosPageComponent);
    await fixture.whenStable();
    postFails = true;
    const component = fixture.componentInstance;
    await component.revokeDevice(terminal('T2', 'A'));
    const first = component.revokeDevice(terminal('T1', 'A', true));
    await component.revokeDevice(terminal('T1', 'A', true));
    await first;
    expect(calls.filter(([m]) => m === 'POST')).toHaveLength(1);
    expect(component.revokeError()).toBe(true);
    expect(component.revoking()).toBeNull();
    expect(component.revoked()).toBe(false);
  });

  const seller: PosSeller = {
    sellerUUID: 'S1', accountUUID: 'A', accountName: 'Shop A', employeeUUID: 'E1',
    employeeName: 'Employee', code: '123', profile: 'cashier', maxDiscountPercent: 5,
    commissionPercent: 2, status: 1, hasPin: true, pinLocked: false, pinMustChange: true,
    lastSignInAt: null, revision: '1',
  };

  it('renders seller public fields and PIN state without private fields', async () => {
    const fixture = TestBed.createComponent(PosSellersComponent);
    await fixture.whenStable();
    fixture.componentInstance.sellers.set([{ ...seller, ...{ pinHash: 'PRIVATE_HASH', cpf: 'PRIVATE_DOCUMENT' } }]);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('123 — Employee');
    expect(text).toContain('Cashier');
    expect(text).toContain('PIN change required');
    expect(text).not.toContain('PRIVATE_HASH');
    expect(text).not.toContain('PRIVATE_DOCUMENT');
  });

  it('creates and updates sellers with only editable fields, scoped employees and revision', async () => {
    const fixture = TestBed.createComponent(PosSellersComponent);
    fixture.componentRef.setInput('shops', [{ accountUUID: 'A', accountName: 'Shop A', terminals: [] }]);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.startEdit();
    await fixture.whenStable();
    component.form!.employeeUUID = 'E1';
    component.form!.code = '123';
    await component.save();
    expect(calls).toContainEqual(['GET', 'customer-portal/pos/employees?accountUUID=A']);
    expect(calls).toContainEqual(['POST', 'customer-portal/pos/sellers', {
      accountUUID: 'A', employeeUUID: 'E1', code: '123', profile: 'seller',
      maxDiscountPercent: 0, commissionPercent: 0, status: 1, revision: undefined,
    }]);
    component.startEdit(seller);
    await fixture.whenStable();
    component.form!.status = 0;
    await component.save();
    const update = calls.find(([method]) => method === 'PUT')!;
    expect(update[1]).toBe('customer-portal/pos/sellers/S1');
    expect(update[2]).toMatchObject({ status: 0, revision: '1' });
    expect(update[2]).not.toHaveProperty('hasPin');
    expect(component.form).toBeNull();
  });

  it('clears employees when switching shop and refuses invalid or unrelated selections', async () => {
    const fixture = TestBed.createComponent(PosSellersComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.startEdit();
    component.changeShop('B & C');
    expect(component.form!.employeeUUID).toBe('');
    expect(component.employees()).toEqual([]);
    await fixture.whenStable();
    expect(calls).toContainEqual(['GET', 'customer-portal/pos/employees?accountUUID=B%20%26%20C']);
    component.form!.employeeUUID = 'FOREIGN';
    await component.save();
    component.form!.employeeUUID = 'E1';
    component.form!.commissionPercent = 101;
    await component.save();
    expect(calls.filter(([m]) => m === 'POST')).toHaveLength(0);
  });

  it('ignores employee responses for a previously selected shop', async () => {
    const fixture = TestBed.createComponent(PosSellersComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    let resolveFirst!: (value: unknown) => void;
    const api = TestBed.inject(ApiService);
    api.get = ((url: string) => url.includes('accountUUID=A')
      ? new Promise<unknown>(resolve => { resolveFirst = resolve; })
      : Promise.resolve({ data: { items: [{ employeeUUID: 'E2', employeeName: 'Second' }] } })) as typeof api.get;
    const first = component.loadEmployees('A');
    await component.loadEmployees('B');
    resolveFirst({ data: { items: [{ employeeUUID: 'E1', employeeName: 'First' }] } });
    await first;
    expect(component.employees().map(e => e.employeeUUID)).toEqual(['E2']);
  });

  it('requires confirmation for delete and PIN reset, displays PIN once and clears it', async () => {
    postResult = { Pin: '012345' };
    const fixture = TestBed.createComponent(PosSellersComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.requestAction('pin', seller);
    expect(calls.filter(([m]) => m === 'POST')).toHaveLength(0);
    const first = component.confirmAction();
    await component.confirmAction();
    await first;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(calls.filter(([m]) => m === 'POST')).toHaveLength(1);
    expect(calls).toContainEqual(['POST', 'customer-portal/pos/sellers/S1/pin', {}]);
    expect(el.textContent).toContain('012345');
    el.querySelector<HTMLButtonElement>('.pin button')!.click();
    fixture.detectChanges();
    expect(component.pin()).toBeNull();
    expect(el.textContent).not.toContain('012345');
    component.requestAction('delete', seller);
    expect(calls.filter(([m]) => m === 'DELETE')).toHaveLength(0);
    await component.confirmAction();
    expect(calls).toContainEqual(['DELETE', 'customer-portal/pos/sellers/S1']);
    expect(component.pending()).toBeNull();
  });

  it('clears previous PIN on failure and preserves failed edits for retry', async () => {
    const fixture = TestBed.createComponent(PosSellersComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.pin.set({ name: 'Employee', value: '012345' });
    component.requestAction('pin', seller);
    postResult = {};
    await component.confirmAction();
    expect(component.pin()).toBeNull();
    expect(component.error()).toBe(true);
    component.startEdit(seller);
    await fixture.whenStable();
    postFails = true;
    await component.save();
    expect(component.form).not.toBeNull();
    expect(component.busy()).toBe(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('private detail');
  });

});
