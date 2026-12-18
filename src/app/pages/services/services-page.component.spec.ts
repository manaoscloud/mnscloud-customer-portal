import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiService } from '../../services/api.service';
import {
  canChangePlan,
  canOpenWebsite,
  canOpenVoip,
  kindIcon,
  kindLabelKey,
  offerText,
  ServicesPageComponent,
  type PortalOffer,
  type PortalOrder,
} from './services-page.component';

const offer = (
  texts: PortalOffer['texts'],
  overrides: Partial<PortalOffer> = {},
): PortalOffer => ({
  slug: 'vps-start',
  kind: 'vps',
  currency: 'BRL',
  price: 99.9,
  setupFee: 0,
  cycle: 'monthly',
  trialDays: 0,
  approvalRequired: false,
  texts,
  ...overrides,
});

const order = (overrides: Partial<PortalOrder> = {}): PortalOrder => ({
  orderUUID: 'ord-1',
  id: '1001',
  offerName: 'PABX Start',
  kind: 'pabx',
  currency: 'BRL',
  price: 120,
  cycle: 'monthly',
  firstAmount: 120,
  trialDays: 0,
  status: 'active',
  chargeStatus: 'paid',
  expiresAt: null,
  dateCreated: '2026-12-01T10:00:00Z',
  cancelOption: 'end_of_cycle',
  planChangeOption: 'none',
  ...overrides,
});

describe('offerText', () => {
  it('uses the portal language when the offer has it', () => {
    expect(
      offerText(offer({ 'pt-BR': { name: 'Servidor' }, 'en-US': { name: 'Server' } }), 'en-US')
        .name,
    ).toBe('Server');
  });

  it('falls back to pt-BR, then English, then Spanish, then the slug', () => {
    expect(offerText(offer({ 'pt-BR': { name: 'Servidor' } }), 'es-ES').name).toBe('Servidor');
    expect(offerText(offer({ 'es-ES': { name: 'Servidor ES' } }), 'en-US').name).toBe(
      'Servidor ES',
    );
    expect(offerText(offer({}), 'pt-BR').name).toBe('vps-start');
  });
});

describe('cancel confirmations', () => {
  it('exist only for the options the customer can use now', async () => {
    const { CANCEL_CONFIRM } = await import('./services-page.component');
    expect(Object.keys(CANCEL_CONFIRM).sort()).toEqual(['end_of_cycle', 'unpaid', 'withdrawal']);
  });
});

describe('plan change names', () => {
  it('use the portal language, then pt-BR, English, Spanish and the fallback', async () => {
    const { textsName } = await import('./services-page.component');
    expect(textsName({ 'en-US': { name: 'Big' }, 'pt-BR': { name: 'Grande' } }, 'en-US', 'x')).toBe(
      'Big',
    );
    expect(textsName({ 'pt-BR': { name: 'Grande' } }, 'es-ES', 'x')).toBe('Grande');
    expect(textsName(null, 'pt-BR', 'vps-2')).toBe('vps-2');
    expect(textsName({ 'pt-BR': { name: '' } }, 'pt-BR', 'vps-2')).toBe('vps-2');
  });
});

