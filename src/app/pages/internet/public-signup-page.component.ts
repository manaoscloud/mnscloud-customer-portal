import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { LanguagePickerComponent } from '../../core/i18n/language-picker.component';
import { TenantBrandService } from '../../core/theme/tenant-brand.service';
import { IspSignupWizardComponent } from './isp-signup-wizard.component';

@Component({
  selector: 'mcp-public-signup-page',
  imports: [RouterLink, MatIconModule, TranslocoPipe, LanguagePickerComponent, IspSignupWizardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="public-signup-shell">
      <header class="public-signup-header">
        <div class="brand">
          @if (brand()?.logoUrl; as logoUrl) {
            <img [src]="logoUrl" [alt]="brand()?.name || 'MNSCloud'" class="brand-logo" />
          } @else {
            <span class="brand-mark">{{ (brand()?.name || 'M').slice(0, 1).toUpperCase() }}</span>
          }
          <strong>{{ brand()?.name || 'MNSCloud' }}</strong>
        </div>

        <div class="header-actions">
          <a class="login-link" routerLink="/auth/login">
            <mat-icon>login</mat-icon>
            {{ 'internet.signup.alreadyCustomer' | transloco }}
          </a>
          <mcp-language-picker />
        </div>
      </header>

      <mcp-isp-signup-wizard mode="public" />
    </section>
  `,
  styles: `
    .public-signup-shell {
      width: min(860px, 100%);
      margin: 0 auto;
      display: grid;
      gap: 16px;
    }
    .public-signup-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-logo {
      max-height: 36px;
      max-width: 140px;
      object-fit: contain;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .login-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--mat-sys-primary);
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
    }
  `,
})
export class PublicSignupPageComponent implements OnInit {
  private readonly tenantBrand = inject(TenantBrandService);
  readonly brand = this.tenantBrand.brand;

  ngOnInit(): void {
    void this.tenantBrand.loadPublic();
  }
}
