import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { LanguagePickerComponent } from '../../core/i18n/language-picker.component';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { TenantBrandService } from '../../core/theme/tenant-brand.service';

type PasswordTokenResponse = {
  status?: string;
  data?: { emailAddress?: string; brand?: string };
  emailAddress?: string;
  brand?: string;
};

type PageState = 'loading' | 'ready' | 'invalid' | 'success';

@Component({
  selector: 'mcp-set-password-page',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslocoPipe,
    LanguagePickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section class="set-password-panel">
      <header class="set-password-header">
        <div class="brand">
          @if (effectiveBrand()?.logoUrl; as logoUrl) {
            <img [src]="logoUrl" [alt]="effectiveBrand()?.name || 'MNSCloud'" class="brand-logo" />
          } @else {
            <span class="brand-mark">{{ (effectiveBrand()?.name || 'M').slice(0, 1).toUpperCase() }}</span>
          }
          <strong>{{ effectiveBrand()?.name || 'MNSCloud' }}</strong>
        </div>
        <mcp-language-picker />
      </header>

      @if (state() === 'loading') {
        <p class="set-password-status" role="status">{{ 'webhost.setPassword.loading' | transloco }}</p>
      } @else if (state() === 'invalid') {
        <div class="set-password-content" role="alert">
          <h1>{{ 'webhost.setPassword.invalidTitle' | transloco }}</h1>
          <p>{{ 'webhost.setPassword.invalid' | transloco }}</p>
          <p>{{ 'webhost.setPassword.askNewLink' | transloco }}</p>
        </div>
      } @else if (state() === 'success') {
        <div class="set-password-content" role="status">
          <h1>{{ 'webhost.setPassword.successTitle' | transloco }}</h1>
          <p>{{ 'webhost.setPassword.success' | transloco }}</p>
        </div>
      } @else {
        <div class="set-password-content">
          <h1>{{ 'webhost.setPassword.title' | transloco }}</h1>
          <p>{{ 'webhost.setPassword.intro' | transloco }}</p>
          <p class="mailbox-address"><strong>{{ emailAddress() }}</strong></p>

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'webhost.setPassword.password' | transloco }}</mat-label>
              <input matInput type="password" formControlName="password" autocomplete="new-password" />
              <mat-hint>{{ 'webhost.setPassword.policy' | transloco }}</mat-hint>
              @if (form.controls.password.hasError('required')) {
                <mat-error>{{ 'webhost.setPassword.passwordRequired' | transloco }}</mat-error>
              } @else if (form.controls.password.hasError('minlength')) {
                <mat-error>{{ 'webhost.setPassword.passwordMinLength' | transloco }}</mat-error>
              } @else if (form.controls.password.hasError('sameAsEmail')) {
                <mat-error>{{ 'webhost.setPassword.passwordSameAsEmail' | transloco }}</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>{{ 'webhost.setPassword.confirm' | transloco }}</mat-label>
              <input matInput type="password" formControlName="confirmation" autocomplete="new-password" />
              @if (form.controls.confirmation.hasError('required')) {
                <mat-error>{{ 'webhost.setPassword.confirmRequired' | transloco }}</mat-error>
              } @else if (form.controls.confirmation.hasError('mismatch')) {
                <mat-error>{{ 'webhost.setPassword.mismatch' | transloco }}</mat-error>
              }
            </mat-form-field>

            @if (error()) {
              <p class="form-error" role="alert">{{ error() }}</p>
            }
            <button matButton="filled" type="submit" [disabled]="submitting()">
              {{ (submitting() ? 'webhost.setPassword.submitting' : 'webhost.setPassword.submit') | transloco }}
            </button>
          </form>
        </div>
      }
    </section>
  `,
  styles: `
    :host { display: block; width: min(520px, 100%); }
    .set-password-panel { display: grid; gap: 24px; padding: 28px; background: var(--surface); border: 1px solid var(--border); border-radius: 20px; box-shadow: var(--shadow); }
    .set-password-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .brand strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .brand-logo { max-height: 36px; max-width: 140px; object-fit: contain; }
    .brand-mark { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; color: var(--mat-sys-on-primary); background: var(--mat-sys-primary); font-weight: 700; }
    .set-password-content { display: grid; gap: 14px; }
    h1 { margin: 0; font: var(--mat-sys-headline-small); font-weight: 650; }
    p { margin: 0; color: var(--muted); line-height: 1.5; }
    .mailbox-address { color: var(--text); overflow-wrap: anywhere; }
    form { display: grid; gap: 14px; margin-top: 4px; }
    button { min-height: 46px; }
    .form-error { color: var(--danger); }
    .set-password-status { min-height: 120px; display: grid; place-items: center; }
  `,
})
export class SetPasswordPageComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly i18n = inject(PortalI18nService);
  private readonly tenantBrand = inject(TenantBrandService);
  private token: string | null = null;
  private referrerMeta: HTMLMetaElement | null = null;
  private readonly tokenBrand = signal<string | null>(null);

  readonly state = signal<PageState>('loading');
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly passwordMismatch = signal(false);
  readonly emailAddress = signal('');
  readonly effectiveBrand = computed(() => {
    const publicBrand = this.tenantBrand.brand();
    return publicBrand ?? (this.tokenBrand() ? { name: this.tokenBrand(), logoUrl: null } : null);
  });

  readonly form = this.fb.group({
    password: ['', [Validators.required, Validators.minLength(12), (control: { value: unknown }) => {
      const password = typeof control.value === 'string' ? control.value : '';
      const address = this.emailAddress();
      return address && password.trim().toLowerCase() === address.trim().toLowerCase()
        ? { sameAsEmail: true }
        : null;
    }]],
    confirmation: ['', [Validators.required]],
  });

  ngOnInit(): void {
    void this.tenantBrand.loadPublic();
    this.installNoReferrerMeta();
    this.token = this.route.snapshot.queryParamMap.get('token');
    this.removeTokenFromUrl();
    void this.loadToken();
  }

  ngOnDestroy(): void {
    if (this.referrerMeta?.getAttribute('data-set-password-referrer') === 'true') {
      this.referrerMeta.remove();
    }
  }

  async submit(): Promise<void> {
    if (this.submitting() || this.state() !== 'ready' || !this.token) return;

    this.form.markAllAsTouched();
    const password = this.form.controls.password.value ?? '';
    const confirmation = this.form.controls.confirmation.value ?? '';
    const confirmationControl = this.form.controls.confirmation;
    const mismatch = password !== confirmation;
    this.passwordMismatch.set(mismatch);
    const errors = { ...(confirmationControl.errors ?? {}) };
    if (mismatch) errors['mismatch'] = true;
    else delete errors['mismatch'];
    confirmationControl.setErrors(Object.keys(errors).length > 0 ? errors : null);
    if (this.form.invalid || password !== confirmation) return;

    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.api.post(
        `customer-portal/public/webhost/password-token/${encodeURIComponent(this.token)}`,
        { password },
      );
      this.state.set('success');
    } catch {
      this.error.set(this.i18n.t('webhost.setPassword.submitFailed'));
    } finally {
      this.submitting.set(false);
    }
  }

  private async loadToken(): Promise<void> {
    if (!this.token) {
      this.state.set('invalid');
      return;
    }
    try {
      const response = await this.api.get<PasswordTokenResponse>(
        `customer-portal/public/webhost/password-token/${encodeURIComponent(this.token)}`,
      );
      const data = response.data ?? response;
      if (!data.emailAddress) throw new Error('Invalid token response');
      this.emailAddress.set(data.emailAddress);
      this.tokenBrand.set(data.brand || null);
      this.form.controls.password.updateValueAndValidity();
      this.state.set('ready');
    } catch {
      this.state.set('invalid');
    }
  }

  private removeTokenFromUrl(): void {
    if (typeof window === 'undefined' || !this.token) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('token');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }

  private installNoReferrerMeta(): void {
    if (typeof document === 'undefined') return;
    const existing = document.querySelector<HTMLMetaElement>('meta[name="referrer"]');
    if (existing) {
      existing.setAttribute('content', 'no-referrer');
      this.referrerMeta = existing;
      return;
    }
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    meta.setAttribute('data-set-password-referrer', 'true');
    document.head.appendChild(meta);
    this.referrerMeta = meta;
  }

}
