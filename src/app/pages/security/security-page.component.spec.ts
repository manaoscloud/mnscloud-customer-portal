import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../services/api.service';
import {
  SecurityPageComponent,
  campaignTarget,
  antivirusName,
  CHECK_CODES,
  checkKey,
  sortChecks,
  acceptanceBounds,
  canAcceptRisk,
  canRequestUnblock,
  findingStatusKey,
  paragraphs,
  reportMonths,
  stateKey,
  uncoveredServersCount,
  vulnCoverageReasonKey,
  vulnCoverageState,
  type Finding,
  type SecurityAccount,
} from './security-page.component';
import pt from '../../../../public/i18n/pt-BR.json';

const account = (unblock: number) => ({ Unblock: unblock }) as SecurityAccount;
const block = (requestStatus: string | null) =>
  ({ uuid: 'b', value: '198.51.100.9', action: 'ban', scenario: null, expiresAt: null, serverName: null, requestStatus });

describe('Security portal page helpers', () => {
  it('describes what a patch campaign targeted', () => {
    expect(campaignTarget({ kind: 'reboot', scope: 'all', priority: null, cves: null })).toBe('security.campaignTarget.reboot');
    expect(campaignTarget({ kind: 'patch', scope: 'cves', priority: null, cves: ['CVE-1', 'CVE-2'] })).toBe('CVE-1, CVE-2');
    expect(campaignTarget({ kind: 'patch', scope: 'priority', priority: 'kev', cves: null })).toBe('security.campaignTarget.priority.kev');
    expect(campaignTarget({ kind: 'patch', scope: 'selection', priority: null, cves: null })).toBe('security.campaignTarget.selection');
    expect(campaignTarget({ kind: 'patch', scope: 'all', priority: null, cves: null })).toBe('security.campaignTarget.all');
  });

  it('translates known server states and falls back for unknown ones', () => {
    expect(stateKey('protection', 'partial')).toBe('security.states.protection.partial');
    expect(stateKey('alert', 'deleted')).toBe('security.states.alert.other');
    expect(stateKey('secret', null)).toBe('security.states.secret.other');
  });

  it('resolves every finding filter option to a translated key', () => {
    expect(['open', 'accepted_risk', 'fixed', 'not_affected', 'all'].map((status) =>
      findingStatusKey(status as 'open' | 'accepted_risk' | 'fixed' | 'not_affected' | 'all'))).toEqual([
      'security.states.finding.open',
      'security.states.finding.accepted_risk',
      'security.states.finding.fixed',
      'security.states.finding.not_affected',
      'security.all',
    ]);
    const key = findingStatusKey('not_affected');
    expect(pt[key as keyof typeof pt]).toBe('Não afetado');
  });

  it('offers an unblock request only with the grant and without a pending one', () => {
    expect(canRequestUnblock(account(1), block(null))).toBe(true);
    expect(canRequestUnblock(account(1), block('rejected'))).toBe(true);
    expect(canRequestUnblock(account(1), block('pending'))).toBe(false);
    expect(canRequestUnblock(account(0), block(null))).toBe(false);
    expect(canRequestUnblock(null, block(null))).toBe(false);
  });

  it('offers risk acceptance only with the grant and for an open finding', () => {
    const finding = (status: string) => ({ status }) as Finding;
    const granted = { VulnAccept: 1 } as SecurityAccount;
    expect(canAcceptRisk(granted, finding('open'))).toBe(true);
    expect(canAcceptRisk(granted, finding('accepted_risk'))).toBe(false);
    expect(canAcceptRisk({ VulnAccept: 0 } as SecurityAccount, finding('open'))).toBe(false);
    expect(canAcceptRisk(null, finding('open'))).toBe(false);
    expect(stateKey('priority', 'P0')).toBe('security.states.priority.P0');
    expect(stateKey('finding', 'accepted_risk')).toBe('security.states.finding.accepted_risk');
    expect(stateKey('finding', 'not_affected')).toBe('security.states.finding.not_affected');
  });

  it('lists the last 13 report months and bounds the acceptance to one year', () => {
    const months = reportMonths(new Date(2026, 0, 20));
    expect(months.length).toBe(13);
    expect(months[0]).toBe('2026-01');
    expect(months[1]).toBe('2025-12');
    expect(months[12]).toBe('2025-01');
    expect(acceptanceBounds(new Date(2026, 10, 8))).toEqual({ min: '2026-11-08', max: '2027-11-08' });
  });

  it('splits the published report text into paragraphs', () => {
    expect(paragraphs('First line\ncontinues.\n\n  Second.  \n\n\n')).toEqual(['First line\ncontinues.', 'Second.']);
    expect(paragraphs(null)).toEqual([]);
  });

  it('V12: translates known check codes, sorts failures first and names the antivirus', () => {
    expect(CHECK_CODES.length).toBe(49);
    expect(checkKey('checkTitle', 'mac.filevault')).toBe('security.checkTitle.mac.filevault');
    expect(checkKey('checkAdvice', 'ssh.root_login')).toBe('security.checkAdvice.ssh.root_login');
    expect(checkKey('checkTitle', 'future.check')).toBeNull();
    const sorted = sortChecks([
      { code: 'b', severity: 'low', status: 'pass', evidence: null, failingSince: null },
      { code: 'c', severity: 'low', status: 'fail', evidence: null, failingSince: null },
      { code: 'a', severity: 'high', status: 'fail', evidence: null, failingSince: null },
    ]);
    expect(sorted.map((c) => c.code)).toEqual(['a', 'c', 'b']);
    expect(stateKey('check', 'fail')).toBe('security.states.check.fail');
    const server = { antivirusEngine: 'xprotect', antivirusInstalled: 1 } as never;
    expect(antivirusName(server)).toBe('XProtect');
    expect(antivirusName({ antivirusEngine: 'clamav', antivirusInstalled: 0 } as never)).toBeNull();
  });

  it('normalizes vulnerability coverage states, reason keys and uncovered server counts', () => {
    expect(vulnCoverageState('supported')).toBe('supported');
    expect(vulnCoverageState('partial')).toBe('partial');
    expect(vulnCoverageState('unsupported')).toBe('unsupported');
    expect(vulnCoverageState(null)).toBe('pending');
    expect(vulnCoverageState(undefined)).toBe('pending');
    expect(vulnCoverageState('unexpected')).toBe('pending');

    expect(stateKey('vulnCoverage', vulnCoverageState(null))).toBe('security.states.vulnCoverage.pending');
    expect(vulnCoverageReasonKey('fixes_and_states')).toBe('security.vulnCoverageReason.fixes_and_states');
    expect(vulnCoverageReasonKey('fixes_only')).toBe('security.vulnCoverageReason.fixes_only');
    expect(vulnCoverageReasonKey('no_adapter')).toBe('security.vulnCoverageReason.no_adapter');
    expect(vulnCoverageReasonKey('version_unsupported')).toBe('security.vulnCoverageReason.version_unsupported');
    expect(vulnCoverageReasonKey(null)).toBeNull();
    expect(vulnCoverageReasonKey('unknown_reason')).toBeNull();

    expect(
      uncoveredServersCount([
        { vulnCoverage: 'supported' },
        { vulnCoverage: 'partial' },
        { vulnCoverage: 'unsupported' },
        { vulnCoverage: null },
        {},
      ]),
    ).toBe(3);
  });
});

