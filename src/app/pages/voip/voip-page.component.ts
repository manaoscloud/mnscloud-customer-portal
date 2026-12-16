import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { ApiError, ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import {
  VoipConfirmResetPasswordDialogComponent,
  VoipDisplayNameDialogComponent,
  VoipSipPasswordDialogComponent,
  VoipVoicemailPinDialogComponent,
} from './voip-extension-dialogs';
import {
  type CallForwardDialogResult,
  type CallForwardFollowMeTarget,
  type CallForwardPolicy,
  type CallForwardSavePayload,
  VoipCallForwardDialogComponent,
} from './voip-call-forward-dialog.component';
import {
  type CdrRecordingDialogData,
  VoipCdrRecordingDialogComponent,
} from './voip-cdr-recording-dialog.component';

export type VoipAccount = {
  VpaUUID: string;
  VpaName: string;
  VpaKind: string;
  VpaNotes: string | null;
  ExtensionsCount: number;
  TrunksCount: number;
  QueuesCount: number;
  CreatedAt: string;
};

export type VoipExtension = {
  VpeUUID: string;
  VpeExtension: string;
  VpeName: string;
  VpeKind: string;
  VpeStatus: number;
  VpeCallerIdExternal: string | null;
  VpeCallerIdInternal: string | null;
  VpeCallerIdName?: string | null;
  CanManage?: boolean | number;
  VmEnabled?: boolean | number;
  ForwardActive?: boolean | number;
  DndActive?: boolean | number;
};

export type VoipCdr = {
  CdrUUID: string;
  VoipPabxAccountVpaUUID: string;
  AccountName: string;
  ExtensionNumber: string;
  Direction: string;
  CallerNumber: string;
  CallerName: string | null;
  DestinationNumber: string;
  Status: string | null;
  DurationSeconds: number;
  BillSeconds: number;
  StartedAt: string;
  HasRecording?: boolean | number;
};

export type VoipPortalNumber = {
  VddUUID: string;
  VddNumber: string;
  Available: number;
  AccountUUID: string | null;
  AccountName: string | null;
  RouteType: string | null;
  RouteTargetName: string | null;
};

export type VoipPortabilityNumberItem = {
  VpiNumber: string;
  VpiStatus: string;
};

export type VoipPortalPortabilityOrder = {
  VpoUUID: string;
  VpoID: string;
  VpoDirection: string;
  VpoStatus: string;
  VpoRequestedAt: string | null;
  VpoScheduledWindowStartAt: string | null;
  VpoScheduledWindowEndAt: string | null;
  VpoCompletedAt: string | null;
  Numbers: VoipPortabilityNumberItem[];
};

type AccountsResponse = {
  items: VoipAccount[];
};

type ExtensionsResponse = {
  items: VoipExtension[];
};

type CdrsResponse = {
  items: VoipCdr[];
  total?: number;
  limit?: number;
  offset?: number;
};

type NumbersResponse = {
  items: VoipPortalNumber[];
};

type PortabilityOrdersResponse = {
  items: VoipPortalPortabilityOrder[];
};

type PhoneStatusResponse = {
  available?: boolean;
  lineCount?: number;
};

type PhoneHandoffResponse = {
  code?: string;
  expiresIn?: number;
  path?: string;
};

type SipPasswordResetResponse = {
  extensionUUID?: string;
  ExtensionUUID?: string;
  username?: string;
  Username?: string;
  password?: string;
  Password?: string;
};

type CallForwardApiResponse = {
  dnd?: boolean | number;
  VcfDnd?: boolean | number;
  alwaysTarget?: string | null;
  VcfAlwaysTarget?: string | null;
  busyTarget?: string | null;
  VcfBusyTarget?: string | null;
  noAnswerTarget?: string | null;
  VcfNoAnswerTarget?: string | null;
  noAnswerSeconds?: number;
  VcfNoAnswerSeconds?: number;
  followMe?: boolean | number;
  VcfFollowMe?: boolean | number;
  followMeTargets?: Array<{ target?: string; VfmTarget?: string; ringSeconds?: number; VfmRingSeconds?: number }>;
  revision?: number;
  VcfRevision?: number;
  allowExternal?: boolean | number;
  AllowExternal?: boolean | number;
  VpaAllowExternalForward?: boolean | number;
};

function normalizeCallForwardPolicy(raw: CallForwardApiResponse | undefined): CallForwardPolicy {
  const targets: CallForwardFollowMeTarget[] = Array.isArray(raw?.followMeTargets)
    ? raw.followMeTargets
        .map((item) => ({
          target: (item.target ?? item.VfmTarget ?? '').trim(),
          ringSeconds: Number(item.ringSeconds ?? item.VfmRingSeconds ?? 20) || 20,
        }))
        .filter((item) => Boolean(item.target))
    : [];

  return {
    dnd: Boolean(raw?.dnd ?? raw?.VcfDnd),
    alwaysTarget: (raw?.alwaysTarget ?? raw?.VcfAlwaysTarget ?? null) || null,
    busyTarget: (raw?.busyTarget ?? raw?.VcfBusyTarget ?? null) || null,
    noAnswerTarget: (raw?.noAnswerTarget ?? raw?.VcfNoAnswerTarget ?? null) || null,
    noAnswerSeconds: Number(raw?.noAnswerSeconds ?? raw?.VcfNoAnswerSeconds ?? 20) || 20,
    followMe: Boolean(raw?.followMe ?? raw?.VcfFollowMe),
    followMeTargets: targets,
    revision: Number(raw?.revision ?? raw?.VcfRevision ?? 0),
    allowExternal: Boolean(raw?.allowExternal ?? raw?.AllowExternal ?? raw?.VpaAllowExternalForward),
  };
}

function isCallForwardPolicyActive(policy: Pick<CallForwardPolicy, 'dnd' | 'alwaysTarget' | 'busyTarget' | 'noAnswerTarget' | 'followMe' | 'followMeTargets'>): boolean {
  return Boolean(
    policy.dnd ||
      policy.alwaysTarget ||
      policy.busyTarget ||
      policy.noAnswerTarget ||
      (policy.followMe && policy.followMeTargets.length > 0)
  );
}

type Tab = 'extensions' | 'cdrs' | 'numbers' | 'portability';
export type CdrPeriodPreset = 'today' | '7d' | '30d' | 'custom';

const CDR_PAGE_LIMIT = 25;
const MAX_CDR_RANGE_DAYS = 366;
const ROUTE_TYPE_KEYS = new Set(['extension', 'ivr', 'queue', 'group', 'custom']);
const PORTABILITY_STATUS_KEYS = new Set([
  'requested',
  'scheduled',
  'confirmed',
  'completed',
  'rejected',
  'cancelled',
]);

function isUnavailableError(err: unknown): boolean {
  return (
    (err instanceof ApiError && (err.status === 404 || err.status === 403)) ||
    (typeof err === 'object' && err !== null && 'status' in err &&
      ((err as { status: unknown }).status === 404 || (err as { status: unknown }).status === 403))
  );
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addLocalDays(date: Date, deltaDays: number): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + deltaDays);
  return copy;
}

