import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiError, ApiService } from '../../services/api.service';
import { WebhostPageComponent } from './webhost-page.component';

describe('WebhostPageComponent', () => {
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;
  let apiPut: ReturnType<typeof vi.fn>;
  let apiDelete: ReturnType<typeof vi.fn>;

  const mockHost = {
    HwhUUID: 'hwh-1',
    HwhName: 'Starter Host',
    Domain: 'acme.com',
    HwhUsername: 'acme',
    HwhStatus: 'active',
    HwhProvisionStatus: 'active',
    PlanName: 'Cloud Standard',
    DiskQuotaMb: 5000,
    BandwidthQuotaMb: 50000,
    EmailAccountsMax: 10,
    DatabasesMax: 5,
    EmailsCount: 1,
    DatabasesCount: 1,
    ServerIp: '198.51.100.10',
    Nameservers: ['ns1.acme.com', 'ns2.acme.com'],
    CanEmails: 1,
    CanDatabases: 1,
    CanDns: 1,
    HwhRevision: 'rev-1',
    CreatedAt: '2026-11-06T00:00:00Z',
  };

  const mockEmail = {
    HweUUID: 'hwe-1',
    HweLocalPart: 'contact',
    Email: 'contact@acme.com',
    HweQuotaMb: 500,
    HweStatus: 'active',
    HweProvisionStatus: 'active',
    CreatedAt: '2026-11-06T00:00:00Z',
  };

  const mockDatabaseData = {
    databases: [
      {
        HwdUUID: 'hwd-1',
        HwdName: 'acme_blog',
        HwdStatus: 'active',
        HwdProvisionStatus: 'active',
        CreatedAt: '2026-11-06T00:00:00Z',
      },
    ],
    users: [
      {
        HduUUID: 'hdu-1',
        HduName: 'acme_user',
        HduStatus: 'active',
        HduProvisionStatus: 'active',
        CreatedAt: '2026-11-06T00:00:00Z',
      },
    ],
    grants: [
      {
        HdgUUID: 'hdg-1',
        DatabaseUUID: 'hwd-1',
        DatabaseName: 'acme_blog',
        UserUUID: 'hdu-1',
        UserName: 'acme_user',
        Privileges: ['ALL'],
        HdgStatus: 'active',
        HdgProvisionStatus: 'active',
      },
    ],
  };

  const mockDnsRecord = {
    HwzUUID: 'hwz-1',
    HwzName: 'www.acme.com.',
    HwzType: 'CNAME',
    HwzValue: 'acme.com.',
    HwzPriority: null,
    HwzWeight: null,
    HwzPort: null,
    HwzTtl: 3600,
    HwzManaged: 0,
    HwzStatus: 'active',
    HwzProvisionStatus: 'active',
    CreatedAt: '2026-11-06T00:00:00Z',
  };

  const mockDnsSetup = {
    mode: 'M1' as const,
    partialScope: null,
    modesAvailable: ['M1', 'M2', 'M3'] as const,
    detection: {
      status: 'detected' as const,
      providerKey: 'cloudflare',
      nameservers: ['ns.example.net'],
      soaMname: 'ns.example.net',
      domainConnect: false,
      checkedAt: '2026-11-06T00:00:00Z',
      requestedAt: null,
      errorCode: null,
    },
    provider: { key: 'cloudflare', apexCname: 'yes' as const, verified: true, proxyWarning: true },
    expectedRecords: [{
      key: 'site.apex.a', service: 'site' as const, type: 'A', name: '@', fqdn: 'acme.com.',
      value: '198.51.100.10', status: 'ready' as const, ttl: 3600, required: true, notes: [],
    }],
    revision: 'revision-1',
  };

  const mockConnectionProfile = {
    hostUuid: 'hwh-1',
    domain: 'acme.com',
    mode: 'server' as const,
    aliasStatus: 'disabled' as const,
    serviceDomain: null,
    username: null,
    incoming: {
      imap: { host: 'mail.acme.com', port: 993, security: 'ssl' },
      pop3: { host: 'mail.acme.com', port: 995, security: 'ssl' },
    },
    outgoing: {
      smtp: { host: 'mail.acme.com', port: 465, security: 'ssl' },
      smtpFallback: { host: 'mail.acme.com', port: 587, security: 'starttls' },
      auth: 'same-as-incoming',
    },
    webmailUrl: 'https://mail.acme.com:2096',
    site: { domain: 'acme.com', temporaryUrl: null },
    files: { protocol: null, host: null, port: null, available: false },
    limits: { mailboxQuotaMb: null, maxMailboxes: 10 },
  };

  beforeEach(() => {
    apiGet = vi.fn().mockImplementation((path: string) => {
      if (path.includes('/connection-profile')) {
        return Promise.resolve({
          data: path.includes('?mailbox=contact')
            ? { ...mockConnectionProfile, username: 'contact@acme.com' }
            : mockConnectionProfile,
        });
      }
      if (path.includes('customer-portal/webhost/hosts/') && path.includes('/emails')) {
        return Promise.resolve({ data: { items: [mockEmail] } });
      }
      if (path.includes('customer-portal/webhost/hosts/') && path.includes('/databases')) {
        return Promise.resolve({ data: mockDatabaseData });
      }
      if (path.includes('customer-portal/webhost/hosts/') && path.endsWith('/dns-setup')) {
        return Promise.resolve({ data: mockDnsSetup });
      }
      if (path.includes('customer-portal/webhost/hosts/') && path.endsWith('/dns')) {
        return Promise.resolve({ data: { items: [mockDnsRecord] } });
      }
      if (path.includes('customer-portal/webhost/hosts')) {
        return Promise.resolve({ data: { items: [mockHost] } });
      }
      return Promise.resolve({ data: {} });
    });

    apiPost = vi.fn().mockResolvedValue({ status: 'success', data: {} });
    apiPut = vi.fn().mockResolvedValue({ status: 'success', data: {} });
    apiDelete = vi.fn().mockResolvedValue({ status: 'success', data: {} });

    TestBed.configureTestingModule({
      imports: [
        WebhostPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        {
          provide: ApiService,
          useValue: { get: apiGet, post: apiPost, put: apiPut, delete: apiDelete },
        },
      ],
    });
  });

  it('loads hosts and details on initialization', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    fixture.detectChanges();

    expect(comp.hosts().length).toBe(1);
    expect(comp.selectedHost()?.Domain).toBe('acme.com');
    expect(comp.emails().length).toBe(1);
    expect(comp.databases()?.databases.length).toBe(1);
    expect(comp.dnsRecords().length).toBe(1);
    expect(comp.dnsSetup()?.mode).toBe('M1');
  });

  it('sends only the mailbox local part and renders the full address', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    await comp.loadConnectionProfile(mockHost, 'contact@acme.com');
    expect(apiGet).toHaveBeenCalledWith(expect.stringContaining('/connection-profile?mailbox=contact'));
    expect(comp.connectionProfile()?.username).toBe('contact@acme.com');
  });

  it('resets the cached profile when the selected host changes', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    await comp.loadConnectionProfile(mockHost);
    expect(comp.connectionProfile()).toEqual(mockConnectionProfile);
    const nextHostLoad = comp.selectHost({ ...mockHost, HwhUUID: 'hwh-2', Domain: 'other.example' });
    expect(comp.connectionProfile()).toBeNull();
    expect(comp.profileVisible()).toBe(false);
    expect(comp.dnsSetup()).toBeNull();
    await nextHostLoad;
  });

  it('changes the DNS mode and requests provider detection through the portal API', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    apiPut.mockResolvedValue({ status: 'success', data: { ...mockDnsSetup, mode: 'M3', partialScope: 'site' } });

    await comp.setDnsMode(mockHost, 'M3', 'site');
    expect(apiPut).toHaveBeenCalledWith(
      'customer-portal/webhost/hosts/hwh-1/dns-mode',
      { mode: 'M3', partialScope: 'site' },
    );
    await comp.requestDnsDetection(mockHost);
    expect(apiPost).toHaveBeenCalledWith('customer-portal/webhost/hosts/hwh-1/dns-detection');
  });

  it('copies deterministic expected DNS rows and exposes provider guide selection', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    try {
      expect(comp.guideProviderKey(mockDnsSetup as any)).toBe('cloudflare');
      await comp.copyExpectedDns(mockDnsSetup.expectedRecords);
      expect(writeText).toHaveBeenCalledWith('A\tacme.com.\t198.51.100.10');
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
  });

  it('copies every DNS cell and renders a translated pending value', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const pendingRecord = {
      ...mockDnsSetup.expectedRecords[0],
      value: null,
      status: 'pending_value' as const,
      priority: 10,
    };
    comp.dnsSetup.set({ ...mockDnsSetup, expectedRecords: [pendingRecord] } as any);
    comp.selectedTabIndex.set(4);
    fixture.detectChanges();

    try {
      expect(fixture.nativeElement.textContent).toContain(en['webhost.dnsSetup.pendingValue']);
      const labels = Array.from(fixture.nativeElement.querySelectorAll('button[aria-label]'))
        .map((button: any) => button.getAttribute('aria-label'));
      expect(labels).toEqual(expect.arrayContaining([
        en['webhost.dnsSetup.copyName'],
        en['webhost.dnsSetup.copyFqdn'],
        en['webhost.dnsSetup.copyType'],
        en['webhost.dnsSetup.copyValue'],
        en['webhost.dnsSetup.copyTtl'],
        en['webhost.dnsSetup.copyPriority'],
      ]));

      await comp.copyDnsCell('acme.com.');
      await comp.copyDnsCell('A');
      await comp.copyDnsCell(3600);
      expect(writeText).toHaveBeenCalledWith('acme.com.');
      expect(writeText).toHaveBeenCalledWith('A');
      expect(writeText).toHaveBeenCalledWith('3600');
      expect(comp.dnsRecordValue(pendingRecord)).toBe(en['webhost.dnsSetup.pendingValue']);
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
  });

  it('filters unavailable M2 and falls back to the generic guide for an unknown provider', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    const setup = { ...mockDnsSetup, modesAvailable: ['M1', 'M3'] as const, provider: { ...mockDnsSetup.provider, key: 'unknown-provider' } };

    expect(comp.availableDnsModes(setup as any)).toEqual(['M1', 'M3']);
    expect(comp.guideProviderKey(setup as any)).toBe('generic');
  });

  it('shows friendly messages for unavailable DNS mode and rate-limited detection', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    apiPut.mockRejectedValueOnce(new ApiError('DNS mode unavailable', 409, 'DNS_MODE_UNAVAILABLE'));
    await comp.setDnsMode(mockHost, 'M2');
    expect(comp.actionMessage()).toBe(en['webhost.dnsSetup.modeUnavailable']);

    apiPost.mockRejectedValueOnce(new ApiError('Too soon', 429, 'DNS_DETECTION_RATE_LIMITED'));
    await comp.requestDnsDetection(mockHost);
    expect(comp.actionMessage()).toBe(en['webhost.dnsSetup.rateLimited']);
  });

  it('renders the configure tab with translated null-host placeholder, guides, Gmail notice, and copy values', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    await comp.loadConnectionProfile(mockHost);
    comp.selectedTabIndex.set(1);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('mail.acme.com:993 (SSL)');
    expect(text).toContain(en['webhost.connection.gmail.title']);
    expect(text).toContain(en['webhost.connection.guide.outlookClassic.title']);
    expect(comp.displayHost(null)).toBe('webhost.connection.notConfigured');
    expect(comp.connectionValue({ host: 'mail.acme.com', port: 993, security: 'ssl' })).toBe(
      'mail.acme.com:993 (SSL)',
    );
  });

  it('creates email account via API post', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    comp.emailLocalPart.set('sales');
    comp.emailQuotaMb.set(1000);
    comp.emailPassword.set('Secret123!');
    await comp.createEmail(mockHost);

    expect(apiPost).toHaveBeenCalledWith(
      expect.stringContaining('emails'),
      expect.objectContaining({ localPart: 'sales', quotaMb: 1000 }),
    );
    expect(comp.actionStatus()).toBe('success');
  });

  it('does not create a mailbox without a password the server can use', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();
    apiPost.mockClear();

    comp.emailLocalPart.set('sales');
    comp.emailPassword.set('short');
    await comp.createEmail(mockHost);

    expect(apiPost).not.toHaveBeenCalled();
  });

  it('updates email quota via API put', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    comp.openQuotaModal(mockEmail);
    expect(comp.editingQuotaEmailUUID()).toBe('hwe-1');

    comp.editQuotaValue.set(2048);
    await comp.saveEmailQuota(mockHost, 'hwe-1');

    expect(apiPut).toHaveBeenCalledWith(
      expect.stringContaining('emails/hwe-1/quota'),
      expect.objectContaining({ quotaMb: 2048 }),
    );
    expect(comp.editingQuotaEmailUUID()).toBeNull();
  });

  it('deletes email account via API delete', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    await comp.deleteEmail(mockHost, mockEmail);

    expect(apiDelete).toHaveBeenCalledWith(expect.stringContaining('emails/hwe-1'));
    expect(comp.actionStatus()).toBe('success');
  });

  it('creates and deletes database resources', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    comp.dbName.set('shop');
    await comp.createDatabase(mockHost);
    expect(apiPost).toHaveBeenCalledWith(
      expect.stringContaining('databases'),
      expect.objectContaining({ name: 'shop' }),
    );

    await comp.deleteDatabase(mockHost, mockDatabaseData.databases[0]);
    expect(apiDelete).toHaveBeenCalledWith(expect.stringContaining('databases/hwd-1'));
  });

  it('creates and deletes DNS records', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    comp.dnsName.set('api.acme.com.');
    comp.dnsType.set('A');
    comp.dnsValue.set('198.51.100.20');
    await comp.createDnsRecord(mockHost);

    expect(apiPost).toHaveBeenCalledWith(
      expect.stringContaining('dns'),
      expect.objectContaining({ name: 'api.acme.com.', type: 'A', value: '198.51.100.20' }),
    );

    await comp.deleteDnsRecord(mockHost, mockDnsRecord);
    expect(apiDelete).toHaveBeenCalledWith(expect.stringContaining('dns/hwz-1'));
  });

  it('calls the API paths of database users, grants and mailbox passwords', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    comp.dbUsername.set('app');
    comp.dbUserPassword.set('Another-Secret-2026');
    await comp.createDatabaseUser(mockHost);
    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/webhost/hosts/hwh-1/database-users',
      expect.objectContaining({ username: 'app' }),
    );
    await comp.deleteDatabaseUser(mockHost, mockDatabaseData.users[0]);
    expect(apiDelete).toHaveBeenCalledWith('customer-portal/webhost/hosts/hwh-1/database-users/hdu-1');

    comp.grantDbUUID.set('hwd-1');
    comp.grantUserUUID.set('hdu-1');
    await comp.createDatabaseGrant(mockHost);
    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/webhost/hosts/hwh-1/database-grants',
      { databaseUUID: 'hwd-1', userUUID: 'hdu-1' },
    );
    await comp.deleteDatabaseGrant(mockHost, mockDatabaseData.grants[0]);
    expect(apiDelete).toHaveBeenCalledWith('customer-portal/webhost/hosts/hwh-1/database-grants/hdg-1');

    comp.openPasswordModal(mockEmail);
    comp.resetPasswordValue.set('Mailbox-Secret-2026');
    await comp.saveEmailPassword(mockHost, 'hwe-1');
    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/webhost/hosts/hwh-1/emails/hwe-1/reset-password',
      { password: 'Mailbox-Secret-2026' },
    );
    expect(apiPut).not.toHaveBeenCalledWith(expect.stringContaining('/password'), expect.anything());
  });

  it('shows translated states and the reason of a failure, never the raw status', () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    const comp = fixture.componentInstance;
    expect(comp.stateKey('active', 'provisioned')).toBe('webhost.state.active');
    expect(comp.stateKey('active', 'pending')).toBe('webhost.state.pending');
    expect(comp.stateKey('pending', 'provisioning')).toBe('webhost.state.provisioning');
    expect(comp.stateKey('pending', 'failed')).toBe('webhost.state.failed');
    expect(comp.stateKey('inactive', 'manual')).toBe('webhost.state.inactive');
    expect(comp.reasonKey('password_rejected')).toBe('webhost.reason.password_rejected');
    expect(comp.reasonKey(undefined)).toBe('webhost.reason.unknown');
    expect(comp.t('webhost.state.failed')).toBe('Failed');
  });

  it('retries a failed resource through its retry route', async () => {
    const fixture = TestBed.createComponent(WebhostPageComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.loadHosts();

    await comp.retryResource(mockHost, 'databases', 'hwd-1');
    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/webhost/hosts/hwh-1/databases/hwd-1/retry',
      {},
    );
    await comp.retryResource(mockHost, 'dns', 'hwz-1');
    expect(apiPost).toHaveBeenCalledWith('customer-portal/webhost/hosts/hwh-1/dns/hwz-1/retry', {});

    comp.openRetryDatabaseUser(mockDatabaseData.users[0]);
    comp.retryDatabaseUserPassword.set('short');
    apiPost.mockClear();
    await comp.retryDatabaseUser(mockHost, 'hdu-1');
    expect(apiPost).not.toHaveBeenCalled();
    comp.retryDatabaseUserPassword.set('Another-Secret-2026');
    await comp.retryDatabaseUser(mockHost, 'hdu-1');
    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/webhost/hosts/hwh-1/database-users/hdu-1/retry',
      { password: 'Another-Secret-2026' },
    );
    expect(comp.retryingDatabaseUserUUID()).toBeNull();
    expect(comp.actionStatus()).toBe('success');
  });

  it('refreshes by itself while an operation is in flight and stops when it ends', async () => {
    vi.useFakeTimers();
    try {
      let state = 'pending';
      apiGet.mockImplementation((path: string) => {
        if (path.endsWith('/emails')) {
          return Promise.resolve({
            data: { items: [{ ...mockEmail, HweProvisionStatus: state }] },
          });
        }
        if (path.endsWith('/databases')) return Promise.resolve({ data: mockDatabaseData });
        if (path.endsWith('/dns')) return Promise.resolve({ data: { items: [mockDnsRecord] } });
        return Promise.resolve({ data: { items: [mockHost] } });
      });
      const fixture = TestBed.createComponent(WebhostPageComponent);
      const comp = fixture.componentInstance;
      await comp.loadHosts();
      const emailCalls = () =>
        apiGet.mock.calls.filter(([path]) => String(path).endsWith('/emails')).length;
      const before = emailCalls();

      state = 'provisioned';
      await vi.advanceTimersByTimeAsync(5000);
      expect(emailCalls()).toBe(before + 1);
      expect(comp.emails()[0].HweProvisionStatus).toBe('provisioned');

      await vi.advanceTimersByTimeAsync(20000);
      expect(emailCalls()).toBe(before + 1);
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start refreshing after the page is closed during a load', async () => {
    vi.useFakeTimers();
    try {
      let release: () => void = () => undefined;
      apiGet.mockImplementation((path: string) => {
        if (path.endsWith('/emails')) {
          return new Promise((resolve) => {
            release = () =>
              resolve({ data: { items: [{ ...mockEmail, HweProvisionStatus: 'pending' }] } });
          });
        }
        if (path.endsWith('/databases')) return Promise.resolve({ data: mockDatabaseData });
        if (path.endsWith('/dns')) return Promise.resolve({ data: { items: [mockDnsRecord] } });
        return Promise.resolve({ data: { items: [mockHost] } });
      });
      const fixture = TestBed.createComponent(WebhostPageComponent);
      const comp = fixture.componentInstance;
      const load = comp.loadHostDetails(mockHost);
      fixture.destroy();
      release();
      await load;
      const calls = apiGet.mock.calls.length;
      await vi.advanceTimersByTimeAsync(30000);
      expect(apiGet.mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });
});
