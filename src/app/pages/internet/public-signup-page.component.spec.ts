import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import { TenantBrandService, type TenantBrand } from '../../core/theme/tenant-brand.service';
import { IspSignupService } from './isp-signup.service';
import { PublicSignupPageComponent } from './public-signup-page.component';

describe('PublicSignupPageComponent', () => {
  const loadPublic = vi.fn();
  const listPlans = vi.fn();
  const brandSignal = signal<TenantBrand | null>(null);

  beforeEach(() => {
    loadPublic.mockReset().mockResolvedValue(undefined);
    listPlans.mockReset().mockResolvedValue([]);
    brandSignal.set({
      name: 'Fibra Example',
      logoUrl: 'https://example.test/logo.png',
      primaryColor: '#112233',
    });

    TestBed.configureTestingModule({
      imports: [
        PublicSignupPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: TenantBrandService,
          useValue: { loadPublic, brand: brandSignal.asReadonly() },
        },
        {
          provide: IspSignupService,
          useValue: { listPlans },
        },
      ],
    });
  });

  it('loads public branding without a session and renders the wizard in public mode', async () => {
    const fixture = TestBed.createComponent(PublicSignupPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(loadPublic).toHaveBeenCalledTimes(1);
    expect(listPlans).toHaveBeenCalledWith('public');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Fibra Example');
    expect(el.querySelector('img.brand-logo')?.getAttribute('src')).toBe(
      'https://example.test/logo.png',
    );
    expect(el.querySelector('mcp-isp-signup-wizard [data-mode="public"]')).not.toBeNull();
  });

  it('falls back to default MNSCloud brand when public context is unavailable', async () => {
    brandSignal.set(null);
    const fixture = TestBed.createComponent(PublicSignupPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('MNSCloud');
    expect(el.querySelector('img.brand-logo')).toBeNull();
  });
});
