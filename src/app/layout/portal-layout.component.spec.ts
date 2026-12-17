import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../core/auth/auth.service';
import { PortalI18nService } from '../core/i18n/portal-i18n.service';
import { PortalNavigationService } from '../core/navigation/portal-navigation.service';
import { TenantBrandService } from '../core/theme/tenant-brand.service';
import { ThemeService } from '../core/theme/theme.service';
import { PortalLayoutComponent } from './portal-layout.component';

describe('PortalLayoutComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PortalLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false }) } },
        { provide: AuthService, useValue: { user: signal(null), signOut: vi.fn() } },
        { provide: PortalI18nService, useValue: { language: signal('en-US'), t: (key: string) => key } },
        { provide: ThemeService, useValue: { scheme: signal('light'), toggle: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(PortalLayoutComponent, { set: { template: '' } });
  });

  it('loads the tenant brand for a GED-only navigation', async () => {
    const navigation = { hidden: signal(new Set(['internet'])), load: vi.fn().mockResolvedValue(undefined) };
    const brand = { brand: signal(null), load: vi.fn().mockResolvedValue(undefined) };
    TestBed.overrideProvider(PortalNavigationService, { useValue: navigation });
    TestBed.overrideProvider(TenantBrandService, { useValue: brand });

    TestBed.createComponent(PortalLayoutComponent);
    await Promise.resolve();
    await Promise.resolve();

    expect(navigation.load).toHaveBeenCalledOnce();
    expect(brand.load).toHaveBeenCalledOnce();
  });
});
