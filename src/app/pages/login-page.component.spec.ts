import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../public/i18n/en-US.json';
import { AuthService } from '../core/auth/auth.service';
import type { CustomerPortalUser } from '../models/session.model';
import { LoginPageComponent } from './login-page.component';

describe('LoginPageComponent required fields', () => {
  let signIn: ReturnType<typeof vi.fn>;
  let userSignal: ReturnType<typeof signal<CustomerPortalUser | null>>;
  const originalLanguage = navigator.language;

  afterEach(() => {
    Object.defineProperty(navigator, 'language', { value: originalLanguage || 'en-US', configurable: true });
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  function setup(returnUrl?: string, mustChangePassword = false) {
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
    localStorage.clear();
    userSignal = signal<CustomerPortalUser | null>({
      uuid: 'user-1',
      customerUUID: 'cust-1',
      environmentUUID: 'env-1',
      name: 'Portal User',
      email: 'user@example.com',
      role: 'CUSTOMER_USER',
      mustChangePassword,
      tokenUUID: 'tok-1',
    });
    signIn = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [
        LoginPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { signIn, user: userSignal.asReadonly() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}),
            },
          },
        },
      ],
    });
  }

  beforeEach(() => {
    setup();
  });

  it('keeps Sign in enabled and reveals the missing fields instead of submitting', async () => {
    const fixture = TestBed.createComponent(LoginPageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    await fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(signIn).not.toHaveBeenCalled();
    expect(element.querySelectorAll('.mat-form-field-invalid').length).toBe(2);
    expect(element.textContent).toContain('Enter your username.');
    expect(document.activeElement?.getAttribute('formControlName')).toBe('login');
    fixture.nativeElement.remove();
  });

  it('focuses the password when only the password is missing', async () => {
    const fixture = TestBed.createComponent(LoginPageComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    fixture.componentInstance.form.controls.login.setValue('customer');

    await fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(signIn).not.toHaveBeenCalled();
    expect(document.activeElement?.getAttribute('formControlName')).toBe('password');
    fixture.nativeElement.remove();
  });

  it('resumes a validated returnUrl with the exact opaque consent query after sign-in', async () => {
    const target = '/oauth/consent?request=opaque.token_1%2B2%3D';
    TestBed.resetTestingModule();
    setup(target, false);
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginPageComponent);
    fixture.componentInstance.form.setValue({ login: 'customer', password: 'secret' });
    await fixture.componentInstance.submit();

    expect(signIn).toHaveBeenCalledWith('customer', 'secret');
    expect(navigateByUrl).toHaveBeenCalledWith(target);
  });

  it('falls back to /dashboard when returnUrl is missing or unsafe', async () => {
    for (const unsafe of [undefined, 'https://evil.example/x', '//evil.example/x', '/\\evil.example', '/auth/login']) {
      TestBed.resetTestingModule();
      setup(unsafe, false);
      const router = TestBed.inject(Router);
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const fixture = TestBed.createComponent(LoginPageComponent);
      fixture.componentInstance.form.setValue({ login: 'customer', password: 'secret' });
      await fixture.componentInstance.submit();

      expect(navigateByUrl).toHaveBeenCalledWith('/dashboard');
    }
  });

  it('carries a validated returnUrl through mandatory password change on /profile', async () => {
    const target = '/oauth/consent?request=opaque.pw-change';
    TestBed.resetTestingModule();
    setup(target, true);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LoginPageComponent);
    fixture.componentInstance.form.setValue({ login: 'customer', password: 'temporary-password' });
    await fixture.componentInstance.submit();

    expect(navigate).toHaveBeenCalledWith(['/profile'], { queryParams: { returnUrl: target } });
  });

  it('renders a link to the public /assinar signup page', () => {
    const fixture = TestBed.createComponent(LoginPageComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const link = el.querySelector('a[href="/assinar"]');
    expect(link).not.toBeNull();
    expect(link?.textContent).toContain('Sign up for internet');
  });
});
