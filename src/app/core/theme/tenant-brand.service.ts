import { Title } from '@angular/platform-browser';
import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../../services/api.service';

export type TenantBrand = { name: string; logoUrl: string | null; primaryColor: string | null };
type BrandResponse = {
  brand?: TenantBrand | null;
  data?: { brand?: TenantBrand | null; theme?: TenantBrand | null } | null;
};
const DEFAULT_DOCUMENT_TITLE = 'MNSCloud Customer Portal';

/** Loads the tenant identity for every signed-in customer session and owns shell side effects. */
@Injectable({ providedIn: 'root' })
export class TenantBrandService {
  private readonly api = inject(ApiService);
  private readonly title = inject(Title);
  private readonly state = signal<TenantBrand | null>(null);
  readonly brand = this.state.asReadonly();

  async load(): Promise<void> {
    try {
      const response = await this.api.get<BrandResponse>('customer-portal/brand');
      this.apply(response.brand ?? response.data?.brand ?? null);
    } catch {
      // Branding is optional UX. An unavailable endpoint keeps the normal shell.
      this.clear();
    }
  }

  /** Loads public branding from `/public/theme/context` when available (no session required). */
  async loadPublic(): Promise<void> {
    try {
      const response = await this.api.get<BrandResponse>(
        'public/theme/context?module=customer-portal',
      );
      this.apply(response.brand ?? response.data?.brand ?? response.data?.theme ?? null);
    } catch {
      this.clear();
    }
  }

  clear(): void {
    this.apply(null);
  }

  private apply(brand: TenantBrand | null): void {
    this.state.set(brand);
    this.title.setTitle(brand?.name || DEFAULT_DOCUMENT_TITLE);
    const root = document.documentElement;
    if (!brand?.primaryColor || !/^#[\da-fA-F]{6}$/.test(brand.primaryColor)) {
      for (const key of ['--tenant-primary-color', '--mat-sys-primary', '--mat-sys-on-primary',
        '--mat-sys-primary-container', '--mat-sys-on-primary-container']) root.style.removeProperty(key);
      return;
    }
    const color = brand.primaryColor.toUpperCase();
    const onPrimary = readableOn(color);
    root.style.setProperty('--tenant-primary-color', color);
    root.style.setProperty('--mat-sys-primary', color);
    root.style.setProperty('--mat-sys-on-primary', onPrimary);
    root.style.setProperty('--mat-sys-primary-container', `color-mix(in srgb, ${color} 16%, white)`);
    root.style.setProperty('--mat-sys-on-primary-container', color);
  }
}

function readableOn(hex: string): string {
  const channels = [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  const luminance = channels.reduce((sum, channel, index) => {
    const linear = channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  return luminance > 0.179 ? '#111827' : '#FFFFFF';
}
