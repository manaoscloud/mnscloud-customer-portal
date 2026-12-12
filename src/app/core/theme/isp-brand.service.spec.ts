import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../services/api.service';
import { IspBrandService } from './isp-brand.service';

describe('IspBrandService', () => {
  const get = vi.fn();
  beforeEach(() => {
    document.documentElement.removeAttribute('style');
    get.mockReset();
    TestBed.configureTestingModule({ providers: [IspBrandService, { provide: ApiService, useValue: { get } }] });
  });

  it('applies the provider brand and a readable on-primary token', async () => {
    get.mockResolvedValue({ data: { brand: { name: 'Example ISP', logoUrl: 'https://example.test/logo.svg', primaryColor: '#112233' } } });
    const service = TestBed.inject(IspBrandService);
    await service.load();
    expect(service.brand()?.name).toBe('Example ISP');
    expect(document.documentElement.style.getPropertyValue('--tenant-primary-color')).toBe('#112233');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-on-primary')).toBe('#FFFFFF');
  });

  it('keeps the default shell when the API returns no brand and clears after sign-out', async () => {
    get.mockResolvedValue({ data: { brand: null } });
    const service = TestBed.inject(IspBrandService);
    await service.load();
    expect(service.brand()).toBeNull();
    expect(get).toHaveBeenCalledWith('customer-portal/isp/brand');
    service.clear();
    expect(document.documentElement.style.getPropertyValue('--tenant-primary-color')).toBe('');
  });
});
