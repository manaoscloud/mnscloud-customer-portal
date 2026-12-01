import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../public/i18n/en-US.json';
import { ApiError } from '../../services/api.service';
import { ConsentPageComponent } from './consent-page.component';
import type { OauthConsentRequest } from './oauth.model';
import { OauthService } from './oauth.service';

const CONSENT_DATA: OauthConsentRequest = {
  clientName: 'Example Assistant',
  redirectHost: 'assistant.example.com',
  scopes: ['mcp:read'],
  requestedScopes: ['mcp:read', 'mcp:write'],
  environmentUUID: '11111111-2222-4333-8444-555555555555',
  customerUUID: '66666666-7777-4888-8999-aaaaaaaaaaaa',
  tenantName: 'Example Telecom',
  customerName: 'Acme Customer',
};

describe('ConsentPageComponent', () => {
  let getConsentRequest: ReturnType<typeof vi.fn>;
  let decideConsent: ReturnType<typeof vi.fn>;
  let queryParams$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function setup(initialRequest?: string) {
    getConsentRequest = vi.fn().mockResolvedValue(CONSENT_DATA);
    decideConsent = vi.fn().mockResolvedValue({
      redirectUrl: 'https://assistant.example.com/callback?code=code-1&state=st-1',
    });
    queryParams$ = new BehaviorSubject(
      convertToParamMap(initialRequest === undefined ? {} : { request: initialRequest }),
    );

    TestBed.configureTestingModule({
      imports: [
        ConsentPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: OauthService, useValue: { getConsentRequest, decideConsent } },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams$.asObservable() } },
      ],
    });
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders client, destination, tenant, customer, and read-only access with no write toggle', async () => {
    const token = 'opaque.jwt_token-123';
    setup(token);

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getConsentRequest).toHaveBeenCalledWith(token);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Example Assistant');
    expect(el.textContent).toContain('assistant.example.com');
    expect(el.textContent).toContain('Example Telecom');
    expect(el.textContent).toContain('Acme Customer');
    expect(el.textContent).toContain(en['oauth.consent.readOnly']);
    expect(el.textContent).toContain('mcp:read');
    expect(el.querySelector('input[type="checkbox"], mat-checkbox, mat-slide-toggle')).toBeNull();
  });

  it('submits approve and navigates to returned redirectUrl while preventing duplicate submission', async () => {
    const token = 'opaque.approve-token';
    setup(token);

    let resolveDecision!: (value: { redirectUrl: string }) => void;
    decideConsent.mockReturnValue(
      new Promise((resolve) => {
        resolveDecision = resolve;
      }),
    );

    const fixture = TestBed.createComponent(ConsentPageComponent);
    const navigateTo = vi.fn();
    fixture.componentInstance.navigateTo = navigateTo;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const firstCall = fixture.componentInstance.decide(true);
    const secondCall = fixture.componentInstance.decide(true);
    fixture.detectChanges();

    expect(decideConsent).toHaveBeenCalledTimes(1);
    expect(decideConsent).toHaveBeenCalledWith(token, true, false);
    expect(fixture.componentInstance.submitting()).toBe(true);

    resolveDecision({ redirectUrl: 'https://assistant.example.com/callback?code=xyz' });
    await Promise.all([firstCall, secondCall]);
    fixture.detectChanges();

    expect(navigateTo).toHaveBeenCalledWith('https://assistant.example.com/callback?code=xyz');

    await fixture.componentInstance.decide(true);
    expect(decideConsent).toHaveBeenCalledTimes(1);
  });

  it('submits explicit deny and navigates to the access_denied redirectUrl', async () => {
    const token = 'opaque.deny-token';
    setup(token);
    decideConsent.mockResolvedValue({
      redirectUrl: 'https://assistant.example.com/callback?error=access_denied',
    });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    const navigateTo = vi.fn();
    fixture.componentInstance.navigateTo = navigateTo;
    fixture.detectChanges();
    await fixture.whenStable();

    await fixture.componentInstance.decide(false);

    expect(decideConsent).toHaveBeenCalledWith(token, false, false);
    expect(navigateTo).toHaveBeenCalledWith(
      'https://assistant.example.com/callback?error=access_denied',
    );
  });

  it('shows a localized terminal error when request query parameter is missing', async () => {
    setup(undefined);

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getConsentRequest).not.toHaveBeenCalled();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['oauth.consent.invalidRequest']);
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('shows a localized terminal error when the request is expired or invalid', async () => {
    setup('expired.token');
    getConsentRequest.mockRejectedValue(
      new ApiError('The authorization request expired or is invalid.', 400, 'OAUTH_REQUEST_INVALID'),
    );

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['oauth.consent.invalidRequest']);
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('shows a localized error when loading or submitting fails unexpectedly', async () => {
    setup('valid.token');
    decideConsent.mockRejectedValue(new ApiError('Authorization refused.', 403, 'OAUTH_AUTHORIZE_REFUSED'));

    const fixture = TestBed.createComponent(ConsentPageComponent);
    const navigateTo = vi.fn();
    fixture.componentInstance.navigateTo = navigateTo;
    fixture.detectChanges();
    await fixture.whenStable();

    await fixture.componentInstance.decide(true);
    fixture.detectChanges();

    expect(navigateTo).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(en['oauth.consent.failed']);
    expect(fixture.componentInstance.submitting()).toBe(false);
  });

  it('turns expired decision errors into the terminal invalid-request state', async () => {
    setup('expiring.token');
    decideConsent.mockRejectedValue(
      new ApiError('The authorization request expired or is invalid.', 400, 'OAUTH_REQUEST_INVALID'),
    );

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    await fixture.componentInstance.decide(true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(en['oauth.consent.invalidRequest']);
    expect(fixture.componentInstance.details()).toBeNull();
  });

  it('rejects non-http(s) redirectUrl values returned by the server', async () => {
    setup('valid.token');
    decideConsent.mockResolvedValue({ redirectUrl: 'javascript:alert(1)' });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    const navigateTo = vi.fn();
    fixture.componentInstance.navigateTo = navigateTo;
    fixture.detectChanges();
    await fixture.whenStable();

    await fixture.componentInstance.decide(true);
    fixture.detectChanges();

    expect(navigateTo).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(en['oauth.consent.failed']);
  });

  it('hides the mcp:write checkbox when allowWrite is explicitly false', async () => {
    setup('no-write.token');
    getConsentRequest.mockResolvedValue({ ...CONSENT_DATA, allowWrite: false });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('input[type="checkbox"], mat-checkbox, mat-slide-toggle')).toBeNull();
  });

  it('shows an optional unchecked mcp:write checkbox when allowWrite is true and submits write: false by default', async () => {
    const token = 'allow-write.default-off';
    setup(token);
    getConsentRequest.mockResolvedValue({ ...CONSENT_DATA, allowWrite: true });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    const navigateTo = vi.fn();
    fixture.componentInstance.navigateTo = navigateTo;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(false);
    expect(el.textContent).toContain(en['oauth.consent.allowWrite']);
    expect(el.textContent).toContain(en['oauth.consent.allowWriteHint']);

    await fixture.componentInstance.decide(true);

    expect(decideConsent).toHaveBeenCalledWith(token, true, false);
    expect(navigateTo).toHaveBeenCalled();
  });

  it('sends write: true when allowWrite is true and the user checks mcp:write before approving', async () => {
    const token = 'allow-write.checked';
    setup(token);
    getConsentRequest.mockResolvedValue({ ...CONSENT_DATA, allowWrite: true });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    const navigateTo = vi.fn();
    fixture.componentInstance.navigateTo = navigateTo;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.writeEnabled()).toBe(true);
    expect(el.querySelector('.scopes')?.textContent).toContain('mcp:write');

    await fixture.componentInstance.decide(true);

    expect(decideConsent).toHaveBeenCalledWith(token, true, true);
    expect(navigateTo).toHaveBeenCalled();
  });

  it('sends write: false on deny even if the mcp:write checkbox was checked', async () => {
    const token = 'allow-write.deny';
    setup(token);
    getConsentRequest.mockResolvedValue({ ...CONSENT_DATA, allowWrite: true });
    decideConsent.mockResolvedValue({
      redirectUrl: 'https://assistant.example.com/callback?error=access_denied',
    });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.componentInstance.navigateTo = vi.fn();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const checkbox = (fixture.nativeElement as HTMLElement).querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.writeEnabled()).toBe(true);

    await fixture.componentInstance.decide(false);

    expect(decideConsent).toHaveBeenCalledWith(token, false, false);
  });

  it('resets the mcp:write toggle when a new consent request loads', async () => {
    setup('first.token');
    getConsentRequest.mockResolvedValue({ ...CONSENT_DATA, allowWrite: true });

    const fixture = TestBed.createComponent(ConsentPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.writeEnabled.set(true);
    queryParams$.next(convertToParamMap({ request: 'second.token' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.writeEnabled()).toBe(false);
  });
});
