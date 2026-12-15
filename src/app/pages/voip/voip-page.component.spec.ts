import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import { VoipPageComponent } from './voip-page.component';

describe('VoipPageComponent', () => {
  let apiGet: ReturnType<typeof vi.fn>;

  type ApiResponse = { data: unknown };
  type ApiOverrides = Partial<
    Record<'accounts' | 'extensions' | 'cdrs' | 'numbers' | 'portability-orders', ApiResponse | ApiError>
  >;

  const unavailable = () => new ApiError('Unavailable', 404, 'VOIP_PABX_PORTAL_UNAVAILABLE');

  function mockApiGet(overrides: ApiOverrides = {}) {
    const responses: Record<string, ApiResponse | ApiError> = {
      accounts: {
        data: {
          items: [
            {
              VpaUUID: 'acc-1',
              VpaName: 'PABX Head Office',
              VpaKind: 'customer',
              VpaNotes: null,
              ExtensionsCount: 5,
              TrunksCount: 1,
              QueuesCount: 2,
              CreatedAt: '2026-11-05T00:00:00Z',
            },
          ],
        },
      },
      extensions: {
        data: {
          items: [
            {
              VpeUUID: 'ext-1',
              VpeExtension: '1000',
              VpeName: 'Alice',
              VpeKind: 'sip',
              VpeStatus: 1,
              VpeCallerIdExternal: '+5511999990001',
              VpeCallerIdInternal: '1000',
            },
          ],
        },
      },
      cdrs: {
        data: {
          items: [
            {
              VcdUUID: 'cdr-1',
              VcdDirection: 'inbound',
              VcdSource: '11988887777',
              VcdDestination: '1000',
              VcdDurationSeconds: 45,
              VcdBillsec: 42,
              VcdDisposition: 'ANSWERED',
              VcdStartTime: '2026-11-05T12:00:00Z',
              VcdEndTime: '2026-11-05T12:00:45Z',
            },
          ],
        },
      },
      numbers: {
        data: {
          items: [
            {
              VddUUID: 'did-1',
              VddNumber: '+551140028922',
              Available: 1,
              AccountUUID: 'acc-1',
              AccountName: 'PABX Head Office',
              RouteType: 'extension',
              RouteTargetName: '1000 Alice',
            },
            {
              VddUUID: 'did-2',
              VddNumber: '+551140028923',
              Available: 0,
              AccountUUID: null,
              AccountName: null,
              RouteType: null,
              RouteTargetName: null,
            },
          ],
        },
      },
      'portability-orders': {
        data: {
          items: [
            {
              VpoUUID: 'po-1',
              VpoID: 'PO-2026-001',
              VpoDirection: 'port_in',
              VpoStatus: 'scheduled',
              VpoRequestedAt: '2026-12-01T10:00:00Z',
              VpoScheduledWindowStartAt: '2026-12-15T14:00:00Z',
              VpoScheduledWindowEndAt: '2026-12-15T16:00:00Z',
              VpoCompletedAt: null,
              Numbers: [{ VpiNumber: '+551130001000', VpiStatus: 'scheduled' }],
            },
          ],
        },
      },
      ...overrides,
    };

    apiGet.mockImplementation((path: string) => {
      const key = Object.keys(responses).find((candidate) =>
        path.includes(`customer-portal/voip/${candidate}`)
      );
      const response = key ? responses[key] : { data: {} };
      return response instanceof ApiError ? Promise.reject(response) : Promise.resolve(response);
    });
  }

  async function settle(fixture: ComponentFixture<VoipPageComponent>) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  async function createFixture(overrides: ApiOverrides = {}) {
    mockApiGet(overrides);
    const fixture = TestBed.createComponent(VoipPageComponent);
    fixture.detectChanges();
    await settle(fixture);
    return fixture;
  }

  beforeEach(() => {
    apiGet = vi.fn();

    TestBed.configureTestingModule({
      imports: [
        VoipPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [{ provide: ApiService, useValue: { get: apiGet } }],
    });
  });

  it('loads accounts and extensions on initialization', async () => {
    const fixture = await createFixture();
    const comp = fixture.componentInstance;
    await comp.loadAccounts();
    fixture.detectChanges();

    expect(comp.accounts().length).toBe(1);
    expect(comp.selectedAccount()?.VpaName).toBe('PABX Head Office');
    expect(comp.extensions().length).toBe(1);
    expect(comp.extensions()[0].VpeExtension).toBe('1000');
  });

  it('switches to CDRs tab and loads call records', async () => {
    const fixture = await createFixture();

    const comp = fixture.componentInstance;
    comp.setTab('cdrs');
    await settle(fixture);

    expect(comp.activeTab()).toBe('cdrs');
    expect(comp.cdrs().length).toBe(1);
    expect(comp.cdrs()[0].VcdSource).toBe('11988887777');
  });

  it('switches to Numbers tab and renders assigned numbers and destinations', async () => {
    const fixture = await createFixture();

    const comp = fixture.componentInstance;
    comp.setTab('numbers');
    await settle(fixture);

    const text = fixture.nativeElement.textContent as string;
    expect(comp.activeTab()).toBe('numbers');
    expect(comp.numbers().length).toBe(2);
    expect(text).toContain('+551140028922');
    expect(text).toContain('Active');
    expect(text).toContain('PABX Head Office');
    expect(text).toContain('Extension');
    expect(text).toContain('1000 Alice');
    expect(text).toContain('+551140028923');
    expect(text).toContain('Suspended');
    expect(text).toContain('No destination configured');
  });

  it('switches to Portability tab and renders portability orders', async () => {
    const fixture = await createFixture();

    const comp = fixture.componentInstance;
    comp.setTab('portability');
    await settle(fixture);

    const text = fixture.nativeElement.textContent as string;
    expect(comp.activeTab()).toBe('portability');
    expect(comp.portabilityOrders().length).toBe(1);
    expect(text).toContain('PO-2026-001');
    expect(text).toContain('Inbound');
    expect(text).toContain('Scheduled');
    expect(text).toContain('+551130001000');
  });

  it('hides the Portability tab when its request returns 404', async () => {
    const fixture = await createFixture({
      extensions: { data: { items: [] } },
      'portability-orders': unavailable(),
      numbers: { data: { items: [] } },
    });

    const comp = fixture.componentInstance;
    expect(comp.numbersForbidden()).toBe(false);
    expect(comp.portabilityForbidden()).toBe(true);
    const tabsText = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'))
      .map((el) => (el as HTMLElement).textContent ?? '')
      .join(' ');
    expect(tabsText).toContain('Numbers');
    expect(tabsText).not.toContain('Portability');
  });

  it('shows the Numbers tab when accounts returns unavailable and numbers are present', async () => {
    const fixture = await createFixture({
      accounts: unavailable(),
      numbers: {
        data: {
          items: [{
            VddUUID: 'did-1',
            VddNumber: '+551140028922',
            Available: 1,
            AccountUUID: null,
            AccountName: null,
            RouteType: null,
            RouteTargetName: null,
          }],
        },
      },
      'portability-orders': { data: { items: [] } },
    });

    const comp = fixture.componentInstance;
    expect(comp.accounts().length).toBe(0);
    expect(comp.activeTab()).toBe('numbers');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('+551140028922');
    expect(text).not.toContain('No active or published PABX accounts found for your company.');
    const tabsText = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'))
      .map((el) => (el as HTMLElement).textContent ?? '')
      .join(' ');
    expect(tabsText).not.toContain('Extensions');
    expect(tabsText).not.toContain('Calls');
    expect(tabsText).toContain('Numbers');
    expect(tabsText).toContain('Portability');
  });

  it('hides the Calls tab when cdrs returns 404 VOIP_PABX_PORTAL_UNAVAILABLE', async () => {
    const fixture = await createFixture({
      extensions: { data: { items: [] } },
      cdrs: unavailable(),
      numbers: { data: { items: [] } },
      'portability-orders': { data: { items: [] } },
    });

    const comp = fixture.componentInstance;
    expect(comp.error()).toBe(false);
    expect(comp.cdrsForbidden()).toBe(true);
    expect(comp.activeTab()).toBe('extensions');
    const tabsText = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'))
      .map((el) => (el as HTMLElement).textContent ?? '')
      .join(' ');
    expect(tabsText).toContain('Extensions');
    expect(tabsText).not.toContain('Calls');

    comp.setTab('cdrs');
    await settle(fixture);
    expect(comp.activeTab()).toBe('extensions');
    expect(comp.cdrsForbidden()).toBe(true);
  });
});