describe('service kind helpers', () => {
  it('maps each kind to its icon and translation key', () => {
    expect(kindIcon('vps')).toBe('dns');
    expect(kindIcon('pabx')).toBe('phone_in_talk');
    expect(kindIcon('site')).toBe('web');
    expect(kindIcon('webhost')).toBe('language');
    expect(kindIcon(null)).toBe('language');

    expect(kindLabelKey('vps')).toBe('services.kind.vps');
    expect(kindLabelKey('webhost')).toBe('services.kind.webhost');
    expect(kindLabelKey('pabx')).toBe('services.kind.pabx');
    expect(kindLabelKey('site')).toBe('services.kind.site');
    expect(kindLabelKey('other')).toBeNull();
  });

  it('disallows plan change for pabx and site orders and opens VoIP only for active pabx orders', () => {
    expect(canChangePlan(order({ kind: 'vps', planChangeOption: 'available' }), true)).toBe(true);
    expect(canChangePlan(order({ kind: 'pabx', planChangeOption: 'available' }), true)).toBe(false);
    expect(canChangePlan(order({ kind: 'site', planChangeOption: 'available' }), true)).toBe(false);
    expect(canChangePlan(order({ kind: 'site', planChangeOption: 'scheduled' }), true)).toBe(false);
    expect(canChangePlan(order({ kind: 'vps', planChangeOption: 'available' }), false)).toBe(false);

    expect(canOpenVoip(order({ kind: 'pabx', status: 'active' }))).toBe(true);
    expect(canOpenVoip(order({ kind: 'pabx', status: 'provisioning' }))).toBe(false);
    expect(canOpenVoip(order({ kind: 'vps', status: 'active' }))).toBe(false);

    expect(canOpenWebsite(order({ kind: 'site', status: 'active', websiteSitesRead: true }))).toBe(true);
    expect(canOpenWebsite(order({ kind: 'site', status: 'active', websiteSitesRead: false }))).toBe(false);
    expect(canOpenWebsite(order({ kind: 'site', status: 'provisioning', websiteSitesRead: true }))).toBe(false);
  });
});

describe('ServicesPageComponent site rendering', () => {
  it('shows the site label and website link only for an active permitted site order', async () => {
    const apiGet = vi.fn((path: string) => {
      if (path === 'customer-portal/orders') {
        return Promise.resolve({
          data: {
            items: [
              order({ orderUUID: 'site-active', kind: 'site', offerName: 'Site Pro', websiteSitesRead: true }),
              order({ orderUUID: 'site-hidden', kind: 'site', offerName: 'Site Hidden', websiteSitesRead: false }),
            ],
          },
        });
      }
      if (path === 'customer-portal/offers') return Promise.resolve({ data: { canOrder: true, items: [] } });
      return Promise.reject(new Error(`unexpected GET ${path}`));
    });

    TestBed.configureTestingModule({
      imports: [
        ServicesPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRouter([]), { provide: ApiService, useValue: { get: apiGet } }],
    });

    const fixture = TestBed.createComponent(ServicesPageComponent);
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Website');
    expect(el.querySelector('a[href="/website"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Change plan');
  });
});

describe('ServicesPageComponent PABX rendering', () => {
  it('shows PABX label, icon, extensions included, VoIP link on active orders, and no plan change', async () => {
    const apiGet = vi.fn((path: string) => {
      if (path === 'customer-portal/orders') {
        return Promise.resolve({
          data: {
            items: [
              order({
                orderUUID: 'ord-pabx-active',
                id: '2001',
                offerName: 'PABX Pro',
                kind: 'pabx',
                status: 'active',
                planChangeOption: 'available',
              }),
              order({
                orderUUID: 'ord-pabx-prov',
                id: '2002',
                offerName: 'PABX Pending',
                kind: 'pabx',
                status: 'provisioning',
              }),
            ],
          },
        });
      }
      if (path === 'customer-portal/offers') {
        return Promise.resolve({
          data: {
            canOrder: true,
            items: [
              offer(
                { 'en-US': { name: 'PABX Pro' } },
                { slug: 'pabx-pro', kind: 'pabx', extensionsLimit: 15 },
              ),
            ],
          },
        });
      }
      return Promise.reject(new Error(`unexpected GET ${path}`));
    });

    TestBed.configureTestingModule({
      imports: [
        ServicesPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRouter([]), { provide: ApiService, useValue: { get: apiGet } }],
    });

    const fixture = TestBed.createComponent(ServicesPageComponent);
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('PABX');
    expect(text).toContain('15 extensions included');
    expect(text).toContain('phone_in_talk');
    expect(text).not.toContain('Change plan');

    const voipLinks = Array.from(el.querySelectorAll('a[href="/voip"]'));
    expect(voipLinks.length).toBe(1);
    expect(voipLinks[0].textContent).toContain('Manage PABX');
  });
});
