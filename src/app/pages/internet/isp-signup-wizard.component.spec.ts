import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiError } from '../../services/api.service';
import { IspSignupWizardComponent } from './isp-signup-wizard.component';
import { IspSignupService } from './isp-signup.service';
import type { IspSignupPlan } from './isp-signup.model';

const PLAN: IspSignupPlan = {
  planUUID: 'plan-1',
  name: 'Fibra 500M',
  technology: 'FTTH',
  downloadKbps: 500000,
  uploadKbps: 250000,
  monthlyPrice: 99.9,
  installationFee: 0,
  fidelityMonths: 12,
  currency: 'BRL',
};

describe('IspSignupWizardComponent', () => {
  const listPlans = vi.fn();
  const checkCoverage = vi.fn();
  const getPlanContract = vi.fn();
  const submitPortalSignup = vi.fn();
  const submitPublicSignup = vi.fn();

  beforeEach(() => {
    listPlans.mockReset().mockResolvedValue([PLAN]);
    checkCoverage.mockReset().mockResolvedValue({ coverage: 'covered' });
    getPlanContract.mockReset().mockResolvedValue({
      revision: 1,
      body: 'Contract body text',
      hash: 'sha256-123',
      title: 'Adhesion Contract',
    });
    submitPortalSignup.mockReset().mockResolvedValue({
      subscriptionUUID: 'sub-1',
      subscriptionID: 101,
      status: 'pending',
      workOrderUUID: 'wo-1',
      coverage: 'covered',
    });
    submitPublicSignup.mockReset().mockResolvedValue({ state: 'received' });

    TestBed.configureTestingModule({
      imports: [
        IspSignupWizardComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: IspSignupService,
          useValue: {
            listPlans,
            checkCoverage,
            getPlanContract,
            submitPortalSignup,
            submitPublicSignup,
          },
        },
      ],
    });
  });

  function fillAddress(component: IspSignupWizardComponent): void {
    component.zip.set('01001-000');
    component.street.set('Rua Principal');
    component.number.set('100');
    component.district.set('Centro');
    component.city.set('São Paulo');
    component.state.set('SP');
  }

  it('completes the signed-in portal signup wizard across all 4 steps and requires acceptance', async () => {
    const fixture = TestBed.createComponent(IspSignupWizardComponent);
    fixture.componentRef.setInput('mode', 'portal');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(listPlans).toHaveBeenCalledWith('portal');
    expect(el.textContent).toContain('Fibra 500M');

    const selectBtn = el.querySelector('[data-testid="select-plan-btn"]') as HTMLButtonElement;
    selectBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.step()).toBe('address');
    fillAddress(fixture.componentInstance);
    await fixture.componentInstance.checkCoverage();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="coverage-banner"]')?.textContent).toContain('Covered!');

    await fixture.componentInstance.proceedToContract();
    fixture.detectChanges();

    expect(fixture.componentInstance.step()).toBe('contract');
    expect(getPlanContract).toHaveBeenCalledWith('portal', 'plan-1');
    expect(el.querySelector('[data-testid="contract-body"]')?.textContent).toContain(
      'Contract body text',
    );

    const submitBtn = el.querySelector('[data-testid="submit-signup-btn"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    await fixture.componentInstance.submit();
    expect(submitPortalSignup).not.toHaveBeenCalled();

    fixture.componentInstance.accepted.set(true);
    fixture.detectChanges();
    expect(submitBtn.disabled).toBe(false);

    const completedSpy = vi.fn();
    fixture.componentInstance.completed.subscribe(completedSpy);

    await fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(submitPortalSignup).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.step()).toBe('done');
    expect(el.querySelector('[data-testid="signup-step-done"]')?.textContent).toContain(
      'Pending activation',
    );
    expect(completedSpy).toHaveBeenCalledTimes(1);
  });

  it('shows ISP_SIGNUP_UNAVAILABLE when the plan ISP account has no contract template', async () => {
    getPlanContract.mockRejectedValue(
      new ApiError('Signup unavailable', 422, 'ISP_SIGNUP_UNAVAILABLE'),
    );
    const fixture = TestBed.createComponent(IspSignupWizardComponent);
    fixture.componentRef.setInput('mode', 'portal');
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.selectPlan(PLAN);
    fillAddress(fixture.componentInstance);
    await fixture.componentInstance.proceedToContract();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="contract-error"]')?.textContent).toContain(
      'Online signup for this plan is currently unavailable.',
    );
    const submitBtn = el.querySelector('[data-testid="submit-signup-btn"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it('validates customer fields in public mode and shows email access notice on completion', async () => {
    checkCoverage.mockResolvedValue({ coverage: 'manual' });
    const fixture = TestBed.createComponent(IspSignupWizardComponent);
    fixture.componentRef.setInput('mode', 'public');
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.selectPlan(PLAN);
    fillAddress(fixture.componentInstance);
    await fixture.componentInstance.proceedToContract();
    expect(fixture.componentInstance.step()).toBe('address');
    expect(fixture.componentInstance.addressErrorKey()).toBe(
      'internet.signup.errors.invalidCustomer',
    );

    fixture.componentInstance.customerName.set('Maria Silva');
    fixture.componentInstance.customerDocument.set('12345678909');
    fixture.componentInstance.customerEmail.set('maria@example.com');
    fixture.componentInstance.customerPhone.set('11999998888');

    await fixture.componentInstance.proceedToContract();
    fixture.detectChanges();
    expect(fixture.componentInstance.step()).toBe('contract');

    fixture.componentInstance.accepted.set(true);
    await fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(submitPublicSignup).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: {
          name: 'Maria Silva',
          document: '12345678909',
          email: 'maria@example.com',
          phone: '11999998888',
        },
        planUUID: 'plan-1',
        acceptanceHash: 'sha256-123',
        website: '',
      }),
      expect.any(String),
    );
    expect(fixture.componentInstance.step()).toBe('done');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="public-success-message"]')?.textContent).toContain(
      'access credentials will arrive by email',
    );
  });

  it('reuses the same Idempotency-Key when retrying a failed signup attempt', async () => {
    submitPublicSignup
      .mockRejectedValueOnce(new ApiError('Temporary failure', 500))
      .mockResolvedValueOnce({ state: 'received' });

    const fixture = TestBed.createComponent(IspSignupWizardComponent);
    fixture.componentRef.setInput('mode', 'public');
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.selectPlan(PLAN);
    fillAddress(fixture.componentInstance);
    fixture.componentInstance.customerName.set('Maria Silva');
    fixture.componentInstance.customerDocument.set('12345678909');
    fixture.componentInstance.customerEmail.set('maria@example.com');
    fixture.componentInstance.customerPhone.set('11999998888');

    await fixture.componentInstance.proceedToContract();
    fixture.componentInstance.accepted.set(true);

    await fixture.componentInstance.submit();
    expect(fixture.componentInstance.step()).toBe('contract');
    const firstKey = submitPublicSignup.mock.calls[0][1] as string;
    expect(firstKey.length).toBeGreaterThan(0);

    await fixture.componentInstance.submit();
    expect(fixture.componentInstance.step()).toBe('done');
    const secondKey = submitPublicSignup.mock.calls[1][1] as string;
    expect(secondKey).toBe(firstKey);
  });
});
