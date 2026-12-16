import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import {
  VoipDisplayNameDialogComponent,
  VoipSipPasswordDialogComponent,
  VoipVoicemailPinDialogComponent,
} from './voip-extension-dialogs';
import {
  type CallForwardDialogData,
  type CallForwardPolicy,
  VoipCallForwardDialogComponent,
} from './voip-call-forward-dialog.component';
import { VoipCdrRecordingDialogComponent } from './voip-cdr-recording-dialog.component';
import { VoipPageComponent, type VoipCdr } from './voip-page.component';

describe('VoipPageComponent', () => {
  let apiGet: ReturnType<typeof vi.fn>;
  let apiGetBlob: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;
  let apiPut: ReturnType<typeof vi.fn>;
  let apiNavigateTo: ReturnType<typeof vi.fn>;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let snackOpen: ReturnType<typeof vi.fn>;

  type ApiResponse = { data: unknown };
  type ApiOverrides = Partial<
    Record<'accounts' | 'extensions' | 'cdrs' | 'numbers' | 'portability-orders' | 'phone', ApiResponse | ApiError>
  >;

  const unavailable = () => new ApiError('Unavailable', 404, 'VOIP_PABX_PORTAL_UNAVAILABLE');

  const baseExtension = (overrides: Record<string, unknown> = {}) => ({
    VpeUUID: 'ext-1',
    VpeExtension: '1000',
    VpeName: 'Alice',
    VpeKind: 'sip',
    VpeStatus: 1,
    VpeCallerIdExternal: '+5511999990001',
    VpeCallerIdInternal: '1000',
    VpeCallerIdName: 'Alice',
    CanManage: 1,
    VmEnabled: 1,
    ...overrides,
  });

  const baseCdr = (overrides: Record<string, unknown> = {}): VoipCdr => ({
    CdrUUID: 'cdr-1',
    VoipPabxAccountVpaUUID: 'account-1',
    AccountName: 'PABX Head Office',
    ExtensionNumber: '1000',
    Direction: 'inbound',
    CallerNumber: '11988887777',
    CallerName: null,
    DestinationNumber: '1000',
    Status: 'ANSWERED',
    DurationSeconds: 45,
    BillSeconds: 42,
    StartedAt: '2026-11-05T12:00:00Z',
    HasRecording: 0,
    ...overrides,
  });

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
        data: { items: [baseExtension()] },
      },
      cdrs: {
        data: {
          total: 1,
          limit: 25,
          offset: 0,
          items: [baseCdr()],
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
      phone: {
        data: {
          available: false,
          lineCount: 0,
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

  function queueDialogResults(...results: unknown[]) {
    for (const result of results) {
      dialogOpen.mockReturnValueOnce({ afterClosed: () => of(result) });
    }
  }

  function cdrQuery(url: string): URLSearchParams {
    return new URL(url, 'http://localhost').searchParams;
  }

  beforeEach(() => {
    apiGet = vi.fn();
    apiGetBlob = vi.fn();
    apiPost = vi.fn();
    apiPut = vi.fn();
    apiNavigateTo = vi.fn();
    dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => of(undefined) });
    snackOpen = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:recording');
    URL.revokeObjectURL = vi.fn();

    TestBed.configureTestingModule({
      imports: [
        VoipPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: ApiService, useValue: { get: apiGet, getBlob: apiGetBlob, post: apiPost, put: apiPut, navigateTo: apiNavigateTo } },
        { provide: MatDialog, useValue: { open: dialogOpen } },
        { provide: MatSnackBar, useValue: { open: snackOpen } },
      ],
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
    expect(comp.cdrs()[0].CallerNumber).toBe('11988887777');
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

  it('renders extension management actions only when CanManage is truthy and Voicemail PIN only when VmEnabled', async () => {
    const fixture = await createFixture({
      extensions: {
        data: {
          items: [
            baseExtension({ VpeUUID: 'ext-1', CanManage: 1, VmEnabled: 0 }),
            baseExtension({ VpeUUID: 'ext-2', VpeExtension: '1001', CanManage: 0, VmEnabled: 1 }),
          ],
        },
      },
    });

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Generate SIP password');
    expect(rows[0].textContent).not.toContain('Voicemail PIN');
    expect(rows[0].textContent).toContain('Display name');
    expect(rows[0].textContent).toContain('Forward & DND');
    expect(rows[1].textContent).not.toContain('Generate SIP password');
    expect(rows[1].textContent).not.toContain('Forward & DND');
  });

  it('shows DND and Forwarding badges on extensions with active policy', async () => {
    const fixture = await createFixture({
      extensions: {
        data: {
          items: [
            baseExtension({ VpeUUID: 'ext-1', DndActive: 1, ForwardActive: 1 }),
            baseExtension({ VpeUUID: 'ext-2', VpeExtension: '1001', DndActive: 0, ForwardActive: 1 }),
            baseExtension({ VpeUUID: 'ext-3', VpeExtension: '1002', DndActive: 0, ForwardActive: 0 }),
          ],
        },
      },
    });

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows[0].querySelector('.badge-dnd')?.textContent).toContain('DND');
    expect(rows[1].querySelector('.badge-forward')?.textContent).toContain('Forwarding');
    expect(rows[2].querySelector('.badge-dnd')).toBeNull();
    expect(rows[2].querySelector('.badge-forward')).toBeNull();
  });

  it('loads call forward policy, excludes self extension, saves via PUT, and updates row badge', async () => {
    const fixture = await createFixture({
      extensions: {
        data: {
          items: [
            baseExtension({ VpeUUID: 'ext-1', VpeExtension: '1000', VpeCallerIdName: 'Alice' }),
            baseExtension({ VpeUUID: 'ext-2', VpeExtension: '1001', VpeCallerIdName: 'Bob' }),
          ],
        },
      },
    });
    const comp = fixture.componentInstance;

    apiGet.mockResolvedValueOnce({
      data: {
        dnd: false,
        alwaysTarget: null,
        busyTarget: '1001',
        noAnswerTarget: null,
        noAnswerSeconds: 25,
        followMe: false,
        followMeTargets: [],
        revision: 3,
        allowExternal: false,
      },
    });
    apiPut.mockResolvedValueOnce({ data: {} });
    dialogOpen.mockImplementationOnce((_comp: unknown, config: { data: CallForwardDialogData }) => ({
      afterClosed: () => {
        expect(config.data.availableExtensions).toEqual([{ number: '1001', name: 'Bob' }]);
        return of(true);
      },
    }));

    await comp.configureCallForward(comp.extensions()[0]);
    expect(apiGet).toHaveBeenCalledWith('customer-portal/voip/extensions/ext-1/call-forward');

    const dialogData = dialogOpen.mock.calls[0][1].data as CallForwardDialogData;
    await dialogData.onSave({
      dnd: true,
      alwaysTarget: null,
      busyTarget: '1001',
      noAnswerTarget: null,
      noAnswerSeconds: 25,
      followMe: false,
      followMeTargets: [],
      revision: 3,
    });

    expect(apiPut).toHaveBeenCalledWith('customer-portal/voip/extensions/ext-1/call-forward', {
      dnd: true,
      alwaysTarget: null,
      busyTarget: '1001',
      noAnswerTarget: null,
      noAnswerSeconds: 25,
      followMe: false,
      followMeTargets: [],
      revision: 3,
    });
    expect(comp.extensions()[0].DndActive).toBe(1);
    expect(comp.extensions()[0].ForwardActive).toBe(1);
    expect(snackOpen).toHaveBeenCalledWith('Call forwarding and DND settings updated.', 'OK', { duration: 6000 });
  });

  it('reloads extensions when call forward GET returns 404', async () => {
    const fixture = await createFixture();
    const comp = fixture.componentInstance;
    apiGet.mockClear();
    apiGet.mockRejectedValueOnce(unavailable()).mockResolvedValueOnce({ data: { items: [baseExtension()] } });

    await comp.configureCallForward(comp.extensions()[0]);

    expect(snackOpen).toHaveBeenCalledWith(
      'This action is no longer available. The extensions list has been refreshed.',
      'OK',
      { duration: 6000 },
    );
    expect(apiGet).toHaveBeenCalledWith('customer-portal/voip/extensions?accountUUID=acc-1');
  });

  it('resets SIP password after confirmation, shows it once, and clears it on close', async () => {
    const fixture = await createFixture();
    const comp = fixture.componentInstance;
    apiPost.mockResolvedValueOnce({
      data: { extensionUUID: 'ext-1', username: '1000@corp', password: 'SecretSipPassword123' },
    });
    queueDialogResults(true, undefined);

    await comp.resetSipPassword(comp.extensions()[0]);

    expect(apiPost).toHaveBeenCalledWith('customer-portal/voip/extensions/ext-1/password-reset', {});
    expect(dialogOpen).toHaveBeenCalledTimes(2);
    const secondCallConfig = dialogOpen.mock.calls[1][1] as { data: { username: string; password: string } };
    expect(secondCallConfig.data.username).toBe('1000@corp');
    expect(secondCallConfig.data.password).toBe('');
    expect(snackOpen).toHaveBeenCalledWith('New SIP password generated.', 'OK', { duration: 6000 });
  });

  it('updates voicemail PIN and display name', async () => {
    const fixture = await createFixture();
    const comp = fixture.componentInstance;
    apiPut.mockResolvedValueOnce({ data: baseExtension() });
    queueDialogResults('2468');
    await comp.setVoicemailPin(comp.extensions()[0]);

    expect(apiPut).toHaveBeenCalledWith('customer-portal/voip/extensions/ext-1/voicemail-pin', { pin: '2468' });
    expect(snackOpen).toHaveBeenCalledWith('Voicemail PIN updated.', 'OK', { duration: 6000 });

    apiPut.mockResolvedValueOnce({ data: baseExtension({ VpeCallerIdName: 'Alice Support' }) });
    queueDialogResults('Alice Support');
    await comp.setDisplayName(comp.extensions()[0]);

    expect(apiPut).toHaveBeenCalledWith('customer-portal/voip/extensions/ext-1/display-name', {
      displayName: 'Alice Support',
    });
    expect(comp.extensions()[0].VpeCallerIdName).toBe('Alice Support');
  });

  it('shows unavailable toast and reloads extensions on 404 during extension action', async () => {
    const fixture = await createFixture();
    const comp = fixture.componentInstance;
    apiPut.mockRejectedValueOnce(unavailable());
    queueDialogResults('1234');
    apiGet.mockClear();
    mockApiGet();

    await comp.setVoicemailPin(comp.extensions()[0]);
    await settle(fixture);

    expect(snackOpen).toHaveBeenCalledWith(
      'This action is no longer available. The extensions list has been refreshed.',
      'OK',
      { duration: 6000 },
    );
    expect(apiGet).toHaveBeenCalledWith('customer-portal/voip/extensions?accountUUID=acc-1');
  });

  it('filters CDRs by period preset, validates custom range, and paginates', async () => {
    const fixture = await createFixture();
    const comp = fixture.componentInstance;
    comp.setTab('cdrs');
    await settle(fixture);

    apiGet.mockClear();
    mockApiGet({ cdrs: { data: { total: 40, limit: 25, offset: 0, items: [] } } });
    comp.setCdrPeriod('today');
    await settle(fixture);
    const todayUrl = apiGet.mock.calls.find((c) => String(c[0]).includes('customer-portal/voip/cdrs'))?.[0] as string;
    expect(todayUrl).toContain('limit=25');
    expect(todayUrl).toContain('offset=0');
    const todayQuery = cdrQuery(todayUrl);
    const today = new Date();
    expect(todayQuery.get('from')).toBe(
      new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0).toISOString(),
    );
    expect(todayQuery.get('to')).toBe(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 0, 0).toISOString(),
    );

    comp.setCdrPeriod('custom');
    comp.cdrCustomFrom.set('2026-12-10');
    comp.cdrCustomTo.set('2026-12-01');
    apiGet.mockClear();
    comp.applyCustomCdrPeriod();
    expect(comp.cdrFilterError()).toBe('voip.cdrFilterInvalidRange');
    expect(apiGet).not.toHaveBeenCalled();

    comp.cdrCustomFrom.set('2025-01-01');
    comp.cdrCustomTo.set('2026-12-01');
    comp.applyCustomCdrPeriod();
    expect(comp.cdrFilterError()).toBe('voip.cdrFilterMaxRange');
    expect(apiGet).not.toHaveBeenCalled();

    comp.cdrCustomFrom.set('2026-12-01');
    comp.cdrCustomTo.set('2026-12-10');
    mockApiGet({ cdrs: { data: { total: 40, limit: 25, offset: 0, items: [] } } });
    comp.applyCustomCdrPeriod();
    await settle(fixture);
    comp.pageCdrs(1);
    await settle(fixture);
    const pagedUrl = apiGet.mock.calls.at(-1)?.[0] as string;
    const pagedQuery = cdrQuery(pagedUrl);
    expect(pagedQuery.get('offset')).toBe('25');
    expect(pagedQuery.get('from')).toBe(new Date(2026, 11, 1, 0, 0, 0).toISOString());
    expect(pagedQuery.get('to')).toBe(new Date(2026, 11, 11, 0, 0, 0).toISOString());
  });

  async function openCallsTabWithCdrs(items: VoipCdr[]) {
    const fixture = await createFixture({
      cdrs: { data: { total: items.length, limit: 25, offset: 0, items } },
    });
    const comp = fixture.componentInstance;
    comp.setTab('cdrs');
    await settle(fixture);
    return fixture;
  }

  it('shows recording actions only for CDRs with HasRecording=1 and does not fetch links on load', async () => {
    const fixture = await openCallsTabWithCdrs([
      baseCdr({ CdrUUID: 'cdr-rec', HasRecording: 1 }),
      baseCdr({ CdrUUID: 'cdr-plain', HasRecording: 0 }),
    ]);

    const el = fixture.nativeElement as HTMLElement;
    const recordingActions = el.querySelectorAll('.cdr-recording-actions');
    expect(recordingActions.length).toBe(1);
    expect(el.textContent).toContain('Listen');
    expect(el.textContent).toContain('Download');
    expect(apiGet).not.toHaveBeenCalledWith(expect.stringContaining('/recording'));
  });

  it('fetches play bytes on listen and opens an audio dialog', async () => {
    const cdr = baseCdr({ CdrUUID: 'cdr-rec', HasRecording: 1 });
    const fixture = await openCallsTabWithCdrs([cdr]);
    apiGetBlob.mockResolvedValueOnce(new Blob(['audio'], { type: 'audio/wav' }));

    await fixture.componentInstance.listenRecording(cdr);

    expect(apiGetBlob).toHaveBeenCalledWith('customer-portal/voip/cdrs/cdr-rec/recording?action=play');
    expect(dialogOpen).toHaveBeenCalledWith(
      VoipCdrRecordingDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          url: 'blob:recording',
          source: '11988887777',
          destination: '1000',
        }),
      }),
    );
  });

  it('fetches download bytes and downloads them with a generated filename', async () => {
    const cdr = baseCdr({ CdrUUID: 'cdr-rec', HasRecording: 1 });
    const fixture = await openCallsTabWithCdrs([cdr]);
    apiGetBlob.mockResolvedValueOnce(new Blob(['audio'], { type: 'audio/mpeg' }));

    await fixture.componentInstance.downloadRecording(cdr);

    expect(apiGetBlob).toHaveBeenCalledWith('customer-portal/voip/cdrs/cdr-rec/recording?action=download');
    expect(apiNavigateTo).not.toHaveBeenCalled();
  });

  it('shows unavailable toast on 404 when fetching recording bytes', async () => {
    const cdr = baseCdr({ CdrUUID: 'cdr-rec', HasRecording: 1 });
    const fixture = await openCallsTabWithCdrs([cdr]);
    apiGetBlob.mockRejectedValueOnce(unavailable());

    await fixture.componentInstance.listenRecording(cdr);

    expect(snackOpen).toHaveBeenCalledWith('Recording unavailable', 'OK', { duration: 6000 });
    expect(dialogOpen).not.toHaveBeenCalled();
    expect(apiNavigateTo).not.toHaveBeenCalled();
  });

  it('hides the softphone button when phone is unavailable or status fails', async () => {
    const fixture = await createFixture({ phone: { data: { available: false, lineCount: 0 } } });
    expect((fixture.nativeElement as HTMLElement).querySelector('.softphone-button')).toBeNull();

    const failedFixture = await createFixture({ phone: new ApiError('Server error', 500) });
    expect((failedFixture.nativeElement as HTMLElement).querySelector('.softphone-button')).toBeNull();
    expect(failedFixture.componentInstance.error()).toBe(false);
  });

  it('shows the softphone button when available and opens PhoneWeb with handoff fragment', async () => {
    const fixture = await createFixture({ phone: { data: { available: true, lineCount: 1 } } });
    const btn = (fixture.nativeElement as HTMLElement).querySelector('.softphone-button') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toContain('Open softphone');

    const popup = {
      opener: window,
      location: { href: '' },
      close: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    apiPost.mockResolvedValueOnce({
      data: { code: 'sec+ret/123', expiresIn: 60, path: '/phoneweb/' },
    });

    try {
      btn?.click();
      await settle(fixture);

      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      expect(apiPost).toHaveBeenCalledWith('customer-portal/voip/phone/handoffs', {});
      expect(popup.opener).toBeNull();
      expect(popup.location.href).toBe(`${window.location.origin}/phoneweb/#handoff=sec%2Bret%2F123`);
      expect(popup.close).not.toHaveBeenCalled();
    } finally {
      openSpy.mockRestore();
    }
  });

  it('closes the opened window and notifies on softphone handoff failure', async () => {
    const fixture = await createFixture({ phone: { data: { available: true, lineCount: 1 } } });
    const popup = {
      opener: window,
      location: { href: '' },
      close: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);

    try {
      apiPost.mockRejectedValueOnce(new ApiError('Unavailable', 404, 'VOIP_PHONE_PORTAL_UNAVAILABLE'));
      await fixture.componentInstance.openSoftphone();
      expect(popup.close).toHaveBeenCalledTimes(1);
      expect(snackOpen).toHaveBeenCalledWith('Softphone unavailable', 'OK', { duration: 6000 });

      apiPost.mockRejectedValueOnce(new ApiError('Server error', 500));
      await fixture.componentInstance.openSoftphone();
      expect(popup.close).toHaveBeenCalledTimes(2);
      expect(snackOpen).toHaveBeenCalledWith('Could not open the softphone.', 'OK', { duration: 6000 });
    } finally {
      openSpy.mockRestore();
    }
  });

  it('navigates current tab when popup is blocked', async () => {
    const fixture = await createFixture({ phone: { data: { available: true, lineCount: 1 } } });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    apiPost.mockResolvedValueOnce({
      data: { code: 'handoff-code', expiresIn: 60, path: '/phoneweb/' },
    });

    try {
      await fixture.componentInstance.openSoftphone();
      expect(apiNavigateTo).toHaveBeenCalledWith(`${window.location.origin}/phoneweb/#handoff=handoff-code`);
    } finally {
      openSpy.mockRestore();
    }
  });
});

