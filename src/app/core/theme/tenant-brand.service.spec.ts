import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../services/api.service';
import { TenantBrandService } from './tenant-brand.service';

describe('TenantBrandService', () => {
  const get = vi.fn();
  beforeEach(() => {
    document.documentElement.removeAttribute('style');
    get.mockReset();
    TestBed.configureTestingModule({ providers: [TenantBrandService, { provide: ApiService, useValue: { get } }] });
  });

  it('applies the provider brand and a readable on-primary token', async () => {
    get.mockResolvedValue({ brand: { name: 'Example ISP', logoUrl: 'https://example.test/logo.svg', primaryColor: '#112233' } });
    const service = TestBed.inject(TenantBrandService);
    await service.load();
    expect(service.brand()?.name).toBe('Example ISP');
    expect(document.documentElement.style.getPropertyValue('--tenant-primary-color')).toBe('#112233');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-on-primary')).toBe('#FFFFFF');
  });

  it('keeps the default shell when the API returns no brand and clears after sign-out', async () => {
    get.mockResolvedValue({ brand: null });
    const service = TestBed.inject(TenantBrandService);
    await service.load();
    expect(service.brand()).toBeNull();
    expect(get).toHaveBeenCalledWith('customer-portal/brand');
    service.clear();
    expect(document.documentElement.style.getPropertyValue('--tenant-primary-color')).toBe('');
  });

  it('falls back to the default shell when the API fails', async () => {
    get.mockRejectedValue(new Error('unavailable'));
    const service = TestBed.inject(TenantBrandService);
    await service.load();
    expect(service.brand()).toBeNull();
    expect(document.title).toBe('MNSCloud Customer Portal');
  });

  it('loads public branding from /public/theme/context and falls back on error', async () => {
    get.mockResolvedValueOnce({
      data: { brand: { name: 'Public ISP', logoUrl: null, primaryColor: '#224466' } },
    });
    const service = TestBed.inject(TenantBrandService);
    await service.loadPublic();
    expect(get).toHaveBeenCalledWith('public/theme/context?module=customer-portal');
    expect(service.brand()?.name).toBe('Public ISP');
    expect(document.documentElement.style.getPropertyValue('--tenant-primary-color')).toBe('#224466');

    get.mockRejectedValueOnce(new Error('unavailable'));
    await service.loadPublic();
    expect(service.brand()).toBeNull();
  });
});
