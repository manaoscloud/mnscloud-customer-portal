import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApiError, ApiService } from '../../services/api.service';
import { generateIdempotencyKey, mapIspSignupErrorKey } from './isp-signup.model';
import { IspSignupService } from './isp-signup.service';

describe('IspSignupService', () => {
  const apiGet = vi.fn();
  const apiPost = vi.fn();

  beforeEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
    TestBed.configureTestingModule({
      providers: [
        IspSignupService,
        { provide: ApiService, useValue: { get: apiGet, post: apiPost } },
      ],
    });
  });

  it('lists sellable plans for portal and public modes', async () => {
    const rawPlan = {
      planUUID: 'plan-1',
      name: 'Fibra 500M',
      technology: 'FTTH',
      downloadKbps: 500000,
      uploadKbps: 250000,
      monthlyPrice: 99.9,
      installationFee: 0,
      fidelityMonths: 12,
    };
    apiGet.mockResolvedValueOnce({ data: { items: [rawPlan] } }).mockResolvedValueOnce({ data: [rawPlan] });
    const service = TestBed.inject(IspSignupService);

    const portalPlans = await service.listPlans('portal');
    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/signup/plans');
    expect(portalPlans).toHaveLength(1);
    expect(portalPlans[0].name).toBe('Fibra 500M');

    const publicPlans = await service.listPlans('public');
    expect(apiGet).toHaveBeenCalledWith('public/isp/plans');
    expect(publicPlans).toHaveLength(1);
  });

  it('checks coverage for portal and public modes', async () => {
    const address = {
      street: 'Rua A',
      number: '10',
      district: 'Centro',
      city: 'São Paulo',
      state: 'SP',
      zip: '01001000',
    };
    apiPost
      .mockResolvedValueOnce({ data: { coverage: 'covered' } })
      .mockResolvedValueOnce({ data: { coverage: 'manual' } });
    const service = TestBed.inject(IspSignupService);

    const portalCov = await service.checkCoverage('portal', address, 'plan-1');
    expect(apiPost).toHaveBeenCalledWith('customer-portal/isp/signup/coverage', {
      planUUID: 'plan-1',
      address,
    });
    expect(portalCov.coverage).toBe('covered');

    const publicCov = await service.checkCoverage('public', address, 'plan-1');
    expect(apiPost).toHaveBeenCalledWith('public/isp/coverage', {
      planUUID: 'plan-1',
      address,
    });
    expect(publicCov.coverage).toBe('manual');
  });

  it('loads plan contract for portal and public modes', async () => {
    const rawContract = {
      templateName: 'Contrato de Adesão',
      revision: 3,
      body: 'Termos do contrato',
      hash: 'sha256-abc',
    };
    apiGet.mockResolvedValueOnce({ data: rawContract }).mockResolvedValueOnce({ data: { item: rawContract } });
    const service = TestBed.inject(IspSignupService);

    const portalContract = await service.getPlanContract('portal', 'plan-1');
    expect(apiGet).toHaveBeenCalledWith('customer-portal/isp/signup/plans/plan-1/contract');
    expect(portalContract.hash).toBe('sha256-abc');
    expect(portalContract.title).toBe('Contrato de Adesão');

    const publicContract = await service.getPlanContract('public', 'plan-1');
    expect(apiGet).toHaveBeenCalledWith('public/isp/plans/plan-1/contract');
    expect(publicContract.revision).toBe(3);
  });

  it('submits portal signup with Idempotency-Key header', async () => {
    apiPost.mockResolvedValue({
      data: {
        subscriptionUUID: 'sub-new',
        status: 'pending',
        workOrderUUID: 'wo-new',
        coverage: 'covered',
      },
    });
    const service = TestBed.inject(IspSignupService);
    const body = {
      planUUID: 'plan-1',
      address: {
        street: 'Rua A',
        number: '10',
        district: 'Centro',
        city: 'São Paulo',
        state: 'SP',
        zip: '01001000',
      },
      acceptanceHash: 'sha256-abc',
    };

    const result = await service.submitPortalSignup(body, 'idem-123');
    expect(apiPost).toHaveBeenCalledWith('customer-portal/isp/signup', body, undefined, {
      'Idempotency-Key': 'idem-123',
    });
    expect(result).toEqual({
      subscriptionUUID: 'sub-new',
      subscriptionID: null,
      status: 'pending',
      workOrderUUID: 'wo-new',
      coverage: 'covered',
    });
  });

  it('submits public signup to public/isp/signup with Idempotency-Key and nested customer', async () => {
    apiPost.mockResolvedValue({ data: { state: 'received' } });
    const service = TestBed.inject(IspSignupService);
    const body = {
      customer: {
        name: 'Maria Silva',
        document: '12345678909',
        email: 'maria@example.com',
        phone: '11999998888',
      },
      planUUID: 'plan-1',
      address: {
        street: 'Rua A',
        number: '10',
        district: 'Centro',
        city: 'São Paulo',
        state: 'SP',
        zip: '01001000',
      },
      acceptanceHash: 'sha256-abc',
      website: '',
    };

    const result = await service.submitPublicSignup(body, 'pub-idem-123');
    expect(apiPost).toHaveBeenCalledWith('public/isp/signup', body, undefined, {
      'Idempotency-Key': 'pub-idem-123',
    });
    expect(result).toEqual({ state: 'received' });
  });

  it('maps S8 error codes to i18n keys', () => {
    expect(
      mapIspSignupErrorKey(new ApiError('Unavailable', 422, 'ISP_SIGNUP_UNAVAILABLE'), 'fallback'),
    ).toBe('internet.signup.errors.unavailable');
    expect(
      mapIspSignupErrorKey(new ApiError('Not found', 404, 'ISP_PLAN_NOT_FOUND'), 'fallback'),
    ).toBe('internet.signup.errors.planNotFound');
    expect(
      mapIspSignupErrorKey(new ApiError('Hash mismatch', 422, 'ISP_CONTRACT_HASH_MISMATCH'), 'fallback'),
    ).toBe('internet.signup.errors.contractChanged');
    expect(
      mapIspSignupErrorKey(new ApiError('Conflict', 409, 'IDEMPOTENCY_CONFLICT'), 'fallback'),
    ).toBe('internet.signup.errors.conflict');
    expect(
      mapIspSignupErrorKey(new ApiError('Not found', 404, 'ISP_PORTAL_NOT_FOUND'), 'fallback'),
    ).toBe('internet.signup.errors.notFound');
    expect(
      mapIspSignupErrorKey(new ApiError('Forbidden', 403, 'ISP_SIGNUP_FORBIDDEN'), 'fallback'),
    ).toBe('internet.errors.permissionDenied');
    expect(
      mapIspSignupErrorKey(new ApiError('Too many', 429, 'RATE_LIMIT_EXCEEDED'), 'fallback'),
    ).toBe('internet.signup.errors.rateLimited');
    expect(mapIspSignupErrorKey(new ApiError('Too many', 429), 'fallback')).toBe(
      'internet.signup.errors.rateLimited',
    );
    expect(mapIspSignupErrorKey(new ApiError('Conflict', 409), 'fallback')).toBe(
      'internet.signup.errors.conflict',
    );
    expect(mapIspSignupErrorKey(new ApiError('Forbidden', 403), 'fallback')).toBe(
      'internet.errors.permissionDenied',
    );
  });

  it('generates UUID v4 idempotency key using crypto.randomUUID or crypto.getRandomValues fallback', () => {
    const uuidV4Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(generateIdempotencyKey()).toMatch(uuidV4Pattern);

    const originalRandomUUID = crypto.randomUUID;
    try {
      Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
      const fallbackKey = generateIdempotencyKey();
      expect(fallbackKey).toMatch(uuidV4Pattern);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', {
        value: originalRandomUUID,
        configurable: true,
      });
    }
  });
});
