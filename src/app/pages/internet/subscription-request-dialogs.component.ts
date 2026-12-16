import { ChangeDetectionStrategy, Component, inject, signal, type WritableSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { InternetService } from './internet.service';
import {
  type CustomerPortalIspCreateRequestBody,
  type CustomerPortalIspCreateRequestResult,
  formatZipMask,
  isValidEmail,
  isValidStateCode,
  isValidZip,
  mapIspPortalErrorKey,
  normalizeZipDigits,
} from './internet.model';

export interface SubscriptionRequestDialogData {
  subscriptionUUID: string;
  subscriptionID?: number;
}

const REQUEST_DIALOG_IMPORTS = [
  FormsModule,
  MatDialogModule,
  MatButtonModule,
  MatFormFieldModule,
  MatInputModule,
  TranslocoPipe,
];

const REQUEST_DIALOG_STYLES = [
  `
    .dialog-content {
      display: grid;
      gap: 12px;
      min-width: min(460px, 84vw);
      padding-top: 8px;
    }
    .dialog-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .full-width {
      width: 100%;
    }
    .dialog-error {
      margin: 0;
      font-size: 13px;
      color: var(--mat-sys-error);
    }
    @media (max-width: 560px) {
      .dialog-row {
        grid-template-columns: 1fr;
      }
    }
  `,
];

async function submitSubscriptionRequest(
  service: InternetService,
  ref: MatDialogRef<unknown, CustomerPortalIspCreateRequestResult>,
  uuid: string,
  body: CustomerPortalIspCreateRequestBody,
  busy: WritableSignal<boolean>,
  errorKey: WritableSignal<string | null>,
): Promise<void> {
  if (busy()) return;
  busy.set(true);
  errorKey.set(null);
  try {
    const created = await service.createRequest(uuid, body);
    ref.close(created);
  } catch (err) {
    errorKey.set(mapIspPortalErrorKey(err, 'internet.errors.requestCreateFailed'));
  } finally {
    busy.set(false);
  }
}

@Component({
  selector: 'mcp-address-change-request-dialog',
  imports: REQUEST_DIALOG_IMPORTS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'internet.requests.addressDialogTitle' | transloco }}</h2>
    <form (ngSubmit)="submit()">
      <mat-dialog-content class="dialog-content">
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'internet.requests.streetLabel' | transloco }}</mat-label>
          <input
            matInput
            [(ngModel)]="street"
            name="street"
            maxlength="200"
            required
            [disabled]="busy()"
          />
        </mat-form-field>

        <div class="dialog-row">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'internet.requests.numberLabel' | transloco }}</mat-label>
            <input
              matInput
              [(ngModel)]="number"
              name="number"
              maxlength="30"
              required
              [disabled]="busy()"
            />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>{{ 'internet.requests.complementLabel' | transloco }}</mat-label>
            <input
              matInput
              [(ngModel)]="complement"
              name="complement"
              maxlength="100"
              [disabled]="busy()"
            />
          </mat-form-field>
        </div>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'internet.requests.districtLabel' | transloco }}</mat-label>
          <input
            matInput
            [(ngModel)]="district"
            name="district"
            maxlength="100"
            required
            [disabled]="busy()"
          />
        </mat-form-field>

        <div class="dialog-row">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'internet.requests.cityLabel' | transloco }}</mat-label>
            <input
              matInput
              [(ngModel)]="city"
              name="city"
              maxlength="100"
              required
              [disabled]="busy()"
            />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>{{ 'internet.requests.stateLabel' | transloco }}</mat-label>
            <input
              matInput
              [ngModel]="state"
              (ngModelChange)="onStateChange($event)"
              name="state"
              maxlength="2"
              required
              [disabled]="busy()"
              placeholder="SP"
            />
            @if (state.trim() && !stateValid()) {
              <mat-error>{{ 'internet.requests.stateInvalid' | transloco }}</mat-error>
            }
          </mat-form-field>
        </div>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'internet.requests.zipLabel' | transloco }}</mat-label>
          <input
            matInput
            [ngModel]="zip"
            (ngModelChange)="onZipChange($event)"
            name="zip"
            maxlength="9"
            inputmode="numeric"
            required
            [disabled]="busy()"
            placeholder="00000-000"
          />
          @if (zip.trim() && !zipValid()) {
            <mat-error>{{ 'internet.requests.zipInvalid' | transloco }}</mat-error>
          }
        </mat-form-field>

        @if (errorKey(); as errKey) {
          <p class="dialog-error" role="alert">{{ errKey | transloco }}</p>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close [disabled]="busy()">
          {{ 'internet.dialogCancel' | transloco }}
        </button>
        <button matButton="filled" type="submit" [disabled]="busy() || !isFormValid()">
          {{ (busy() ? 'internet.requests.submitting' : 'internet.requests.submit') | transloco }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: REQUEST_DIALOG_STYLES,
})
export class AddressChangeRequestDialogComponent {
  readonly data = inject<SubscriptionRequestDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<
    MatDialogRef<AddressChangeRequestDialogComponent, CustomerPortalIspCreateRequestResult>
  >(MatDialogRef);
  private readonly service = inject(InternetService);

