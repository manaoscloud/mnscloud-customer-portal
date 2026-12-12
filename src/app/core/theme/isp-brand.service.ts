import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../../services/api.service';

export type IspBrand = { name: string; logoUrl: string | null; primaryColor: string | null };
type BrandResponse = { data?: { brand?: IspBrand | null } };

/** Loads the provider identity for subscriber sessions and owns its shell side effects. */
@Injectable({ providedIn: 'root' })
export class IspBrandService {
  private readonly api = inject(ApiService);
  private readonly state = signal<IspBrand | null>(null);
  readonly brand = this.state.asReadonly();

  async load(): Promise<void> {
    try {
      const response = await this.api.get<BrandResponse>('customer-portal/isp/brand');
      this.apply(response.data?.brand ?? null);
    } catch {
      // Branding is optional UX. A missing or unavailable ISP endpoint keeps the normal shell.
      this.clear();
    }
  }

  clear(): void {
    this.apply(null);
  }

  private apply(brand: IspBrand | null): void {
    this.state.set(brand);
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
