import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { ApiError } from '../../services/api.service';

export type CallForwardFollowMeTarget = {
  target: string;
  ringSeconds: number;
};

export type CallForwardPolicy = {
  dnd: boolean;
  alwaysTarget: string | null;
  busyTarget: string | null;
  noAnswerTarget: string | null;
  noAnswerSeconds: number;
  followMe: boolean;
  followMeTargets: CallForwardFollowMeTarget[];
  revision: number;
  allowExternal: boolean;
};

export type CallForwardSavePayload = Omit<CallForwardPolicy, 'allowExternal'>;

export type CallForwardExtensionOption = {
  number: string;
  name: string;
};

export type CallForwardDialogData = {
  extension: string;
  name: string;
  policy: CallForwardPolicy;
  availableExtensions: CallForwardExtensionOption[];
  onSave: (payload: CallForwardSavePayload) => Promise<void>;
};

export type CallForwardDialogResult = boolean | 'unavailable';

const MIN_RING_SECONDS = 10;
const MAX_RING_SECONDS = 60;
const DEFAULT_RING_SECONDS = 20;
const MAX_FOLLOW_ME_TARGETS = 5;
const EXTERNAL_NUMBER_RE = /^\+?[0-9]{8,15}$/;

function isValidRingSeconds(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_RING_SECONDS && value <= MAX_RING_SECONDS;
}

function isUnavailableApiError(err: unknown): boolean {
  return (
    (err instanceof ApiError && (err.status === 404 || err.status === 403)) ||
    (typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      ((err as { status: unknown }).status === 404 || (err as { status: unknown }).status === 403))
  );
}