describe('SecurityPageComponent email notices', () => {
  // The page loads in its constructor with plain promises; let them resolve before asserting.
  async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  let get: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;

  function configure(prefs: Record<string, unknown> | null) {
    get = vi.fn().mockImplementation(async (endpoint: string) => {
      if (endpoint === 'customer-portal/cyber-security/accounts') {
        return { data: { items: [] } };
      }
      if (endpoint === 'customer-portal/cyber-security/notification-preferences') {
        return prefs ? { data: prefs } : { data: null };
      }
      return { data: null };
    });
    put = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        SecurityPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'pt-BR': pt },
          translocoConfig: { availableLangs: ['pt-BR'], defaultLang: 'pt-BR' },
          preloadLangs: true,
        }),
      ],
      providers: [{ provide: ApiService, useValue: { get, put } }],
    });
  }

  beforeEach(() => {
    configure(null);
  });

  it('hides the email notices card when available is falsy', async () => {
    configure({ urgent: 0, resolved: 0, email: 'ops@example.com', available: 0 });
    const fixture = TestBed.createComponent(SecurityPageComponent);
    await settle(fixture);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.notifications-card')).toBeNull();
  });

  it('renders email notices when available and sends PUT with category on toggle', async () => {
    configure({ urgent: 1, resolved: 0, email: 'sec@example.com', available: 1 });
    put.mockResolvedValueOnce({
      data: { urgent: false, resolved: false, email: 'sec@example.com', available: true },
    });
    put.mockResolvedValueOnce({
      data: { urgent: false, resolved: true, email: 'sec@example.com', available: true },
    });

    const fixture = TestBed.createComponent(SecurityPageComponent);
    await settle(fixture);

    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector('.notifications-card');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('sec@example.com');

    const urgentSwitch = el.querySelector('[data-testid="notice-toggle-urgent"] button[role="switch"]') as HTMLButtonElement;
    expect(urgentSwitch.getAttribute('aria-checked')).toBe('true');
    urgentSwitch.click();
    await settle(fixture);

    expect(put).toHaveBeenCalledWith('customer-portal/cyber-security/notification-preferences', {
      category: 'urgent',
      email: false,
    });
    expect(urgentSwitch.getAttribute('aria-checked')).toBe('false');

    const resolvedSwitch = el.querySelector('[data-testid="notice-toggle-resolved"] button[role="switch"]') as HTMLButtonElement;
    expect(resolvedSwitch.getAttribute('aria-checked')).toBe('false');
    resolvedSwitch.click();
    await settle(fixture);

    expect(put).toHaveBeenCalledWith('customer-portal/cyber-security/notification-preferences', {
      category: 'resolved',
      email: true,
    });
    expect(resolvedSwitch.getAttribute('aria-checked')).toBe('true');
  });

  it('shows no-email hint when email is null and reverts with error on PUT failure', async () => {
    configure({ urgent: false, resolved: true, email: null, available: true });
    put.mockRejectedValueOnce(new Error('network error'));

    const fixture = TestBed.createComponent(SecurityPageComponent);
    await settle(fixture);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.notifications-card')?.textContent).toContain(pt['security.notifications.noEmail']);

    const urgentSwitch = el.querySelector('[data-testid="notice-toggle-urgent"] button[role="switch"]') as HTMLButtonElement;
    expect(urgentSwitch.getAttribute('aria-checked')).toBe('false');
    urgentSwitch.click();
    await settle(fixture);

    expect(urgentSwitch.getAttribute('aria-checked')).toBe('false');
    expect(el.querySelector('.notifications-error')?.textContent).toContain(pt['security.notifications.saveFailed']);
  });
});
