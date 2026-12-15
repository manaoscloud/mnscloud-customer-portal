import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import type { CustomerPortalIspSubscription } from '../internet/internet.model';
import { SupportService } from './support.service';
import {
  type SupportTicketDetail,
  type SupportTicketType,
  generateTicketRequestKey,
  mapSupportPortalErrorKey,
} from './support.model';

export interface SupportTicketDialogData {
  preselectedSubscriptionUUID?: string | null;
  initialSubject?: string | null;
  initialDescription?: string | null;
}

@Component({
  selector: 'mcp-support-ticket-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'support.dialog.title' | transloco }}</h2>

    <form (ngSubmit)="submit()">
      <mat-dialog-content class="dialog-content">
        @if (loadingOptions()) {
          <p role="status">{{ 'support.dialog.loadingOptions' | transloco }}</p>
        }

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'support.dialog.typeLabel' | transloco }}</mat-label>
          <mat-select [(ngModel)]="typeUUID" name="typeUUID" [disabled]="busy() || loadingOptions()">
            @for (item of types(); track item.typeUUID) {
              <mat-option [value]="item.typeUUID">{{ item.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        @if (subscriptions().length > 0) {
          <mat-form-field appearance="outline" class="full-width">
            <mat-label>{{ 'support.dialog.subscriptionLabel' | transloco }}</mat-label>
            <mat-select
              [(ngModel)]="subscriptionUUID"
              name="subscriptionUUID"
              [disabled]="busy() || loadingOptions()"
            >
              <mat-option value="">{{ 'support.dialog.subscriptionNone' | transloco }}</mat-option>
              @for (sub of subscriptions(); track sub.subscriptionUUID) {
                <mat-option [value]="sub.subscriptionUUID">
                  #{{ sub.subscriptionID }} — {{ sub.planName }}
                </mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'support.dialog.subjectLabel' | transloco }}</mat-label>
          <input
            matInput
            [(ngModel)]="subject"
            name="subject"
            maxlength="160"
            required
            [disabled]="busy()"
            [placeholder]="'support.dialog.subjectPlaceholder' | transloco"
          />
        </mat-form-field>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'support.dialog.descriptionLabel' | transloco }}</mat-label>
          <textarea
            matInput
            [(ngModel)]="description"
            name="description"
            rows="5"
            maxlength="10000"
            required
            [disabled]="busy()"
            [placeholder]="'support.dialog.descriptionPlaceholder' | transloco"
          ></textarea>
        </mat-form-field>

        @if (errorKey(); as errKey) {
          <p class="error" role="alert">{{ errKey | transloco }}</p>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close [disabled]="busy()">
          {{ 'support.dialog.cancel' | transloco }}
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="busy() || !subject.trim() || !description.trim()"
        >
          {{ (busy() ? 'support.dialog.submitting' : 'support.dialog.submit') | transloco }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [
    `
      .dialog-content {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: min(460px, 80vw);
        padding-top: 8px;
      }
      .full-width {
        width: 100%;
      }
      .error {
        color: var(--mat-sys-error, #b3261e);
        margin: 0;
      }
      mat-dialog-actions {
        gap: 8px;
      }
    `,
  ],
})
export class SupportTicketDialogComponent implements OnInit {
  private readonly data = inject<SupportTicketDialogData | null>(MAT_DIALOG_DATA, {
    optional: true,
  });
  private readonly ref = inject<MatDialogRef<SupportTicketDialogComponent, SupportTicketDetail>>(
    MatDialogRef,
  );
  private readonly support = inject(SupportService);

  private readonly requestKey = generateTicketRequestKey();

  readonly types = signal<SupportTicketType[]>([]);
  readonly subscriptions = signal<CustomerPortalIspSubscription[]>([]);
  readonly loadingOptions = signal(true);
  readonly busy = signal(false);
  readonly errorKey = signal<string | null>(null);

  typeUUID = '';
  subscriptionUUID = '';
  subject = this.data?.initialSubject?.trim() ?? '';
  description = this.data?.initialDescription?.trim() ?? '';

  ngOnInit(): void {
    void this.loadOptions();
  }

  private async loadOptions(): Promise<void> {
    this.loadingOptions.set(true);
    try {
      const [typesResult, subsResult] = await Promise.all([
        this.support.listTicketTypes(),
        this.support.listInternetSubscriptions(),
      ]);
      this.types.set(typesResult);
      const defaultType = typesResult.find((t) => t.isDefault) ?? typesResult[0];
      if (defaultType && !this.typeUUID) {
        this.typeUUID = defaultType.typeUUID;
      }

      this.subscriptions.set(subsResult);
      const preselected = this.data?.preselectedSubscriptionUUID?.trim();
      if (preselected && subsResult.some((s) => s.subscriptionUUID === preselected)) {
        this.subscriptionUUID = preselected;
      }
    } catch (error) {
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.loadFailed'));
    } finally {
      this.loadingOptions.set(false);
    }
  }

  async submit(): Promise<void> {
    const trimmedSubject = this.subject.trim();
    const trimmedDescription = this.description.trim();
    if (!trimmedSubject || !trimmedDescription || this.busy()) {
      return;
    }

    this.busy.set(true);
    this.errorKey.set(null);
    try {
      const created = await this.support.createTicket({
        subject: trimmedSubject,
        description: trimmedDescription,
        typeUUID: this.typeUUID || undefined,
        subscriptionUUID: this.subscriptionUUID || undefined,
        requestKey: this.requestKey,
      });
      this.ref.close(created);
    } catch (error) {
      this.errorKey.set(mapSupportPortalErrorKey(error, 'support.errors.createFailed'));
    } finally {
      this.busy.set(false);
    }
  }
}