  street = '';
  number = '';
  complement = '';
  district = '';
  city = '';
  state = '';
  zip = '';

  readonly busy = signal(false);
  readonly errorKey = signal<string | null>(null);

  onStateChange(value: string): void {
    this.state = value.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();
  }

  onZipChange(value: string): void {
    this.zip = formatZipMask(value);
  }

  stateValid(): boolean {
    return isValidStateCode(this.state);
  }

  zipValid(): boolean {
    return isValidZip(this.zip);
  }

  isFormValid(): boolean {
    return (
      this.street.trim().length > 0 &&
      this.number.trim().length > 0 &&
      this.district.trim().length > 0 &&
      this.city.trim().length > 0 &&
      this.stateValid() &&
      this.zipValid()
    );
  }

  async submit(): Promise<void> {
    if (!this.isFormValid()) {
      this.errorKey.set('internet.errors.invalidRequest');
      return;
    }
    const complementTrimmed = this.complement.trim();
    const body: CustomerPortalIspCreateRequestBody = {
      kind: 'address',
      address: {
        street: this.street.trim(),
        number: this.number.trim(),
        district: this.district.trim(),
        ...(complementTrimmed ? { complement: complementTrimmed } : {}),
        city: this.city.trim(),
        state: this.state.trim().toUpperCase(),
        zip: normalizeZipDigits(this.zip),
      },
    };
    await submitSubscriptionRequest(
      this.service,
      this.ref,
      this.data.subscriptionUUID,
      body,
      this.busy,
      this.errorKey,
    );
  }
}

@Component({
  selector: 'mcp-contact-update-request-dialog',
  imports: REQUEST_DIALOG_IMPORTS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'internet.requests.contactDialogTitle' | transloco }}</h2>
    <form (ngSubmit)="submit()">
      <mat-dialog-content class="dialog-content">
        <p class="dialog-hint">{{ 'internet.requests.contactHint' | transloco }}</p>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'internet.requests.phoneLabel' | transloco }}</mat-label>
          <input
            matInput
            [(ngModel)]="phone"
            name="phone"
            maxlength="25"
            [disabled]="busy()"
          />
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'internet.requests.emailLabel' | transloco }}</mat-label>
          <input
            matInput
            type="email"
            [(ngModel)]="email"
            name="email"
            maxlength="320"
            [disabled]="busy()"
          />
          @if (email.trim() && !emailValid()) {
            <mat-error>{{ 'internet.requests.emailInvalid' | transloco }}</mat-error>
          }
        </mat-form-field>

        @if (errorKey(); as errKey) {
          <p class="dialog-error" role="alert">{{ errKey | transloco }}</p>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close [disabled]="busy()">
          {{ 'internet.dialogCancel' | transloco }}
        </button>
        <button matButton="filled" type="submit" [disabled]="busy() || !isFormValid()">
          {{ (busy() ? 'internet.requests.submitting' : 'internet.requests.submit') | transloco }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    ...REQUEST_DIALOG_STYLES,
    `
      .dialog-hint {
        margin: 0;
        font-size: 13px;
        color: var(--mat-sys-on-surface-variant);
      }
    `,
  ],
})
export class ContactUpdateRequestDialogComponent {
  readonly data = inject<SubscriptionRequestDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<
    MatDialogRef<ContactUpdateRequestDialogComponent, CustomerPortalIspCreateRequestResult>
  >(MatDialogRef);
  private readonly service = inject(InternetService);

  phone = '';
  email = '';

  readonly busy = signal(false);
  readonly errorKey = signal<string | null>(null);

  emailValid(): boolean {
    const trimmed = this.email.trim();
    return trimmed.length === 0 || isValidEmail(trimmed);
  }

  isFormValid(): boolean {
    const hasPhone = this.phone.trim().length > 0 && this.phone.trim().length <= 25;
    const hasEmail = this.email.trim().length > 0;
    return (hasPhone || hasEmail) && this.emailValid();
  }

  async submit(): Promise<void> {
    if (!this.isFormValid()) {
      this.errorKey.set('internet.errors.invalidRequest');
      return;
    }
    const phoneTrimmed = this.phone.trim();
    const emailTrimmed = this.email.trim();
    const body: CustomerPortalIspCreateRequestBody = {
      kind: 'contact',
      contact: {
        ...(phoneTrimmed ? { phone: phoneTrimmed } : {}),
        ...(emailTrimmed ? { email: emailTrimmed } : {}),
      },
    };
    await submitSubscriptionRequest(
      this.service,
      this.ref,
      this.data.subscriptionUUID,
      body,
      this.busy,
      this.errorKey,
    );
  }
}
