import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import type { OauthGrant } from '../oauth/oauth.model';
import { OauthService } from '../oauth/oauth.service';
import { ConnectedAppsPageComponent, GRANTS_PAGE_SIZE } from './connected-apps-page.component';

function makeGrant(id: string, overrides: Partial<OauthGrant> = {}): OauthGrant {
  return {
    uuid: id,
    clientName: `App ${id}`,
    clientUri: 'https://app.example.com',
    logoUri: null,
    scope: 'mcp:read',
    modules: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    lastUsedAt: null,
    expiresAt: '2027-01-30T10:00:00.000Z',
    ...overrides,
  };
}

describe('ConnectedAppsPageComponent', () => {
  let listGrants: ReturnType<typeof vi.fn>;
  let revokeGrant: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    listGrants = vi.fn().mockResolvedValue({
      items: [
        makeGrant('11111111-2222-4333-8444-555555555551', {
          clientName: 'Desk Assistant',
          modules: ['financial', 'support'],
          lastUsedAt: '2026-11-20T14:30:00.000Z',
        }),
        makeGrant('11111111-2222-4333-8444-555555555552', {
          clientName: 'CLI Reader',
          modules: null,
          lastUsedAt: null,
        }),
      ],
      total: 2,
      limit: GRANTS_PAGE_SIZE,
      offset: 0,
    });
    revokeGrant = vi.fn().mockResolvedValue({
      uuid: '11111111-2222-4333-8444-555555555551',
      status: 'revoked',
    });

    TestBed.configureTestingModule({
      imports: [
        ConnectedAppsPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [{ provide: OauthService, useValue: { listGrants, revokeGrant } }],
    });
  });

  it('renders connected apps fields including modules fallback and never-used state', async () => {
    const fixture = TestBed.createComponent(ConnectedAppsPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(listGrants).toHaveBeenCalledWith(GRANTS_PAGE_SIZE, 0);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Desk Assistant');
    expect(text).toContain('financial, support');
    expect(text).toContain('CLI Reader');
    expect(text).toContain(en['oauth.grants.allModules']);
    expect(text).toContain(en['oauth.grants.neverUsed']);
    expect(text).toContain('mcp:read');
  });

  it('renders empty and error states', async () => {
    listGrants.mockResolvedValueOnce({ items: [], total: 0, limit: GRANTS_PAGE_SIZE, offset: 0 });
    const fixture = TestBed.createComponent(ConnectedAppsPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(en['oauth.grants.empty']);

    listGrants.mockRejectedValueOnce(new Error('unavailable'));
    await fixture.componentInstance.load(0);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(en['oauth.grants.failed']);
  });

  it('supports next and previous pagination', async () => {
    const page1 = [makeGrant('grant-1')];
    const page2 = [makeGrant('grant-21')];
    listGrants
      .mockResolvedValueOnce({ items: page1, total: 21, limit: GRANTS_PAGE_SIZE, offset: 0 })
      .mockResolvedValueOnce({ items: page2, total: 21, limit: GRANTS_PAGE_SIZE, offset: 20 })
      .mockResolvedValueOnce({ items: page1, total: 21, limit: GRANTS_PAGE_SIZE, offset: 0 });

    const fixture = TestBed.createComponent(ConnectedAppsPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.currentPage()).toBe(1);
    expect(comp.totalPages()).toBe(2);
    expect(comp.hasPrevious()).toBe(false);
    expect(comp.hasNext()).toBe(true);

    await comp.goToPage(20);
    fixture.detectChanges();
    expect(listGrants).toHaveBeenLastCalledWith(GRANTS_PAGE_SIZE, 20);
    expect(comp.currentPage()).toBe(2);
    expect(comp.hasPrevious()).toBe(true);
    expect(comp.hasNext()).toBe(false);

    await comp.goToPage(0);
    fixture.detectChanges();
    expect(comp.currentPage()).toBe(1);
  });

  it('requires confirmation before revoking and moves back a page when the current page becomes empty', async () => {
    const page1 = [makeGrant('grant-1')];
    const page2Grant = makeGrant('grant-21');
    listGrants
      .mockResolvedValueOnce({ items: page1, total: 21, limit: GRANTS_PAGE_SIZE, offset: 0 })
      .mockResolvedValueOnce({ items: [page2Grant], total: 21, limit: GRANTS_PAGE_SIZE, offset: 20 })
      .mockResolvedValueOnce({ items: [], total: 20, limit: GRANTS_PAGE_SIZE, offset: 20 })
      .mockResolvedValueOnce({ items: page1, total: 20, limit: GRANTS_PAGE_SIZE, offset: 0 });

    const fixture = TestBed.createComponent(ConnectedAppsPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const comp = fixture.componentInstance;
    await comp.goToPage(20);
    fixture.detectChanges();

    comp.requestRevoke(page2Grant.uuid);
    expect(comp.confirmingUuid()).toBe(page2Grant.uuid);
    expect(revokeGrant).not.toHaveBeenCalled();

    comp.cancelRevoke();
    expect(comp.confirmingUuid()).toBeNull();

    comp.requestRevoke(page2Grant.uuid);
    await comp.confirmRevoke(page2Grant);
    fixture.detectChanges();

    expect(revokeGrant).toHaveBeenCalledWith(page2Grant.uuid);
    expect(listGrants).toHaveBeenNthCalledWith(3, GRANTS_PAGE_SIZE, 20);
    expect(listGrants).toHaveBeenNthCalledWith(4, GRANTS_PAGE_SIZE, 0);
    expect(comp.offset()).toBe(0);
    expect(comp.currentPage()).toBe(1);
    expect(comp.items()).toEqual(page1);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(en['oauth.grants.revoked']);
  });

  it('shows a localized error and preserves the current list when revocation fails', async () => {
    revokeGrant.mockRejectedValueOnce(new Error('boom'));

    const fixture = TestBed.createComponent(ConnectedAppsPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    const target = comp.items()[0];
    comp.requestRevoke(target.uuid);
    await comp.confirmRevoke(target);
    fixture.detectChanges();

    expect(comp.items()).toHaveLength(2);
    expect(comp.revokingUuid()).toBeNull();
    expect(comp.confirmingUuid()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      en['oauth.grants.revokeFailed'],
    );
  });
});