@Component({
  selector: 'mcp-voip-forward-target-field',
  standalone: true,
  imports: [MatFormFieldModule, MatInputModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-form-field appearance="outline" class="target-field">
      <mat-label>{{ label() }}</mat-label>
      @if (allowExternal()) {
        <input
          matInput
          type="text"
          maxlength="20"
          [disabled]="disabled()"
          [value]="value()"
          [placeholder]="placeholder()"
          (input)="onInput($event)"
        />
      } @else {
        <mat-select
          [disabled]="disabled()"
          [value]="value()"
          (selectionChange)="valueChange.emit($event.value)"
        >
          <mat-option value="">{{ 'voip.forward.none' | transloco }}</mat-option>
          @if (hasUnknownValue()) {
            <mat-option [value]="value()">{{ value() }}</mat-option>
          }
          @for (ext of extensions(); track ext.number) {
            <mat-option [value]="ext.number">{{ ext.number }} — {{ ext.name }}</mat-option>
          }
        </mat-select>
      }
    </mat-form-field>
  `,
  styles: [`
    .target-field {
      width: 100%;
    }
  `],
})
export class VoipForwardTargetFieldComponent {
  readonly label = input.required<string>();
  readonly value = input<string>('');
  readonly allowExternal = input<boolean>(false);
  readonly extensions = input<CallForwardExtensionOption[]>([]);
  readonly disabled = input<boolean>(false);
  readonly placeholder = input<string>('');
  readonly valueChange = output<string>();

  readonly hasUnknownValue = computed(() => {
    const current = this.value().trim();
    return Boolean(current) && !this.extensions().some((ext) => ext.number === current);
  });

  onInput(event: Event) {
    this.valueChange.emit((event.target as HTMLInputElement).value);
  }
}

@Component({
  selector: 'mcp-voip-call-forward-dialog',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSlideToggleModule,
    TranslocoPipe,
    VoipForwardTargetFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'voip.forward.title' | transloco }}</h2>
    <mat-dialog-content class="cf-content">
      <p class="hint">{{ 'voip.forward.subtitle' | transloco: { extension: data.extension, name: data.name } }}</p>

      <div class="toggle-block">
        <mat-slide-toggle
          [checked]="dnd()"
          [disabled]="saving()"
          (change)="onDndChange($event.checked)"
        >
          {{ 'voip.forward.dndLabel' | transloco }}
        </mat-slide-toggle>
        <small class="field-hint">{{ 'voip.forward.dndHint' | transloco }}</small>
      </div>

      @if (!allowExternal()) {
        <p class="info-note">{{ 'voip.forward.internalOnlyHint' | transloco }}</p>
      } @else {
        <p class="info-note">{{ 'voip.forward.externalAllowedHint' | transloco }}</p>
      }

      <mcp-voip-forward-target-field
        [label]="'voip.forward.alwaysTarget' | transloco"
        [value]="alwaysTarget()"
        [allowExternal]="allowExternal()"
        [extensions]="data.availableExtensions"
        [disabled]="saving()"
        [placeholder]="'voip.forward.targetPlaceholder' | transloco"
        (valueChange)="onAlwaysChange($event)"
      />

      <mcp-voip-forward-target-field
        [label]="'voip.forward.busyTarget' | transloco"
        [value]="busyTarget()"
        [allowExternal]="allowExternal()"
        [extensions]="data.availableExtensions"
        [disabled]="saving()"
        [placeholder]="'voip.forward.targetPlaceholder' | transloco"
        (valueChange)="onBusyChange($event)"
      />

      <div class="no-answer-row">
        <mcp-voip-forward-target-field
          [label]="'voip.forward.noAnswerTarget' | transloco"
          [value]="noAnswerTarget()"
          [allowExternal]="allowExternal()"
          [extensions]="data.availableExtensions"
          [disabled]="saving() || followMe()"
          [placeholder]="'voip.forward.targetPlaceholder' | transloco"
          (valueChange)="onNoAnswerChange($event)"
        />
        <mat-form-field appearance="outline" class="seconds-field">
          <mat-label>{{ 'voip.forward.noAnswerSeconds' | transloco }}</mat-label>
          <input
            matInput
            type="number"
            min="10"
            max="60"
            [disabled]="saving()"
            [value]="noAnswerSeconds()"
            (input)="onNoAnswerSecondsInput($event)"
          />
        </mat-form-field>
      </div>
      @if (followMe()) {
        <small class="field-hint">{{ 'voip.forward.followMeReplacesNoAnswer' | transloco }}</small>
      }

      <div class="follow-me-section">
        <div class="follow-me-header">
          <mat-slide-toggle
            [checked]="followMe()"
            [disabled]="saving()"
            (change)="onFollowMeChange($event.checked)"
          >
            {{ 'voip.forward.followMeLabel' | transloco }}
          </mat-slide-toggle>
          @if (followMe()) {
            <button
              matButton
              type="button"
              [disabled]="saving() || followMeTargets().length >= maxFollowMe"
              (click)="addFollowMe()"
            >
              <mat-icon>add</mat-icon>
              {{ 'voip.forward.addDestination' | transloco }}
            </button>
          }
        </div>

        @if (followMe()) {
          @if (followMeTargets().length === 0) {
            <p class="empty-follow-me">{{ 'voip.forward.followMeEmpty' | transloco }}</p>
          }
          @for (item of followMeTargets(); track $index) {
            <div class="follow-me-row">
              <span class="step-badge">{{ $index + 1 }}</span>
              <mcp-voip-forward-target-field
                class="follow-me-target"
                [label]="'voip.forward.destinationLabel' | transloco"
                [value]="item.target"
                [allowExternal]="allowExternal()"
                [extensions]="data.availableExtensions"
                [disabled]="saving()"
                [placeholder]="'voip.forward.targetPlaceholder' | transloco"
                (valueChange)="updateFollowMeTarget($index, $event)"
              />
              <mat-form-field appearance="outline" class="seconds-field">
                <mat-label>{{ 'voip.forward.ringSeconds' | transloco }}</mat-label>
                <input
                  matInput
                  type="number"
                  min="10"
                  max="60"
                  [disabled]="saving()"
                  [value]="item.ringSeconds"
                  (input)="updateFollowMeSeconds($index, $event)"
                />
              </mat-form-field>
              <div class="row-actions">
                <button
                  mat-icon-button
                  type="button"
                  [disabled]="saving() || $index === 0"
                  [attr.aria-label]="'voip.forward.moveUp' | transloco"
                  (click)="moveFollowMe($index, -1)"
                >
                  <mat-icon>arrow_upward</mat-icon>
                </button>
                <button
                  mat-icon-button
                  type="button"
                  [disabled]="saving() || $index === followMeTargets().length - 1"
                  [attr.aria-label]="'voip.forward.moveDown' | transloco"
                  (click)="moveFollowMe($index, 1)"
                >
                  <mat-icon>arrow_downward</mat-icon>
                </button>
                <button
                  mat-icon-button
                  type="button"
                  [disabled]="saving()"
                  [attr.aria-label]="'voip.forward.removeDestination' | transloco"
                  (click)="removeFollowMe($index)"
                >
                  <mat-icon>delete</mat-icon>
                </button>
              </div>
            </div>
          }
        }
      </div>

      @if (errorMessage(); as err) {
        <p class="error" role="alert">{{ err }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [disabled]="saving()" [mat-dialog-close]="false">
        {{ 'voip.actions.cancel' | transloco }}
      </button>
      <button matButton="filled" type="button" [disabled]="saving()" (click)="submit()">
        {{ 'voip.actions.save' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .cf-content {
      display: grid;
      gap: 12px;
      min-width: min(520px, 100%);
    }
    .hint {
      margin: 0;
      color: var(--muted, #666);
    }
    .toggle-block {
      display: grid;
      gap: 4px;
    }
    .field-hint {
      color: var(--muted, #666);
      font-size: 0.82rem;
    }
    .info-note {
      margin: 0;
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--surface-container, rgba(0, 0, 0, 0.04));
      font-size: 0.85rem;
    }
    .no-answer-row {
      display: grid;
      grid-template-columns: 1fr 140px;
      gap: 12px;
      align-items: start;
    }
    .seconds-field {
      width: 100%;
    }
    .follow-me-section {
      display: grid;
      gap: 10px;
      padding-top: 4px;
      border-top: 1px solid var(--border, rgba(0, 0, 0, 0.12));
    }
    .follow-me-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .empty-follow-me {
      margin: 0;
      color: var(--muted, #666);
      font-size: 0.85rem;
    }
    .follow-me-row {
      display: grid;
      grid-template-columns: 24px 1fr 110px auto;
      gap: 8px;
      align-items: center;
    }
    .step-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--surface-container, rgba(0, 0, 0, 0.08));
      font-size: 0.8rem;
      font-weight: 600;
    }
    .row-actions {
      display: flex;
      align-items: center;
    }
    .error {
      margin: 0;
      color: var(--danger, #b42318);
      font-size: 0.88rem;
    }
    @media (max-width: 600px) {
      .no-answer-row,
      .follow-me-row {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class VoipCallForwardDialogComponent {
  readonly data = inject<CallForwardDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<VoipCallForwardDialogComponent, CallForwardDialogResult>>(MatDialogRef);
  private readonly i18n = inject(PortalI18nService);

  readonly maxFollowMe = MAX_FOLLOW_ME_TARGETS;
  readonly allowExternal = signal(Boolean(this.data.policy.allowExternal));
  readonly dnd = signal(Boolean(this.data.policy.dnd));
  readonly alwaysTarget = signal(this.data.policy.alwaysTarget ?? '');
  readonly busyTarget = signal(this.data.policy.busyTarget ?? '');
  readonly noAnswerTarget = signal(this.data.policy.noAnswerTarget ?? '');
  readonly noAnswerSeconds = signal(this.data.policy.noAnswerSeconds || DEFAULT_RING_SECONDS);
  readonly followMe = signal(Boolean(this.data.policy.followMe));
  readonly followMeTargets = signal<CallForwardFollowMeTarget[]>(
    (this.data.policy.followMeTargets ?? []).map((item) => ({
      target: item.target,
      ringSeconds: item.ringSeconds || DEFAULT_RING_SECONDS,
    }))
  );
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  onDndChange(checked: boolean) {
    this.dnd.set(checked);
    this.errorMessage.set(null);
  }

  onAlwaysChange(value: string) {
    this.alwaysTarget.set(value);
    this.errorMessage.set(null);
  }

  onBusyChange(value: string) {
    this.busyTarget.set(value);
    this.errorMessage.set(null);
  }

  onNoAnswerChange(value: string) {
    this.noAnswerTarget.set(value);
    this.errorMessage.set(null);
  }

  onNoAnswerSecondsInput(event: Event) {
    const parsed = Number((event.target as HTMLInputElement).value);
    this.noAnswerSeconds.set(Number.isFinite(parsed) ? parsed : 0);
    this.errorMessage.set(null);
  }

  onFollowMeChange(checked: boolean) {
    this.followMe.set(checked);
    if (checked && this.followMeTargets().length === 0) {
      this.followMeTargets.set([{ target: '', ringSeconds: DEFAULT_RING_SECONDS }]);
    }
    this.errorMessage.set(null);
  }

  addFollowMe() {
    if (this.followMeTargets().length >= MAX_FOLLOW_ME_TARGETS) return;
    this.followMeTargets.update((list) => [
      ...list,
      { target: '', ringSeconds: DEFAULT_RING_SECONDS },
    ]);
    this.errorMessage.set(null);
  }

  removeFollowMe(index: number) {
    this.followMeTargets.update((list) => list.filter((_, i) => i !== index));
    this.errorMessage.set(null);
  }

  moveFollowMe(index: number, delta: -1 | 1) {
    const nextIndex = index + delta;
    const list = [...this.followMeTargets()];
    if (nextIndex < 0 || nextIndex >= list.length) return;
    const [item] = list.splice(index, 1);
    list.splice(nextIndex, 0, item);
    this.followMeTargets.set(list);
    this.errorMessage.set(null);
  }

  updateFollowMeTarget(index: number, target: string) {
    this.followMeTargets.update((list) =>
      list.map((item, i) => (i === index ? { ...item, target } : item))
    );
    this.errorMessage.set(null);
  }

  updateFollowMeSeconds(index: number, event: Event) {
    const parsed = Number((event.target as HTMLInputElement).value);
    this.followMeTargets.update((list) =>
      list.map((item, i) =>
        i === index ? { ...item, ringSeconds: Number.isFinite(parsed) ? parsed : 0 } : item
      )
    );
    this.errorMessage.set(null);
  }

  private validateTarget(raw: string): string | null {
    const target = raw.trim();
    if (!target) return null;
    if (target === this.data.extension) {
      return this.i18n.t('voip.forward.errorSelfTarget');
    }
    const isAccountExtension = this.data.availableExtensions.some((ext) => ext.number === target);
    if (isAccountExtension) return null;
    if (EXTERNAL_NUMBER_RE.test(target)) {
      return this.allowExternal() ? null : this.i18n.t('voip.forward.errorExternalDisabled');
    }
    return this.i18n.t('voip.forward.errorInvalidTarget');
  }

  private buildValidatedPayload(): CallForwardSavePayload | null {
    const noAnswerSeconds = this.noAnswerSeconds();
    if (!isValidRingSeconds(noAnswerSeconds)) {
      this.errorMessage.set(this.i18n.t('voip.forward.errorInvalidSeconds'));
      return null;
    }

    const always = this.alwaysTarget().trim();
    const busy = this.busyTarget().trim();
    const noAnswer = this.noAnswerTarget().trim();
    for (const candidate of [always, busy, noAnswer]) {
      const err = this.validateTarget(candidate);
      if (err) {
        this.errorMessage.set(err);
        return null;
      }
    }

    const followMeEnabled = this.followMe();
    const followMeItems = this.followMeTargets();
    if (followMeEnabled) {
      if (followMeItems.length === 0 || followMeItems.length > MAX_FOLLOW_ME_TARGETS) {
        this.errorMessage.set(this.i18n.t('voip.forward.errorFollowMeRequired'));
        return null;
      }
      for (const item of followMeItems) {
        const target = item.target.trim();
        if (!target) {
          this.errorMessage.set(this.i18n.t('voip.forward.errorFollowMeRequired'));
          return null;
        }
        const targetErr = this.validateTarget(target);
        if (targetErr) {
          this.errorMessage.set(targetErr);
          return null;
        }
        if (!isValidRingSeconds(item.ringSeconds)) {
          this.errorMessage.set(this.i18n.t('voip.forward.errorInvalidSeconds'));
          return null;
        }
      }
    }

    return {
      dnd: this.dnd(),
      alwaysTarget: always || null,
      busyTarget: busy || null,
      noAnswerTarget: noAnswer || null,
      noAnswerSeconds,
      followMe: followMeEnabled,
      followMeTargets: followMeEnabled
        ? followMeItems.map((item) => ({
            target: item.target.trim(),
            ringSeconds: item.ringSeconds,
          }))
        : [],
      revision: this.data.policy.revision,
    };
  }

  async submit() {
    if (this.saving()) return;
    const payload = this.buildValidatedPayload();
    if (!payload) return;

    this.errorMessage.set(null);
    this.saving.set(true);
    try {
      await this.data.onSave(payload);
      this.ref.close(true);
    } catch (err) {
      if (isUnavailableApiError(err)) {
        this.ref.close('unavailable');
        return;
      }
      this.errorMessage.set(this.mapSaveError(err));
    } finally {
      this.saving.set(false);
    }
  }

  private mapSaveError(err: unknown): string {
    if (err instanceof ApiError) {
      const msg = (err.message ?? '').toLowerCase();
      if (err.status === 409 || msg.includes('revision')) {
        return this.i18n.t('voip.forward.errorRevisionConflict');
      }
      if (msg.includes('external forwarding is disabled')) {
        return this.i18n.t('voip.forward.errorExternalDisabled');
      }
      if (msg.includes('invalid forward target')) {
        return this.i18n.t('voip.forward.errorInvalidTarget');
      }
      if (err.message) {
        return err.message;
      }
    }
    return this.i18n.t('voip.actions.callForwardSaveError');
  }
}
