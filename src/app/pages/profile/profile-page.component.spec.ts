import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import { AuthService } from '../../core/auth/auth.service';
import type { CustomerPortalUser } from '../../models/session.model';
import { ApiService } from '../../services/api.service';
import { ProfilePageComponent } from './profile-page.component';

function makeUser(mustChangePassword: boolean): CustomerPortalUser {
  return {
    uuid: 'user-1',
    customerUUID: 'cust-1',
    environmentUUID: 'env-1',
    name: 'Test User',
    email: 'user@example.com',
    username: 'testuser',
    role: 'CUSTOMER_USER',
    mustChangePassword,
    tokenUUID: 'tok-1',
  };
}

describe('ProfilePageComponent password change returnUrl', () => {
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;
  let markPasswordChanged: ReturnType<typeof vi.fn>;
  let userSignal: ReturnType<typeof signal<CustomerPortalUser | null>>;

  function setup(mustChangePassword: boolean, returnUrl?: string) {
    apiGet = vi.fn().mockResolvedValue({ data: { item: { CustomerName: 'Acme' } } });
    apiPost = vi.fn().mockResolvedValue({ status: 'success' });
    userSignal = signal<CustomerPortalUser | null>(makeUser(mustChangePassword));
    markPasswordChanged = vi.fn(() => {
      const current = userSignal();
      if (current) userSignal.set({ ...current, mustChangePassword: false });
    });

    TestBed.configureTestingModule({
      imports: [
        ProfilePageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { get: apiGet, post: apiPost } },
        {
          provide: AuthService,
          useValue: { user: userSignal.asReadonly(), markPasswordChanged },
        },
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
    TestBed.resetTestingModule();
  });

  it('resumes a validated returnUrl after mandatory password change succeeds', async () => {
    const returnUrl = '/oauth/consent?request=opaque.req_1%2B2';
    setup(true, returnUrl);
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.form.setValue({
      currentPassword: 'temporary-password',
      newPassword: 'new-strong-password',
      confirmPassword: 'new-strong-password',
    });

    await fixture.componentInstance.changePassword();

    expect(apiPost).toHaveBeenCalledWith('customer-portal/auth/password', {
      currentPassword: 'temporary-password',
      newPassword: 'new-strong-password',
    });
    expect(markPasswordChanged).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith(returnUrl);
  });

  it('stays on profile when returnUrl is unsafe even during mandatory password change', async () => {
    setup(true, 'https://evil.example/steal');
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.form.setValue({
      currentPassword: 'temporary-password',
      newPassword: 'new-strong-password',
      confirmPassword: 'new-strong-password',
    });

    await fixture.componentInstance.changePassword();

    expect(markPasswordChanged).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('stays on profile for voluntary password changes or when password change fails', async () => {
    setup(false, '/oauth/consent?request=opaque.req');
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.form.setValue({
      currentPassword: 'current-password',
      newPassword: 'new-strong-password',
      confirmPassword: 'new-strong-password',
    });

    await fixture.componentInstance.changePassword();
    expect(navigateByUrl).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    setup(true, '/oauth/consent?request=opaque.req');
    apiPost.mockRejectedValueOnce(new Error('Current password is wrong'));
    const failRouter = TestBed.inject(Router);
    const failNav = vi.spyOn(failRouter, 'navigateByUrl').mockResolvedValue(true);

    const failFixture = TestBed.createComponent(ProfilePageComponent);
    failFixture.detectChanges();
    await failFixture.whenStable();

    failFixture.componentInstance.form.setValue({
      currentPassword: 'wrong-password',
      newPassword: 'new-strong-password',
      confirmPassword: 'new-strong-password',
    });

    await failFixture.componentInstance.changePassword();
    expect(failFixture.componentInstance.failed()).toBe(true);
    expect(failNav).not.toHaveBeenCalled();
  });
});
