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
        return {
          data: {
            items: [terminal('T1', 'A', true), terminal('T2', 'A'), terminal('T3', 'B')],
          },
        };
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
    expect(calls[1]).toEqual(['POST', 'customer-portal/pos/terminals/T2/activation', {}]);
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
});
