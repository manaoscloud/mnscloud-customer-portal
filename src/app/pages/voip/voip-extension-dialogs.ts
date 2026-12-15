import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';

export type ConfirmResetPasswordData = {
  extension: string;
  name: string;
};

export type SipPasswordDialogData = {
  username: string;
  password: string;
};

export type VoicemailPinDialogData = {
  extension: string;
};

export type DisplayNameDialogData = {
  extension: string;
  currentName: string;
};

@Component({
  selector: 'mcp-voip-confirm-reset-password-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'voip.actions.resetPasswordTitle' | transloco }}</h2>
    <mat-dialog-content>
      <p>{{ 'voip.actions.resetPasswordConfirm' | transloco: data }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="false">
        {{ 'voip.actions.cancel' | transloco }}
      </button>
      <button matButton="filled" type="button" [mat-dialog-close]="true">
        {{ 'voip.actions.confirmResetPassword' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
})
export class VoipConfirmResetPasswordDialogComponent {
  readonly data = inject<ConfirmResetPasswordData>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'mcp-voip-sip-password-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'voip.actions.sipPasswordTitle' | transloco }}</h2>
    <mat-dialog-content class="sip-content">
      <p class="warning" role="alert">{{ 'voip.actions.sipPasswordWarning' | transloco }}</p>
      <div class="credential-row">
        <span class="label">{{ 'voip.actions.sipUsername' | transloco }}</span>
        <code class="value">{{ username() }}</code>
      </div>
      <div class="credential-row">
        <span class="label">{{ 'voip.actions.sipPassword' | transloco }}</span>
        <div class="password-box">
          <code class="value">{{ password() }}</code>
          <button mat-icon-button type="button" (click)="copyPassword()" [attr.aria-label]="'voip.actions.copyPassword' | transloco">
            <mat-icon>{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
          </button>
        </div>
        @if (copied()) {
          <small class="copied-note">{{ 'voip.actions.copied' | transloco }}</small>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="filled" type="button" (click)="close()">
        {{ 'voip.actions.close' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .sip-content {
      display: grid;
      gap: 12px;
      min-width: min(360px, 100%);
    }
    .warning {
      margin: 0;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--warning-container, #fffaeb);
      color: var(--warning, #b54708);
      font-size: 0.9rem;
    }
    .credential-row {
      display: grid;
      gap: 4px;
    }
    .label {
      font-size: 0.8rem;
      color: var(--muted, #666);
      font-weight: 600;
    }
    .password-box {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .value {
      flex: 1;
      padding: 8px 10px;
      border-radius: 6px;
      background: var(--surface-muted, rgba(0, 0, 0, 0.05));
      font-family: monospace;
      word-break: break-all;
    }
    .copied-note {
      color: var(--success, #067647);
      font-weight: 500;
    }
  `],
})
export class VoipSipPasswordDialogComponent implements OnDestroy {
  private readonly data = inject<SipPasswordDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<VoipSipPasswordDialogComponent>>(MatDialogRef);

  readonly username = signal(this.data.username);
  readonly password = signal(this.data.password);
  readonly copied = signal(false);

  async copyPassword() {
    const value = this.password();
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  close() {
    this.clearSecret();
    this.ref.close();
  }

  ngOnDestroy() {
    this.clearSecret();
  }

  private clearSecret() {
    this.password.set('');
    this.data.password = '';
  }
}

@Component({
  selector: 'mcp-voip-voicemail-pin-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'voip.actions.voicemailPinTitle' | transloco }}</h2>
    <mat-dialog-content>
      <p class="hint">{{ 'voip.actions.voicemailPinHint' | transloco: data }}</p>
      <mat-form-field appearance="outline" class="full-width">
        <mat-label>{{ 'voip.actions.voicemailPinLabel' | transloco }}</mat-label>
        <input
          matInput
          type="password"
          inputmode="numeric"
          autocomplete="new-password"
          maxlength="8"
          [value]="pin()"
          (input)="onInput($event)"
        />
      </mat-form-field>
      @if (error()) {
        <p class="error" role="alert">{{ 'voip.actions.voicemailPinInvalid' | transloco }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="null">
        {{ 'voip.actions.cancel' | transloco }}
      </button>
      <button matButton="filled" type="button" (click)="submit()">
        {{ 'voip.actions.save' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .full-width { width: 100%; }
    .hint { margin-top: 0; color: var(--muted, #666); }
    .error { margin: 4px 0 0; color: var(--danger, #b42318); font-size: 0.85rem; }
  `],
})
export class VoipVoicemailPinDialogComponent {
  readonly data = inject<VoicemailPinDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<VoipVoicemailPinDialogComponent, string | null>>(MatDialogRef);

  readonly pin = signal('');
  readonly error = signal(false);

  onInput(event: Event) {
    this.pin.set((event.target as HTMLInputElement).value);
    this.error.set(false);
  }

  submit() {
    const trimmed = this.pin().trim();
    if (!/^\d{4,8}$/.test(trimmed)) {
      this.error.set(true);
      return;
    }
    this.error.set(false);
    this.ref.close(trimmed);
  }
}

@Component({
  selector: 'mcp-voip-display-name-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'voip.actions.displayNameTitle' | transloco }}</h2>
    <mat-dialog-content>
      <p class="hint">{{ 'voip.actions.displayNameHint' | transloco: data }}</p>
      <mat-form-field appearance="outline" class="full-width">
        <mat-label>{{ 'voip.actions.displayNameLabel' | transloco }}</mat-label>
        <input
          matInput
          type="text"
          maxlength="60"
          [value]="displayName()"
          (input)="onInput($event)"
        />
      </mat-form-field>
      @if (error()) {
        <p class="error" role="alert">{{ 'voip.actions.displayNameInvalid' | transloco }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="null">
        {{ 'voip.actions.cancel' | transloco }}
      </button>
      <button matButton="filled" type="button" (click)="submit()">
        {{ 'voip.actions.save' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .full-width { width: 100%; }
    .hint { margin-top: 0; color: var(--muted, #666); }
    .error { margin: 4px 0 0; color: var(--danger, #b42318); font-size: 0.85rem; }
  `],
})
export class VoipDisplayNameDialogComponent {
  readonly data = inject<DisplayNameDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<VoipDisplayNameDialogComponent, string | null>>(MatDialogRef);

  readonly displayName = signal(this.data.currentName ?? '');
  readonly error = signal(false);

  onInput(event: Event) {
    this.displayName.set((event.target as HTMLInputElement).value);
    this.error.set(false);
  }

  submit() {
    const trimmed = this.displayName().trim();
    if (trimmed.length < 1 || trimmed.length > 60 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
      this.error.set(true);
      return;
    }
    this.error.set(false);
    this.ref.close(trimmed);
  }
}
