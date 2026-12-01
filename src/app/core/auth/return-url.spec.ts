import { describe, expect, it } from 'vitest';
import {
  buildLoginRedirectUrl,
  DEFAULT_RETURN_URL,
  extractInternalReturnUrl,
  resolveReturnUrl,
  sanitizeReturnUrl,
} from './return-url';

describe('return-url helpers', () => {
  it('accepts internal router URLs and preserves opaque query strings verbatim', () => {
    const consentUrl = '/oauth/consent?request=eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJwb3J0YWwifQ.sig_1-2%2B3%3D';
    expect(sanitizeReturnUrl(consentUrl)).toBe(consentUrl);
    expect(sanitizeReturnUrl('/connected-apps')).toBe('/connected-apps');
    expect(sanitizeReturnUrl('/services?tab=active#top')).toBe('/services?tab=active#top');
    expect(resolveReturnUrl(consentUrl)).toBe(consentUrl);
  });

  it('rejects external, protocol-relative, backslash, control-char, and login-loop URLs', () => {
    const unsafe = [
      null,
      undefined,
      '',
      '   ',
      'https://evil.example/oauth/consent',
      'http://evil.example/oauth/consent',
      'javascript:alert(1)',
      'data:text/html,test',
      '//evil.example/oauth/consent',
      '///evil.example/oauth/consent',
      '/\\evil.example/oauth/consent',
      '\\/evil.example',
      '/oauth/consent\\evil',
      ' /oauth/consent',
      '/oauth/consent\n',
      '/\t/evil.example',
      '/auth/login',
      '/auth/login/',
      '/auth/login?returnUrl=%2Fdashboard',
      '/AUTH/LOGIN',
      '/dashboard/../auth/login',
    ];

    for (const candidate of unsafe) {
      expect(sanitizeReturnUrl(candidate), String(candidate)).toBeNull();
      expect(resolveReturnUrl(candidate), String(candidate)).toBe(DEFAULT_RETURN_URL);
    }
  });

  it('extracts internal URLs relative to root and subpath base URIs', () => {
    expect(
      extractInternalReturnUrl(
        'https://portal.example.com/',
        'https://portal.example.com/oauth/consent?request=tok.en%2B1',
      ),
    ).toBe('/oauth/consent?request=tok.en%2B1');

    expect(
      extractInternalReturnUrl(
        'https://portal.example.com/customer-portal/',
        'https://portal.example.com/customer-portal/oauth/consent?request=tok.en%2B1',
      ),
    ).toBe('/oauth/consent?request=tok.en%2B1');

    expect(
      extractInternalReturnUrl(
        'https://portal.example.com/customer-portal/',
        'https://portal.example.com/other-app/oauth/consent?request=tok',
      ),
    ).toBeNull();

    expect(
      extractInternalReturnUrl(
        'https://portal.example.com/',
        'https://other.example.com/oauth/consent?request=tok',
      ),
    ).toBeNull();
  });

  it('builds login redirect URLs preserving returnUrl and avoiding login loops', () => {
    const redirect = new URL(
      buildLoginRedirectUrl(
        'https://portal.example.com/customer-portal/',
        'https://portal.example.com/customer-portal/oauth/consent?request=abc.def_123%2B4',
      ),
    );
    expect(redirect.origin).toBe('https://portal.example.com');
    expect(redirect.pathname).toBe('/customer-portal/auth/login');
    expect(redirect.searchParams.get('returnUrl')).toBe('/oauth/consent?request=abc.def_123%2B4');

    const alreadyLogin = new URL(
      buildLoginRedirectUrl(
        'https://portal.example.com/',
        'https://portal.example.com/auth/login?returnUrl=%2Fdashboard',
      ),
    );
    expect(alreadyLogin.pathname).toBe('/auth/login');
    expect(alreadyLogin.searchParams.has('returnUrl')).toBe(false);
  });
});
