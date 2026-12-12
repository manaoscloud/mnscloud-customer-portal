import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../services/api.service';
import { filterMenu, PortalNavigationService, sectionOf } from './portal-navigation.service';

const MENU = [
  {
    title: 'overview',
    items: [{ path: '/dashboard' }, { path: '/ged' }, { path: '/dns' }, { path: '/security' }],
  },
  { title: 'account', items: [{ path: '/users' }] },
];

function service(get: (endpoint: string) => Promise<unknown>) {
  TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: { get } }] });
  return TestBed.inject(PortalNavigationService);
}

describe('portal navigation', () => {
  it('maps menu paths to section keys', () => {
    expect(sectionOf('/ged')).toBe('ged');
    expect(sectionOf('crm/workspaces')).toBe('crm');
  });

  it('hides only sections marked not visible and drops empty groups', () => {
    const result = filterMenu(MENU, new Set(['ged', 'users']));
    expect(result.map((group) => group.title)).toEqual(['overview']);
    expect(result[0].items.map((item) => item.path)).toEqual(['/dashboard', '/dns', '/security']);
  });

  it('keeps sections the API does not list', async () => {
    const nav = service(() =>
      Promise.resolve({
        data: {
          items: [
            { section: 'ged', visible: false },
            { section: 'dns', visible: true },
          ],
        },
      }),
    );
    await nav.load();
    expect([...nav.hidden()]).toEqual(['ged']);
    expect(filterMenu(MENU, nav.hidden())[0].items.map((item) => item.path)).toContain('/security');
  });

  it('keeps existing sections but hides provider when the request fails', async () => {
    const nav = service(() => Promise.reject(new Error('unavailable')));
    await nav.load();
    expect([...nav.hidden()]).toEqual(['isp-provider']);
  });

  it('keeps /connected-apps visible in the account section even when role-restricted entries are hidden', () => {
    expect(sectionOf('/connected-apps')).toBe('connected-apps');
    const accountMenu = [
      {
        title: 'nav.section.account',
        items: [{ path: '/users' }, { path: '/connected-apps' }, { path: '/profile' }],
      },
    ];
    const filtered = filterMenu(accountMenu, new Set(['users']));
    expect(filtered[0].items.map((item) => item.path)).toEqual(['/connected-apps', '/profile']);
  });
});


describe('provider navigation publication gate', () => {
  it('starts hidden and stays hidden with no published accounts', async () => {
    const nav = service(() => Promise.resolve({ data: { items: [] } }));
    expect(nav.hidden().has('isp-provider')).toBe(true);
    await nav.load();
    expect(nav.hidden().has('isp-provider')).toBe(true);
  });

  it('requires a published account even when navigation reports visible', async () => {
    const nav = service(endpoint => Promise.resolve({ data: { items: endpoint.includes('/navigation')
      ? [{ section: 'isp-provider', visible: true }] : [] } }));
    await nav.load();
    expect(nav.hidden().has('isp-provider')).toBe(true);
  });

  it('reveals the entry only after a successful account probe', async () => {
    const nav = service(endpoint => Promise.resolve({ data: { items: endpoint.includes('/isp/accounts?')
      ? [{ IanUUID: 'example-account' }] : [] } }));
    await nav.load();
    expect(nav.hidden().has('isp-provider')).toBe(false);
  });

  it('honors an explicit navigation denial even with a published account', async () => {
    const nav = service(endpoint => Promise.resolve({ data: { items: endpoint.includes('/navigation')
      ? [{ section: 'isp-provider', visible: false }] : [{ IanUUID: 'example-account' }] } }));
    await nav.load();
    expect(nav.hidden().has('isp-provider')).toBe(true);
  });
});
