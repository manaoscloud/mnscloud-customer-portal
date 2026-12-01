import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';

const JWT_KEY = 'mnscloud_customer_portal_jwt';
const USER_KEY = 'mnscloud_customer_portal_user';

function runGuard(url?: string) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const state = url === undefined ? ({} as never) : ({ url } as never);
  return TestBed.runInInjectionContext(() => authGuard({} as never, state));
}

describe('authGuard', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('redirects to the login page without a stored session', () => {
    const result = runGuard();

    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/auth/login');
  });

  it('preserves the requested internal URL and opaque consent query as returnUrl', () => {
    const target = '/oauth/consent?request=eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJwb3J0YWwifQ.sig_1-2%2B3';
    const result = runGuard(target) as UrlTree;

    expect(result).toBeInstanceOf(UrlTree);
    expect(result.queryParams['returnUrl']).toBe(target);
    expect(TestBed.inject(Router).serializeUrl(result)).toBe(
      `/auth/login?returnUrl=${encodeURIComponent(target)}`,
    );
  });

  it('omits unsafe or login-loop URLs from the redirect query', () => {
    for (const unsafe of ['https://evil.example/x', '//evil.example/x', '/\\evil.example', '/auth/login']) {
      TestBed.resetTestingModule();
      const result = runGuard(unsafe) as UrlTree;
      expect(TestBed.inject(Router).serializeUrl(result)).toBe('/auth/login');
    }
  });

  it('allows navigation with a stored token and user', () => {
    localStorage.setItem(JWT_KEY, 'placeholder-token');
    localStorage.setItem(USER_KEY, JSON.stringify({ uuid: 'user-1', email: 'user@example.com' }));

    expect(runGuard()).toBe(true);
  });

  it('drops a corrupted stored user instead of failing', () => {
    localStorage.setItem(JWT_KEY, 'placeholder-token');
    localStorage.setItem(USER_KEY, '{not json');

    expect(runGuard()).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(AuthService).user()).toBeNull();
    expect(localStorage.getItem(USER_KEY)).toBeNull();
  });
});