describe('VoIP extension dialogs', () => {
  function setupDialogTest<T>(component: new () => T, data: unknown) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [
        component,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return { fixture, close };
  }

  it('clears SIP password on close', () => {
    const data = { username: '1000', password: 'OneTimePassword99' };
    const { fixture, close } = setupDialogTest(VoipSipPasswordDialogComponent, data);
    expect(fixture.componentInstance.password()).toBe('OneTimePassword99');
    fixture.componentInstance.close();
    expect(fixture.componentInstance.password()).toBe('');
    expect(data.password).toBe('');
    expect(close).toHaveBeenCalled();
  });

  it('validates voicemail PIN (4-8 digits)', () => {
    const { fixture, close } = setupDialogTest(VoipVoicemailPinDialogComponent, { extension: '1000' });
    fixture.componentInstance.pin.set('12a');
    fixture.componentInstance.submit();
    expect(fixture.componentInstance.error()).toBe(true);
    expect(close).not.toHaveBeenCalled();

    fixture.componentInstance.pin.set('123456');
    fixture.componentInstance.submit();
    expect(fixture.componentInstance.error()).toBe(false);
    expect(close).toHaveBeenCalledWith('123456');
  });

  it('prefills and validates display name (1-60 chars)', () => {
    const { fixture, close } = setupDialogTest(VoipDisplayNameDialogComponent, {
      extension: '1000',
      currentName: 'Alice',
    });
    expect(fixture.componentInstance.displayName()).toBe('Alice');

    fixture.componentInstance.displayName.set('   ');
    fixture.componentInstance.submit();
    expect(fixture.componentInstance.error()).toBe(true);
    expect(close).not.toHaveBeenCalled();

    fixture.componentInstance.displayName.set('  Alice Desk  ');
    fixture.componentInstance.submit();
    expect(close).toHaveBeenCalledWith('Alice Desk');
  });

  function setupCallForwardDialog(
    policyOverrides: Partial<CallForwardPolicy> = {},
    onSave = vi.fn().mockResolvedValue(undefined),
  ) {
    const data: CallForwardDialogData = {
      extension: '1000',
      name: 'Alice',
      availableExtensions: [
        { number: '1001', name: 'Bob' },
        { number: '1002', name: 'Carol' },
      ],
      policy: {
        dnd: false,
        alwaysTarget: null,
        busyTarget: null,
        noAnswerTarget: null,
        noAnswerSeconds: 20,
        followMe: false,
        followMeTargets: [],
        revision: 1,
        allowExternal: false,
        ...policyOverrides,
      },
      onSave,
    };
    return { ...setupDialogTest(VoipCallForwardDialogComponent, data), onSave };
  }

  it('blocks external and self targets when allowExternal is false', async () => {
    const { fixture, close, onSave } = setupCallForwardDialog({ allowExternal: false });
    const comp = fixture.componentInstance;

    comp.alwaysTarget.set('1000');
    await comp.submit();
    expect(comp.errorMessage()).toBe('An extension cannot forward to itself.');
    expect(onSave).not.toHaveBeenCalled();

    comp.alwaysTarget.set('+5511999990000');
    await comp.submit();
    expect(comp.errorMessage()).toBe('External forwarding is disabled for this PABX account.');
    expect(onSave).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('validates seconds, follow-me list (max 5, reorder), and saves when allowExternal is true', async () => {
    const { fixture, close, onSave } = setupCallForwardDialog({ allowExternal: true });
    const comp = fixture.componentInstance;

    comp.noAnswerSeconds.set(5);
    await comp.submit();
    expect(comp.errorMessage()).toBe('Ring seconds must be an integer between 10 and 60.');

    comp.noAnswerSeconds.set(30);
    comp.onFollowMeChange(true);
    comp.updateFollowMeTarget(0, '1001');
    comp.addFollowMe();
    comp.updateFollowMeTarget(1, '+5511999990000');
    comp.moveFollowMe(1, -1);
    expect(comp.followMeTargets().map((item) => item.target)).toEqual(['+5511999990000', '1001']);

    await comp.submit();
    expect(onSave).toHaveBeenCalledWith({
      dnd: false,
      alwaysTarget: null,
      busyTarget: null,
      noAnswerTarget: null,
      noAnswerSeconds: 30,
      followMe: true,
      followMeTargets: [
        { target: '+5511999990000', ringSeconds: 20 },
        { target: '1001', ringSeconds: 20 },
      ],
      revision: 1,
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('keeps dialog open on 400 error and closes with unavailable on 404', async () => {
    const onSave = vi.fn()
      .mockRejectedValueOnce(new ApiError('External forwarding is disabled for this PABX account', 400))
      .mockRejectedValueOnce(new ApiError('Unavailable', 404, 'VOIP_PABX_PORTAL_UNAVAILABLE'));

    const { fixture, close } = setupCallForwardDialog({ allowExternal: true }, onSave);
    const comp = fixture.componentInstance;
    comp.alwaysTarget.set('1001');

    await comp.submit();
    expect(comp.errorMessage()).toBe('External forwarding is disabled for this PABX account.');
    expect(close).not.toHaveBeenCalled();

    await comp.submit();
    expect(close).toHaveBeenCalledWith('unavailable');
  });

  it('renders audio controls and revokes the object URL on close', () => {
    const data = {
      url: 'blob:recording',
      source: '11988887777',
      destination: '1000',
      startedAt: '2026-11-05T12:00:00Z',
    };
    const { fixture, close } = setupDialogTest(VoipCdrRecordingDialogComponent, data);
    const audio = (fixture.nativeElement as HTMLElement).querySelector('audio');
    expect(audio).not.toBeNull();
    expect(audio?.hasAttribute('controls')).toBe(true);
    expect(audio?.getAttribute('src')).toBe('blob:recording');

    fixture.componentInstance.close();
    expect(fixture.componentInstance.url()).toBe('');
    expect(data.url).toBe('');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:recording');
    expect(close).toHaveBeenCalled();
  });
});
