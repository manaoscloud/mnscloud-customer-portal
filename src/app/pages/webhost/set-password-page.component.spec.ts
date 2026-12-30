import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiService } from '../../services/api.service';
import { TenantBrandService, type TenantBrand } from '../../core/theme/tenant-brand.service';
import { SetPasswordPageComponent } from './set-password-page.component';

describe('SetPasswordPageComponent', () => {
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;
  const loadPublic = vi.fn();
  const brandSignal = signal<TenantBrand | null>(null);
  const originalLanguage = navigator.language;

  beforeEach(() => {
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
    apiGet = vi.fn().mockResolvedValue({
      status: 'success',
      data: { emailAddress: 'contato@example.com', brand: 'Example Hosting' },
    });
    apiPost = vi.fn().mockResolvedValue({ status: 'success' });
    loadPublic.mockReset().mockResolvedValue(undefined);
    brandSignal.set(null);
    TestBed.configureTestingModule({
      imports: [
        SetPasswordPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: ApiService, useValue: { get: apiGet, post: apiPost } },
        {
          provide: TenantBrandService,
          useValue: { loadPublic, brand: brandSignal.asReadonly() },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ token: 'token-123456789012345678901234567890' }) } },
        },
      ],
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'language', { value: originalLanguage, configurable: true });
    TestBed.resetTestingModule();
  });

  async function create() {
    const fixture = TestBed.createComponent(SetPasswordPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(apiGet).toHaveBeenCalled());
    fixture.detectChanges();
    return fixture;
  }

  it('loads a valid token and shows the mailbox and tenant brand', async () => {
    const fixture = await create();
    expect(fixture.componentInstance.state()).toBe('ready');
    expect(loadPublic).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('contato@example.com');
    expect(fixture.nativeElement.textContent).toContain('Example Hosting');
    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/public/webhost/password-token/token-123456789012345678901234567890',
    );
    fixture.destroy();
  });

  it('shows a generic invalid state when the token cannot be read', async () => {
    apiGet.mockRejectedValueOnce(new Error('not found'));
    const fixture = await create();
    expect(fixture.componentInstance.state()).toBe('invalid');
    expect(fixture.nativeElement.textContent).toContain('Invalid or expired link');
    fixture.destroy();
  });

  it('does not submit mismatched passwords', async () => {
    const fixture = await create();
    fixture.componentInstance.form.setValue({ password: 'a-strong-password', confirmation: 'different-password' });
    await fixture.componentInstance.submit();
    fixture.componentRef.changeDetectorRef.detectChanges();
    expect(apiPost).not.toHaveBeenCalled();
    expect(fixture.componentInstance.passwordMismatch()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('The passwords do not match');
    fixture.destroy();
  });

  it('rejects a password equal to the mailbox address with a translated error', async () => {
    const fixture = await create();
    fixture.componentInstance.form.setValue({
      password: 'contato@example.com',
      confirmation: 'contato@example.com',
    });
    await fixture.componentInstance.submit();
    fixture.componentRef.changeDetectorRef.detectChanges();

    expect(apiPost).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('The password cannot be the mailbox address.');
    fixture.destroy();
  });

  it('uses public tenant branding before the token brand fallback', async () => {
    brandSignal.set({ name: 'Tenant Brand', logoUrl: 'https://example.test/tenant-logo.png', primaryColor: '#112233' });
    const fixture = await create();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Tenant Brand');
    expect(fixture.nativeElement.textContent).not.toContain('Example Hosting');
    expect(fixture.nativeElement.querySelector('img.brand-logo')?.getAttribute('src')).toBe(
      'https://example.test/tenant-logo.png',
    );
    fixture.destroy();
  });

  it('submits a matching password and shows the success message', async () => {
    const fixture = await create();
    fixture.componentInstance.form.setValue({ password: 'a-strong-password', confirmation: 'a-strong-password' });
    await fixture.componentInstance.submit();
    fixture.detectChanges();
    expect(apiPost).toHaveBeenCalledWith(
      'customer-portal/public/webhost/password-token/token-123456789012345678901234567890',
      { password: 'a-strong-password' },
    );
    expect(fixture.componentInstance.state()).toBe('success');
    expect(fixture.nativeElement.textContent).toContain('Your password has been set');
    fixture.destroy();
  });
});