function localCdrRange(fromDate: Date, toDate: Date): { from: string; to: string } {
  const from = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), 0, 0, 0);
  const to = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 1, 0, 0, 0);
  return { from: from.toISOString(), to: to.toISOString() };
}

function parseIsoDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (parsed.getFullYear() !== y || parsed.getMonth() !== m - 1 || parsed.getDate() !== d) {
    return null;
  }
  return parsed;
}

@Component({
  selector: 'mcp-voip-page',
  standalone: true,
  imports: [CommonModule, DatePipe, MatButtonModule, MatCardModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'voip.title' | transloco }}</h1>
          <p>{{ 'voip.description' | transloco }}</p>
        </div>
        @if (phoneAvailable()) {
          <button
            matButton="filled"
            type="button"
            class="softphone-button"
            [disabled]="openingPhone()"
            (click)="openSoftphone()"
          >
            <mat-icon>headset_mic</mat-icon>
            {{ 'voip.phone.open' | transloco }}
          </button>
        }
      </header>

      @if (error()) {
        <p class="card" role="alert">{{ 'voip.error' | transloco }}</p>
      }
      @if (loading()) {
        <p role="status">{{ 'voip.loading' | transloco }}</p>
      } @else if (!error() && accounts().length === 0 && numbersForbidden() && portabilityForbidden()) {
        <p class="card">{{ 'voip.empty' | transloco }}</p>
      }

      @if (accounts().length > 0) {
        <div class="accounts">
          @for (acc of accounts(); track acc.VpaUUID) {
            <article
              class="card account"
              [class.selected]="selectedAccount()?.VpaUUID === acc.VpaUUID"
              (click)="selectAccount(acc)"
            >
              <span class="icon-badge">
                <mat-icon>phone_in_talk</mat-icon>
              </span>
              <div class="account-details">
                <h2>{{ acc.VpaName }}</h2>
                <div class="meta-row">
                  <small class="counter">{{ acc.ExtensionsCount }} {{ 'voip.extensions' | transloco }}</small>
                  <small class="counter">{{ acc.QueuesCount }} {{ 'voip.queues' | transloco }}</small>
                  <small class="counter">{{ acc.TrunksCount }} {{ 'voip.trunks' | transloco }}</small>
                </div>
              </div>
              <div class="account-status">
                <span class="badge">{{ 'voip.active' | transloco }}</span>
              </div>
            </article>
          }
        </div>
      }

      @if (!loading() && !error() && (accounts().length > 0 || !numbersForbidden() || !portabilityForbidden())) {
        <section class="details-section">
          <header class="details-header">
            @if (selectedAccount(); as acc) {
              <h3>{{ acc.VpaName }}</h3>
            }
            <nav class="tabs" role="tablist">
              @if (selectedAccount()) {
                <button
                  matButton
                  type="button"
                  role="tab"
                  [attr.aria-selected]="activeTab() === 'extensions'"
                  [class.active-tab]="activeTab() === 'extensions'"
                  (click)="setTab('extensions')"
                >
                  <mat-icon>contacts</mat-icon>
                  {{ 'voip.tabExtensions' | transloco }}
                </button>
                @if (!cdrsForbidden()) {
                  <button
                    matButton
                    type="button"
                    role="tab"
                    [attr.aria-selected]="activeTab() === 'cdrs'"
                    [class.active-tab]="activeTab() === 'cdrs'"
                    (click)="setTab('cdrs')"
                  >
                    <mat-icon>history</mat-icon>
                    {{ 'voip.tabCdrs' | transloco }}
                  </button>
                }
              }
              @if (!numbersForbidden()) {
                <button
                  matButton
                  type="button"
                  role="tab"
                  [attr.aria-selected]="activeTab() === 'numbers'"
                  [class.active-tab]="activeTab() === 'numbers'"
                  (click)="setTab('numbers')"
                >
                  <mat-icon>dialpad</mat-icon>
                  {{ 'voip.tabNumbers' | transloco }}
                </button>
              }
              @if (!portabilityForbidden()) {
                <button
                  matButton
                  type="button"
                  role="tab"
                  [attr.aria-selected]="activeTab() === 'portability'"
                  [class.active-tab]="activeTab() === 'portability'"
                  (click)="setTab('portability')"
                >
                  <mat-icon>swap_horiz</mat-icon>
                  {{ 'voip.tabPortability' | transloco }}
                </button>
              }
            </nav>
          </header>

          @if (activeTab() === 'extensions' && selectedAccount()) {
            @if (loadingExtensions()) {
              <p role="status">{{ 'voip.loadingExtensions' | transloco }}</p>
            } @else if (extensions().length === 0) {
              <p class="card">{{ 'voip.emptyExtensions' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.extensionNumber' | transloco }}</th>
                      <th>{{ 'voip.extensionName' | transloco }}</th>
                      <th>{{ 'voip.extensionCallerId' | transloco }}</th>
                      <th>{{ 'voip.extensionKind' | transloco }}</th>
                      <th>{{ 'voip.extensionStatus' | transloco }}</th>
                      @if (hasManageableExtensions()) {
                        <th>{{ 'voip.extensionActions' | transloco }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (ext of extensions(); track ext.VpeUUID) {
                      <tr>
                        <td [attr.data-label]="'voip.extensionNumber' | transloco">
                          <strong>{{ ext.VpeExtension }}</strong>
                        </td>
                        <td [attr.data-label]="'voip.extensionName' | transloco">
                          {{ ext.VpeCallerIdName || ext.VpeName }}
                        </td>
                        <td [attr.data-label]="'voip.extensionCallerId' | transloco">
                          {{ ext.VpeCallerIdExternal || ext.VpeCallerIdInternal || '—' }}
                        </td>
                        <td [attr.data-label]="'voip.extensionKind' | transloco">
                          <span class="badge">{{ ext.VpeKind }}</span>
                        </td>
                        <td [attr.data-label]="'voip.extensionStatus' | transloco">
                          <div class="status-badges">
                            <span class="badge" [class.badge-active]="ext.VpeStatus === 1">
                              {{ ext.VpeStatus === 1 ? ('voip.active' | transloco) : ('voip.inactive' | transloco) }}
                            </span>
                            @if (isExtensionDnd(ext)) {
                              <span class="badge badge-dnd">
                                {{ 'voip.forward.dndBadge' | transloco }}
                              </span>
                            } @else if (isExtensionForwardActive(ext)) {
                              <span class="badge badge-forward">
                                {{ 'voip.forward.activeBadge' | transloco }}
                              </span>
                            }
                          </div>
                        </td>
                        @if (hasManageableExtensions()) {
                          <td class="actions-cell" [attr.data-label]="'voip.extensionActions' | transloco">
                            @if (canManageExtension(ext)) {
                              <div class="ext-actions">
                                <button
                                  matButton
                                  type="button"
                                  [disabled]="busyExtensionUuid() === ext.VpeUUID"
                                  (click)="resetSipPassword(ext)"
                                >
                                  {{ 'voip.actions.resetPassword' | transloco }}
                                </button>
                                @if (hasVoicemail(ext)) {
                                  <button
                                    matButton
                                    type="button"
                                    [disabled]="busyExtensionUuid() === ext.VpeUUID"
                                    (click)="setVoicemailPin(ext)"
                                  >
                                    {{ 'voip.actions.voicemailPin' | transloco }}
                                  </button>
                                }
                                <button
                                  matButton
                                  type="button"
                                  [disabled]="busyExtensionUuid() === ext.VpeUUID"
                                  (click)="setDisplayName(ext)"
                                >
                                  {{ 'voip.actions.displayName' | transloco }}
                                </button>
                                <button
                                  matButton
                                  type="button"
                                  [disabled]="busyExtensionUuid() === ext.VpeUUID"
                                  (click)="configureCallForward(ext)"
                                >
                                  {{ 'voip.actions.callForward' | transloco }}
                                </button>
                              </div>
                            } @else {
                              <span class="muted">—</span>
                            }
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          @if (activeTab() === 'cdrs' && selectedAccount() && !cdrsForbidden()) {
            <div class="cdr-filters card">
              <div class="cdr-presets" role="group" [attr.aria-label]="'voip.cdrPeriodLabel' | transloco">
                <button
                  matButton
                  type="button"
                  [class.active-tab]="cdrPeriod() === 'today'"
                  [attr.aria-pressed]="cdrPeriod() === 'today'"
                  (click)="setCdrPeriod('today')"
                >
                  {{ 'voip.cdrPeriodToday' | transloco }}
                </button>
                <button
                  matButton
                  type="button"
                  [class.active-tab]="cdrPeriod() === '7d'"
                  [attr.aria-pressed]="cdrPeriod() === '7d'"
                  (click)="setCdrPeriod('7d')"
                >
                  {{ 'voip.cdrPeriod7d' | transloco }}
                </button>
                <button
                  matButton
                  type="button"
                  [class.active-tab]="cdrPeriod() === '30d'"
                  [attr.aria-pressed]="cdrPeriod() === '30d'"
                  (click)="setCdrPeriod('30d')"
                >
                  {{ 'voip.cdrPeriod30d' | transloco }}
                </button>
                <button
                  matButton
                  type="button"
                  [class.active-tab]="cdrPeriod() === 'custom'"
                  [attr.aria-pressed]="cdrPeriod() === 'custom'"
                  (click)="setCdrPeriod('custom')"
                >
                  {{ 'voip.cdrPeriodCustom' | transloco }}
                </button>
              </div>
              @if (cdrPeriod() === 'custom') {
                <div class="cdr-custom-dates">
                  <label>
                    <span>{{ 'voip.cdrFrom' | transloco }}</span>
                    <input
                      type="date"
                      [value]="cdrCustomFrom()"
                      (input)="onCustomDateInput('from', $event)"
                    />
                  </label>
                  <label>
                    <span>{{ 'voip.cdrTo' | transloco }}</span>
                    <input
                      type="date"
                      [value]="cdrCustomTo()"
                      (input)="onCustomDateInput('to', $event)"
                    />
                  </label>
                  <button matButton="filled" type="button" (click)="applyCustomCdrPeriod()">
                    {{ 'voip.cdrApply' | transloco }}
                  </button>
                </div>
              }
              @if (cdrFilterError(); as filterError) {
                <p class="filter-error" role="alert">{{ filterError | transloco }}</p>
              }
            </div>

            @if (loadingCdrs()) {
              <p role="status">{{ 'voip.loadingCdrs' | transloco }}</p>
            } @else if (cdrs().length === 0) {
              <p class="card">{{ 'voip.emptyCdrs' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.cdrDate' | transloco }}</th>
                      <th>{{ 'voip.cdrSource' | transloco }}</th>
                      <th>{{ 'voip.cdrDestination' | transloco }}</th>
                      <th>{{ 'voip.cdrDirection' | transloco }}</th>
                      <th>{{ 'voip.cdrDuration' | transloco }}</th>
                      <th>{{ 'voip.cdrDisposition' | transloco }}</th>
                      @if (hasAnyRecording()) {
                        <th>{{ 'voip.cdrRecording' | transloco }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (cdr of cdrs(); track cdr.CdrUUID) {
                      <tr>
                        <td [attr.data-label]="'voip.cdrDate' | transloco">{{ cdr.StartedAt | date: 'short' }}</td>
                        <td [attr.data-label]="'voip.cdrSource' | transloco">{{ cdrSource(cdr) }}</td>
                        <td [attr.data-label]="'voip.cdrDestination' | transloco">{{ cdr.DestinationNumber }}</td>
                        <td [attr.data-label]="'voip.cdrDirection' | transloco">
                          <span class="badge">{{ cdr.Direction }}</span>
                        </td>
                        <td [attr.data-label]="'voip.cdrDuration' | transloco">{{ cdr.DurationSeconds }}s</td>
                        <td [attr.data-label]="'voip.cdrDisposition' | transloco">
                          <span class="badge" [class.badge-active]="cdr.Status?.toUpperCase() === 'ANSWERED'">
                            {{ cdr.Status }}
                          </span>
                        </td>
                        @if (hasAnyRecording()) {
                          <td class="actions-cell" [attr.data-label]="'voip.cdrRecording' | transloco">
                            @if (hasRecording(cdr)) {
                              <div class="cdr-recording-actions">
                                <mat-icon class="recording-icon" aria-hidden="true">mic</mat-icon>
                                <button
                                  matButton
                                  type="button"
                                  [disabled]="busyRecordingUuid() === cdr.CdrUUID"
                                  (click)="listenRecording(cdr)"
                                >
                                  {{ 'voip.recording.listen' | transloco }}
                                </button>
                                <button
                                  matButton
                                  type="button"
                                  [disabled]="busyRecordingUuid() === cdr.CdrUUID"
                                  (click)="downloadRecording(cdr)"
                                >
                                  {{ 'voip.recording.download' | transloco }}
                                </button>
                              </div>
                            } @else {
                              <span class="muted">—</span>
                            }
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <div class="pagination-bar">
                <span class="muted">
                  {{ cdrOffset() + 1 }}–{{ cdrOffset() + cdrs().length }}
                  @if (cdrTotal() !== null) {
                    / {{ cdrTotal() }}
                  }
                </span>
                <div class="pagination-buttons">
                  <button
                    matButton
                    type="button"
                    [disabled]="loadingCdrs() || cdrOffset() === 0"
                    (click)="pageCdrs(-1)"
                  >
                    {{ 'voip.cdrPrevious' | transloco }}
                  </button>
                  <button
                    matButton
                    type="button"
                    [disabled]="loadingCdrs() || !hasNextCdrs()"
                    (click)="pageCdrs(1)"
                  >
                    {{ 'voip.cdrNext' | transloco }}
                  </button>
                </div>
              </div>
            }
          }

          @if (activeTab() === 'numbers' && !numbersForbidden()) {
            @if (loadingNumbers()) {
              <p role="status">{{ 'voip.loadingNumbers' | transloco }}</p>
            } @else if (numbersError()) {
              <p class="card" role="alert">{{ 'voip.numbersError' | transloco }}</p>
            } @else if (numbers().length === 0) {
              <p class="card">{{ 'voip.emptyNumbers' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.numberColumn' | transloco }}</th>
                      <th>{{ 'voip.numberStatus' | transloco }}</th>
                      <th>{{ 'voip.numberRingsAt' | transloco }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (num of numbers(); track num.VddUUID) {
                      <tr>
                        <td [attr.data-label]="'voip.numberColumn' | transloco"><strong>{{ num.VddNumber }}</strong></td>
                        <td [attr.data-label]="'voip.numberStatus' | transloco">
                          <span
                            class="badge"
                            [class.badge-active]="num.Available === 1"
                            [class.badge-suspended]="num.Available !== 1"
                          >
                            {{ num.Available === 1 ? ('voip.active' | transloco) : ('voip.suspended' | transloco) }}
                          </span>
                        </td>
                        <td [attr.data-label]="'voip.numberRingsAt' | transloco">
                          @if (hasDestination(num)) {
                            <span>
                              @if (num.AccountName) {
                                <strong>{{ num.AccountName }}</strong>
                              }
                              @if (routeTypeKey(num.RouteType); as rtKey) {
                                <span> · {{ rtKey | transloco }}</span>
                              } @else if (num.RouteType) {
                                <span> · {{ num.RouteType }}</span>
                              }
                              @if (num.RouteTargetName) {
                                <span>: {{ num.RouteTargetName }}</span>
                              }
                            </span>
                          } @else {
                            <span class="muted">{{ 'voip.noDestination' | transloco }}</span>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          @if (activeTab() === 'portability' && !portabilityForbidden()) {
            @if (loadingPortability()) {
              <p role="status">{{ 'voip.loadingPortability' | transloco }}</p>
            } @else if (portabilityError()) {
              <p class="card" role="alert">{{ 'voip.portabilityError' | transloco }}</p>
            } @else if (portabilityOrders().length === 0) {
              <p class="card">{{ 'voip.emptyPortability' | transloco }}</p>
            } @else {
              <div class="table-container card">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'voip.portabilityId' | transloco }}</th>
                      <th>{{ 'voip.portabilityDirection' | transloco }}</th>
                      <th>{{ 'voip.portabilityStatus' | transloco }}</th>
                      <th>{{ 'voip.portabilityRequestedAt' | transloco }}</th>
                      <th>{{ 'voip.portabilityWindow' | transloco }}</th>
                      <th>{{ 'voip.portabilityNumbers' | transloco }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (order of portabilityOrders(); track order.VpoUUID) {
                      <tr>
                        <td [attr.data-label]="'voip.portabilityId' | transloco"><strong>{{ order.VpoID }}</strong></td>
                        <td [attr.data-label]="'voip.portabilityDirection' | transloco">
                          <span class="badge">
                            @if (portabilityDirectionKey(order.VpoDirection); as dirKey) {
                              {{ dirKey | transloco }}
                            } @else {
                              {{ order.VpoDirection }}
                            }
                          </span>
                        </td>
                        <td [attr.data-label]="'voip.portabilityStatus' | transloco">
                          <span class="badge" [class.badge-active]="isPortabilityCompleted(order.VpoStatus)">
                            @if (portabilityStatusKey(order.VpoStatus); as statusKey) {
                              {{ statusKey | transloco }}
                            } @else {
                              {{ order.VpoStatus }}
                            }
                          </span>
                        </td>
                        <td [attr.data-label]="'voip.portabilityRequestedAt' | transloco">
                          {{ order.VpoRequestedAt ? (order.VpoRequestedAt | date: 'short') : '—' }}
                        </td>
                        <td [attr.data-label]="'voip.portabilityWindow' | transloco">
                          @if (order.VpoScheduledWindowStartAt || order.VpoScheduledWindowEndAt) {
                            {{ order.VpoScheduledWindowStartAt ? (order.VpoScheduledWindowStartAt | date: 'short') : '—' }}
                            @if (order.VpoScheduledWindowEndAt) {
                              – {{ order.VpoScheduledWindowEndAt | date: 'short' }}
                            }
                          } @else {
                            —
                          }
                        </td>
                        <td [attr.data-label]="'voip.portabilityNumbers' | transloco">
                          @if (order.Numbers.length > 0) {
                            <div class="portability-numbers">
                              @for (item of order.Numbers; track item.VpiNumber) {
                                <span class="number-chip">
                                  <span>{{ item.VpiNumber }}</span>
                                  <small class="badge">
                                    @if (portabilityStatusKey(item.VpiStatus); as itemStatusKey) {
                                      {{ itemStatusKey | transloco }}
                                    } @else {
                                      {{ item.VpiStatus }}
                                    }
                                  </small>
                                </span>
                              }
                            </div>
                          } @else {
                            —
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }
        </section>
      }
    </section>
  `,
  styles: [`
    .page-header {
      flex-wrap: wrap;
      align-items: center;
    }
    .softphone-button {
      flex: none;
    }
    .accounts {
      display: grid;
      gap: 16px;
      margin-bottom: 24px;
    }
    .account {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      padding: 20px;
      cursor: pointer;
      border: 2px solid transparent;
      transition: border-color 0.2s ease;
    }
    .account.selected {
      border-color: var(--primary, #1976d2);
    }
    .account-details {
      min-width: 0;
      flex: 1 1 220px;
      overflow-wrap: anywhere;
    }
    .meta-row {
      display: flex;
      gap: 12px;
      margin-top: 4px;
    }
    .counter {
      color: var(--text-secondary, #666);
      font-weight: 500;
    }
    h2 {
      font-size: 1.1rem;
      margin: 0 0 4px;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 500;
      background: var(--surface-container, rgba(0, 0, 0, 0.05));
    }
    .badge-active {
      background: rgba(46, 125, 50, 0.15);
      color: #2e7d32;
    }
    .badge-suspended {
      background: rgba(198, 40, 40, 0.12);
      color: #c62828;
    }
    .status-badges {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .badge-dnd {
      background: rgba(198, 40, 40, 0.12);
      color: #c62828;
    }
    .badge-forward {
      background: rgba(181, 71, 8, 0.12);
      color: #b54708;
    }
    .muted {
      color: var(--text-secondary, #666);
    }
    .portability-numbers {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .number-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .details-section {
      margin-top: 24px;
    }
    .details-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 16px;
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .active-tab {
      background-color: var(--surface-container-high, rgba(0, 0, 0, 0.08));
    }
    .ext-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .cdr-recording-actions {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
    }
    .recording-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: var(--primary, #1976d2);
    }
    .cdr-filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      margin-bottom: 16px;
    }
    .cdr-presets {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .cdr-custom-dates {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 12px;
    }
    .cdr-custom-dates label {
      display: grid;
      gap: 4px;
      font-size: 0.85rem;
      color: var(--muted, #666);
    }
    .cdr-custom-dates input[type='date'] {
      padding: 6px 10px;
      border: 1px solid var(--border, #ccc);
      border-radius: 6px;
      background: var(--surface, #fff);
      color: inherit;
      font: inherit;
    }
    .filter-error {
      width: 100%;
      margin: 0;
      color: var(--danger, #b42318);
      font-size: 0.9rem;
    }
    .pagination-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 12px;
    }
    .pagination-buttons {
      display: flex;
      gap: 8px;
    }
    .table-container {
      overflow-x: auto;
      padding: 0;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    .data-table th, .data-table td {
      padding: 12px 16px;
      border-bottom: 1px solid var(--outline-variant, rgba(0, 0, 0, 0.08));
    }
    .data-table th {
      font-weight: 600;
      background: var(--surface-container-low, rgba(0, 0, 0, 0.02));
    }
    @media (max-width: 600px) {
      .softphone-button {
        width: 100%;
      }
      .details-header {
        align-items: flex-start;
      }
      .tabs, .cdr-presets, .cdr-custom-dates {
        width: 100%;
      }
      .cdr-custom-dates label, .cdr-custom-dates input[type='date'], .cdr-custom-dates button {
        width: 100%;
      }
      .table-container.card {
        background: transparent;
        border: none;
        box-shadow: none;
        overflow: visible;
      }
      .data-table thead {
        display: none;
      }
      .data-table, .data-table tbody, .data-table tr, .data-table td {
        display: block;
        width: 100%;
      }
      .data-table tr {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: var(--radius);
        box-shadow: var(--shadow);
        padding: 12px 14px;
        margin-bottom: 12px;
      }
      .data-table td {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 8px 0;
        text-align: right;
        border-bottom: 1px solid var(--outline-variant, rgba(0, 0, 0, 0.06));
      }
      .data-table td:last-child {
        border-bottom: none;
      }
      .data-table td::before {
        content: attr(data-label);
        font-weight: 600;
        color: var(--muted, #666);
        text-align: left;
        flex-shrink: 0;
      }
      .ext-actions, .cdr-recording-actions {
        justify-content: flex-end;
      }
    }
  `],
})
export class VoipPageComponent {
  private readonly api = inject(ApiService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly i18n = inject(PortalI18nService);

  readonly accounts = signal<VoipAccount[]>([]);
  readonly selectedAccount = signal<VoipAccount | null>(null);
  readonly activeTab = signal<Tab>('extensions');

  readonly extensions = signal<VoipExtension[]>([]);
  readonly hasManageableExtensions = computed(() =>
    this.extensions().some((ext) => this.canManageExtension(ext))
  );
  readonly busyExtensionUuid = signal<string | null>(null);

  readonly cdrs = signal<VoipCdr[]>([]);
  readonly hasAnyRecording = computed(() =>
    this.cdrs().some((cdr) => this.hasRecording(cdr))
  );
  readonly busyRecordingUuid = signal<string | null>(null);
  readonly cdrPeriod = signal<CdrPeriodPreset>('30d');
  readonly cdrCustomFrom = signal(formatLocalDate(addLocalDays(new Date(), -29)));
  readonly cdrCustomTo = signal(formatLocalDate(new Date()));
  readonly cdrFilterError = signal<string | null>(null);
  readonly cdrOffset = signal(0);
  readonly cdrTotal = signal<number | null>(null);
  readonly cdrLimit = CDR_PAGE_LIMIT;

  readonly numbers = signal<VoipPortalNumber[]>([]);
  readonly portabilityOrders = signal<VoipPortalPortabilityOrder[]>([]);

  readonly loading = signal(true);
  readonly loadingExtensions = signal(false);
  readonly loadingCdrs = signal(false);
  readonly loadingNumbers = signal(false);
  readonly loadingPortability = signal(false);
  readonly error = signal(false);
  readonly numbersError = signal(false);
  readonly portabilityError = signal(false);
  readonly cdrsForbidden = signal(false);
  readonly numbersForbidden = signal(false);
  readonly portabilityForbidden = signal(false);
  readonly phoneAvailable = signal(false);
  readonly openingPhone = signal(false);

  constructor() {
    void this.loadAccounts();
  }

  async loadAccounts() {
    this.loading.set(true);
    this.error.set(false);
    try {
      await Promise.all([
        this.fetchAccounts(),
        this.loadNumbers(),
        this.loadPortabilityOrders(),
        this.loadPhoneStatus(),
      ]);
      this.ensureValidActiveTab();
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  private async fetchAccounts() {
    try {
      const response = await this.api.get<ApiEnvelope<AccountsResponse>>('customer-portal/voip/accounts');
      const items = response.data?.items ?? [];
      this.accounts.set(items);
      if (items.length > 0 && !this.selectedAccount()) {
        await this.selectAccount(items[0]);
      }
    } catch (err) {
      if (isUnavailableError(err)) {
        this.accounts.set([]);
        return;
      }
      throw err;
    }
  }

  async selectAccount(account: VoipAccount) {
    this.selectedAccount.set(account);
    this.cdrsForbidden.set(false);
    this.cdrOffset.set(0);
    this.cdrTotal.set(null);
    await Promise.all([
      this.loadExtensions(account.VpaUUID),
      this.loadCdrs(account.VpaUUID, 0),
    ]);
  }

  setTab(tab: Tab) {
    this.activeTab.set(tab);
    if (tab === 'extensions' || tab === 'cdrs') {
      const acc = this.selectedAccount();
      if (acc) {
        void this.refreshAccountTab(acc.VpaUUID);
      }
    } else if (tab === 'numbers') {
      void this.loadNumbers();
    } else if (tab === 'portability') {
      void this.loadPortabilityOrders();
    }
  }

  private ensureValidActiveTab() {
    const tab = this.activeTab();
    const hasAccount = this.accounts().length > 0;
    if ((tab === 'extensions' || tab === 'cdrs') && !hasAccount) {
      if (!this.numbersForbidden()) {
        this.activeTab.set('numbers');
      } else if (!this.portabilityForbidden()) {
        this.activeTab.set('portability');
      }
      return;
    }
    if (tab === 'cdrs' && this.cdrsForbidden()) {
      this.activeTab.set('extensions');
      return;
    }
    if (tab === 'numbers' && this.numbersForbidden()) {
      this.activeTab.set(hasAccount ? 'extensions' : 'portability');
      return;
    }
    if (tab === 'portability' && this.portabilityForbidden()) {
      this.activeTab.set(hasAccount ? 'extensions' : 'numbers');
    }
  }

  private async refreshAccountTab(accountUUID: string) {
    if (this.activeTab() === 'extensions') {
      await this.loadExtensions(accountUUID);
    } else if (this.activeTab() === 'cdrs') {
      await this.loadCdrs(accountUUID, this.cdrOffset());
    }
  }

  private markUnavailable(setForbidden: (forbidden: boolean) => void) {
    setForbidden(true);
    this.ensureValidActiveTab();
  }

  async loadExtensions(accountUUID: string) {
    this.loadingExtensions.set(true);
    try {
      const response = await this.api.get<ApiEnvelope<ExtensionsResponse>>(
        `customer-portal/voip/extensions?accountUUID=${encodeURIComponent(accountUUID)}`
      );
      this.extensions.set(response.data?.items ?? []);
    } catch {
      this.extensions.set([]);
    } finally {
      this.loadingExtensions.set(false);
    }
  }

  canManageExtension(ext: VoipExtension): boolean {
    return Boolean(ext.CanManage);
  }

  hasVoicemail(ext: VoipExtension): boolean {
    return Boolean(ext.VmEnabled);
  }

  isExtensionDnd(ext: VoipExtension): boolean {
    return Boolean(ext.DndActive);
  }

  isExtensionForwardActive(ext: VoipExtension): boolean {
    return Boolean(ext.ForwardActive);
  }

  async resetSipPassword(ext: VoipExtension) {
    const confirmed = await this.openDialog<boolean>(VoipConfirmResetPasswordDialogComponent, {
      width: '420px',
      data: { extension: ext.VpeExtension, name: ext.VpeCallerIdName || ext.VpeName },
    });
    if (!confirmed) return;

    this.busyExtensionUuid.set(ext.VpeUUID);
    try {
      const response = await this.api.post<ApiEnvelope<SipPasswordResetResponse>>(
        `customer-portal/voip/extensions/${encodeURIComponent(ext.VpeUUID)}/password-reset`,
        {}
      );
      const data = response.data ?? {};
      const dialogData = {
        username: data.username ?? data.Username ?? ext.VpeExtension,
        password: data.password ?? data.Password ?? '',
      };
      this.notify('voip.actions.resetPasswordSuccess');
      await this.openDialog<void>(VoipSipPasswordDialogComponent, {
        width: '440px',
        data: dialogData,
      });
      dialogData.password = '';
    } catch (err) {
      await this.handleExtensionActionError(err, 'voip.actions.resetPasswordError');
    } finally {
      this.busyExtensionUuid.set(null);
    }
  }

  async configureCallForward(ext: VoipExtension) {
    this.busyExtensionUuid.set(ext.VpeUUID);
    let policy: CallForwardPolicy;
    try {
      const response = await this.api.get<ApiEnvelope<CallForwardApiResponse>>(
        `customer-portal/voip/extensions/${encodeURIComponent(ext.VpeUUID)}/call-forward`
      );
      policy = normalizeCallForwardPolicy(response.data);
    } catch (err) {
      await this.handleExtensionActionError(err, 'voip.actions.callForwardLoadError');
      return;
    } finally {
      this.busyExtensionUuid.set(null);
    }

    const availableExtensions = this.extensions()
      .filter((item) => item.VpeUUID !== ext.VpeUUID && item.VpeExtension !== ext.VpeExtension)
      .map((item) => ({
        number: item.VpeExtension,
        name: item.VpeCallerIdName || item.VpeName,
      }));

    const result = await this.openDialog<CallForwardDialogResult>(VoipCallForwardDialogComponent, {
      width: '560px',
      data: {
        extension: ext.VpeExtension,
        name: ext.VpeCallerIdName || ext.VpeName,
        policy,
        availableExtensions,
        onSave: async (payload: CallForwardSavePayload) => {
          await this.api.put<ApiEnvelope<CallForwardApiResponse>>(
            `customer-portal/voip/extensions/${encodeURIComponent(ext.VpeUUID)}/call-forward`,
            payload
          );
          const active = isCallForwardPolicyActive(payload);
          this.extensions.update((items) =>
            items.map((item) =>
              item.VpeUUID === ext.VpeUUID
                ? { ...item, ForwardActive: active ? 1 : 0, DndActive: payload.dnd ? 1 : 0 }
                : item
            )
          );
        },
      },
    });

    if (result === true) {
      this.notify('voip.actions.callForwardSuccess');
    } else if (result === 'unavailable') {
      await this.handleExtensionActionError(new ApiError('Unavailable', 404), 'voip.actions.callForwardSaveError');
    }
  }

  async setVoicemailPin(ext: VoipExtension) {
    const pin = await this.openDialog<string | null>(VoipVoicemailPinDialogComponent, {
      width: '420px',
      data: { extension: ext.VpeExtension },
    });
    if (!pin) return;

    this.busyExtensionUuid.set(ext.VpeUUID);
    try {
      await this.api.put<ApiEnvelope<VoipExtension>>(
        `customer-portal/voip/extensions/${encodeURIComponent(ext.VpeUUID)}/voicemail-pin`,
        { pin }
      );
      this.notify('voip.actions.voicemailPinSuccess');
    } catch (err) {
      await this.handleExtensionActionError(err, 'voip.actions.voicemailPinError');
    } finally {
      this.busyExtensionUuid.set(null);
    }
  }

  async setDisplayName(ext: VoipExtension) {
    const displayName = await this.openDialog<string | null>(VoipDisplayNameDialogComponent, {
      width: '420px',
      data: {
        extension: ext.VpeExtension,
        currentName: ext.VpeCallerIdName ?? ext.VpeName ?? '',
      },
    });
    if (!displayName) return;

    this.busyExtensionUuid.set(ext.VpeUUID);
    try {
      const response = await this.api.put<ApiEnvelope<VoipExtension>>(
        `customer-portal/voip/extensions/${encodeURIComponent(ext.VpeUUID)}/display-name`,
        { displayName }
      );
      const updated = response.data;
      this.extensions.update((items) =>
        items.map((item) =>
          item.VpeUUID === ext.VpeUUID
            ? { ...item, ...(updated ?? {}), VpeCallerIdName: updated?.VpeCallerIdName ?? displayName }
            : item
        )
      );
      this.notify('voip.actions.displayNameSuccess');
    } catch (err) {
      await this.handleExtensionActionError(err, 'voip.actions.displayNameError');
    } finally {
      this.busyExtensionUuid.set(null);
    }
  }

  private async handleExtensionActionError(err: unknown, fallbackKey: string) {
    if (isUnavailableError(err)) {
      this.notify('voip.actions.unavailable');
      const acc = this.selectedAccount();
      if (acc) {
        await this.loadExtensions(acc.VpaUUID);
      }
      return;
    }
    this.notify(fallbackKey);
  }

  private openDialog<R>(component: Parameters<MatDialog['open']>[0], config: { width: string; data: unknown }): Promise<R | undefined> {
    return new Promise((resolve) => {
      const ref = this.dialog.open(component, {
        ...config,
        maxWidth: '95vw',
      });
      ref.afterClosed().subscribe((result) => resolve(result as R | undefined));
    });
  }

  private notify(key: string) {
    this.snackBar.open(this.i18n.t(key), this.i18n.t('common.ok'), { duration: 6000 });
  }

  setCdrPeriod(preset: CdrPeriodPreset) {
    this.cdrPeriod.set(preset);
    this.cdrFilterError.set(null);
    this.cdrOffset.set(0);
    if (preset !== 'custom') {
      const acc = this.selectedAccount();
      if (acc) {
        void this.loadCdrs(acc.VpaUUID, 0);
      }
    }
  }

  onCustomDateInput(field: 'from' | 'to', event: Event) {
    const value = (event.target as HTMLInputElement).value;
    if (field === 'from') {
      this.cdrCustomFrom.set(value);
    } else {
      this.cdrCustomTo.set(value);
    }
    this.cdrFilterError.set(null);
  }

  applyCustomCdrPeriod() {
    const range = this.resolveCdrRange();
    if (!range) return;
    this.cdrOffset.set(0);
    const acc = this.selectedAccount();
    if (acc) {
      void this.loadCdrs(acc.VpaUUID, 0);
    }
  }

  pageCdrs(direction: -1 | 1) {
    const acc = this.selectedAccount();
    if (!acc) return;
    const nextOffset = Math.max(0, this.cdrOffset() + direction * this.cdrLimit);
    void this.loadCdrs(acc.VpaUUID, nextOffset);
  }

  hasNextCdrs(): boolean {
    const total = this.cdrTotal();
    if (total !== null) {
      return this.cdrOffset() + this.cdrs().length < total;
    }
    return this.cdrs().length >= this.cdrLimit;
  }

  private resolveCdrRange(): { from: string; to: string } | null {
    const preset = this.cdrPeriod();
    const today = new Date();
    if (preset === 'today') {
      return localCdrRange(today, today);
    }
    if (preset === '7d') {
      return localCdrRange(addLocalDays(today, -6), today);
    }
    if (preset === '30d') {
      return localCdrRange(addLocalDays(today, -29), today);
    }
    const fromDate = parseIsoDateOnly(this.cdrCustomFrom());
    const toDate = parseIsoDateOnly(this.cdrCustomTo());
    if (!fromDate || !toDate || fromDate.getTime() > toDate.getTime()) {
      this.cdrFilterError.set('voip.cdrFilterInvalidRange');
      return null;
    }
    const diffDays = Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000);
    if (diffDays > MAX_CDR_RANGE_DAYS) {
      this.cdrFilterError.set('voip.cdrFilterMaxRange');
      return null;
    }
    this.cdrFilterError.set(null);
    return localCdrRange(fromDate, toDate);
  }

  hasRecording(cdr: VoipCdr): boolean {
    return cdr.HasRecording === 1 || cdr.HasRecording === true;
  }

  cdrSource(cdr: VoipCdr): string {
    return cdr.CallerName ? `${cdr.CallerNumber} (${cdr.CallerName})` : cdr.CallerNumber;
  }

  async listenRecording(cdr: VoipCdr) {
    const blob = await this.fetchRecording(cdr, 'play');
    if (!blob) return;
    const dialogData: CdrRecordingDialogData = {
      url: URL.createObjectURL(blob),
      source: this.cdrSource(cdr),
      destination: cdr.DestinationNumber,
      startedAt: cdr.StartedAt,
    };
    await this.openDialog<void>(VoipCdrRecordingDialogComponent, {
      width: '420px',
      data: dialogData,
    });
  }

  async downloadRecording(cdr: VoipCdr) {
    const blob = await this.fetchRecording(cdr, 'download');
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gravacao-${cdr.CdrUUID}.${recordingExtension(blob.type)}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  private async fetchRecording(cdr: VoipCdr, action: 'play' | 'download'): Promise<Blob | null> {
    this.busyRecordingUuid.set(cdr.CdrUUID);
    try {
      return await this.api.getBlob(
        `customer-portal/voip/cdrs/${encodeURIComponent(cdr.CdrUUID)}/recording?action=${action}`
      );
    } catch (err) {
      this.notify(isUnavailableError(err) ? 'voip.recording.unavailable' : 'voip.recording.error');
      return null;
    } finally {
      this.busyRecordingUuid.set(null);
    }
  }

  async loadCdrs(accountUUID: string, offset = this.cdrOffset()) {
    const range = this.resolveCdrRange();
    if (!range) return;

    this.loadingCdrs.set(true);
    try {
      const params = new URLSearchParams({
        accountUUID,
        limit: String(this.cdrLimit),
        offset: String(offset),
        from: range.from,
        to: range.to,
      });
      const response = await this.api.get<ApiEnvelope<CdrsResponse>>(
        `customer-portal/voip/cdrs?${params.toString()}`
      );
      this.cdrsForbidden.set(false);
      this.cdrOffset.set(offset);
      this.cdrTotal.set(typeof response.data?.total === 'number' ? response.data.total : null);
      this.cdrs.set(response.data?.items ?? []);
    } catch (err) {
      this.cdrs.set([]);
      if (isUnavailableError(err)) {
        this.markUnavailable((forbidden) => this.cdrsForbidden.set(forbidden));
      }
    } finally {
      this.loadingCdrs.set(false);
    }
  }

  async loadNumbers() {
    this.loadingNumbers.set(true);
    this.numbersError.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<NumbersResponse>>('customer-portal/voip/numbers');
      this.numbersForbidden.set(false);
      this.numbers.set(response.data?.items ?? []);
    } catch (err) {
      this.numbers.set([]);
      if (isUnavailableError(err)) {
        this.markUnavailable((forbidden) => this.numbersForbidden.set(forbidden));
      } else {
        this.numbersError.set(true);
      }
    } finally {
      this.loadingNumbers.set(false);
    }
  }

  async loadPhoneStatus() {
    try {
      const response = await this.api.get<ApiEnvelope<PhoneStatusResponse>>('customer-portal/voip/phone');
      this.phoneAvailable.set(Boolean(response.data?.available));
    } catch {
      this.phoneAvailable.set(false);
    }
  }

  async openSoftphone() {
    if (this.openingPhone()) return;
    this.openingPhone.set(true);
    const win = window.open('', '_blank');
    try {
      const response = await this.api.post<ApiEnvelope<PhoneHandoffResponse>>(
        'customer-portal/voip/phone/handoffs',
        {}
      );
      const code = response.data?.code?.trim();
      const path = response.data?.path?.trim() || '/phoneweb/';
      if (!code) {
        win?.close();
        this.notify('voip.phone.error');
        return;
      }
      const targetUrl = new URL(`${path}#handoff=${encodeURIComponent(code)}`, window.location.origin).href;
      if (win) {
        win.opener = null;
        win.location.href = targetUrl;
      } else {
        this.api.navigateTo(targetUrl);
      }
    } catch (err) {
      win?.close();
      this.notify(isUnavailableError(err) ? 'voip.phone.unavailable' : 'voip.phone.error');
    } finally {
      this.openingPhone.set(false);
    }
  }

  async loadPortabilityOrders() {
    this.loadingPortability.set(true);
    this.portabilityError.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<PortabilityOrdersResponse>>(
        'customer-portal/voip/portability-orders'
      );
      this.portabilityForbidden.set(false);
      this.portabilityOrders.set(response.data?.items ?? []);
    } catch (err) {
      this.portabilityOrders.set([]);
      if (isUnavailableError(err)) {
        this.markUnavailable((forbidden) => this.portabilityForbidden.set(forbidden));
      } else {
        this.portabilityError.set(true);
      }
    } finally {
      this.loadingPortability.set(false);
    }
  }

  hasDestination(num: VoipPortalNumber): boolean {
    return Boolean(num.AccountName || num.RouteType || num.RouteTargetName);
  }

  routeTypeKey(routeType: string | null): string | null {
    if (!routeType) return null;
    const normalized = routeType.trim().toLowerCase();
    return ROUTE_TYPE_KEYS.has(normalized) ? `voip.routeType.${normalized}` : null;
  }

  portabilityDirectionKey(direction: string): string | null {
    const normalized = direction.trim().toLowerCase();
    if (normalized === 'in' || normalized === 'inbound' || normalized === 'port_in') {
      return 'voip.portabilityDirectionIn';
    }
    if (normalized === 'out' || normalized === 'outbound' || normalized === 'port_out') {
      return 'voip.portabilityDirectionOut';
    }
    return null;
  }

  portabilityStatusKey(status: string): string | null {
    const normalized = status.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return PORTABILITY_STATUS_KEYS.has(normalized) ? `voip.portabilityStatusMap.${normalized}` : null;
  }

  isPortabilityCompleted(status: string): boolean {
    const normalized = status.trim().toLowerCase();
    return normalized === 'completed';
  }
}

function recordingExtension(mime: string): string {
  return ({
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
  } as Record<string, string>)[mime.toLowerCase()] ?? 'bin';
}
