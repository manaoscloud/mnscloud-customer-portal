import type { ComponentType } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { AuthService } from '../../core/auth/auth.service';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import {
  type CustomerPortalIspActiveSuspension,
  type CustomerPortalIspCancelResult,
  type CustomerPortalIspChangePlanResult,
  type CustomerPortalIspCreateRequestResult,
  type CustomerPortalIspDiagnose,
  type CustomerPortalIspInvoice,
  type CustomerPortalIspInvoicePage,
  type CustomerPortalIspNotice,
  type CustomerPortalIspPlan,
  type CustomerPortalIspSpeedTestResult,
  type CustomerPortalIspSubscription,
  type CustomerPortalIspSubscriptionDetail,
  type CustomerPortalIspSubscriptionRequest,
  type CustomerPortalIspSubscriptionStatus,
  type CustomerPortalIspSuspensionResult,
  type CustomerPortalIspTrustUnlockResult,
  type CustomerPortalIspUsage,
  type CustomerPortalIspUsageGranularity,
  type CustomerPortalIspWorkOrder,
  MAX_SUSPEND_START_AHEAD_DAYS,
  SPEED_TEST_DOWNLOAD_BYTES,
  SPEED_TEST_PHASE_TIMEOUT_MS,
  SPEED_TEST_PING_COUNT,
  SPEED_TEST_UPLOAD_BYTES,
  type SpeedTestPhase,
  SpeedTestTimeoutError,
  addLocalDays,
  buildSpeedTestUploadBlob,
  buildSuspensionRequestBody,
  calculateMbps,
  calculatePingMetrics,
  canManageSubscriptionRequests,
  canRequestSuspension,
  equipmentStateKey,
  formatLocalDateInput,
  formatRequestedSummary,
  formatSpeedMbps,
  formatSpeedTestBytes,
  formatSpeedTestDuration,
  invoiceStatusKey,
  isSuspensionStartDateValid,
  mapIspPortalErrorKey,
  mapSpeedTestErrorKey,
  normalizeNotice,
  normalizeSubscriptionStatus,
  normalizeSuspensionResult,
  noticeKindKey,
  parsePortalDate,
  requestKindKey,
  requestStatusKey,
  speedComparisonPercent,
  speedLabel,
  suspensionStateKey,
  trafficLabel,
  workOrderKindKey,
  workOrderStatusKey,
} from './internet.model';
import { InternetService } from './internet.service';
import {
  AddressChangeRequestDialogComponent,
  ContactUpdateRequestDialogComponent,
  type SubscriptionRequestDialogData,
} from './subscription-request-dialogs.component';
import { UsageChartComponent } from './usage-chart.component';
import { IspSignupWizardComponent } from './isp-signup-wizard.component';
import { HelpLinkComponent } from '../help/help-link.component';
import {
  SupportTicketDialogComponent,
  type SupportTicketDialogData,
} from '../support/support-ticket-dialog.component';
import type { SupportTicketDetail } from '../support/support.model';

type SubscriptionInvoicesState = {
  open: boolean;
  loaded: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  items: CustomerPortalIspInvoice[];
  total: number;
};

type SubscriptionUsageState = {
  open: boolean;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  granularity: CustomerPortalIspUsageGranularity;
  selectedMonth: string;
  availableMonths: string[];
  data: CustomerPortalIspUsage | null;
};

type SubscriptionSpeedTestState = {
  phase: SpeedTestPhase;
  progressPercent: number;
  running: boolean;
  errorKey: string | null;
  lastResult: CustomerPortalIspSpeedTestResult | null;
  historyLoading: boolean;
  historyError: boolean;
  history: CustomerPortalIspSpeedTestResult[];
  planDownloadKbps: number | null;
  planUploadKbps: number | null;
};

type DiagnoseMetaLine = {
  key: string;
  params: Record<string, string | number>;
};

type DiagnoseOutcomeView = {
  titleKey: string;
  descriptionKey: string | null;
  descriptionParams?: Record<string, string | number>;
  metaLines: DiagnoseMetaLine[];
  suspensionPeriod: { startsAt: string | null; endsAt: string | null } | null;
  outageBox: { subject: string | null; message: string | null } | null;
  showTips: boolean;
};

@Component({
  selector: 'mcp-internet-page',
  imports: [
    RouterLink,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    UsageChartComponent,
    IspSignupWizardComponent,
    HelpLinkComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'internet.title' | transloco }}</h1>
          <p>{{ 'internet.description' | transloco }}</p>
        </div>
        <div class="header-actions" style="display: flex; gap: 8px; flex-wrap: wrap;">
          @if (canManageRequests() && !signupOpen()) {
            <button
              matButton="filled"
              type="button"
              data-testid="open-signup-wizard-btn"
              (click)="signupOpen.set(true)"
            >
              <mat-icon>add</mat-icon>
              {{ 'internet.signup.cta' | transloco }}
            </button>
          }
          <button matButton="outlined" type="button" (click)="load()" [disabled]="loading()">
            <mat-icon>refresh</mat-icon>
            {{ 'internet.refresh' | transloco }}
          </button>
        </div>
      </header>

      @if (signupOpen()) {
        <mcp-isp-signup-wizard
          mode="portal"
          (completed)="onSignupCompleted()"
          (cancelled)="signupOpen.set(false)"
        />
      }

      @if (unlockSuccess()) {
        <p class="card success-banner" role="status">
          <mat-icon>check_circle</mat-icon>
          {{ 'internet.trustUnlockSuccess' | transloco }}
        </p>
      }

      @if (changePlanSuccess()) {
        <p class="card success-banner" role="status">
          <mat-icon>check_circle</mat-icon>
          {{ changePlanSuccess() }}
        </p>
      }

      @if (cancelResult()) {
        <div class="card success-banner" role="status">
          <mat-icon>check_circle</mat-icon>
          <div>
            <strong
              >{{ 'internet.cancelProtocol' | transloco }} {{ cancelResult()?.protocol }}</strong
            >
            <p style="margin: 4px 0 0 0;">{{ 'internet.cancelRemovalNotice' | transloco }}</p>
          </div>
        </div>
      }

      @if (suspensionResult(); as susp) {
        <div class="card success-banner" role="status">
          <mat-icon>check_circle</mat-icon>
          <div>
            <strong>{{ 'internet.suspendSuccessTitle' | transloco }}</strong>
            @if (susp.protocol) {
              <p class="banner-detail">
                {{ 'internet.suspendProtocol' | transloco }}
                <code class="protocol-code">{{ susp.protocol }}</code>
              </p>
            }
          </div>
        </div>
      }

      @if (endSuspensionSuccess()) {
        <p class="card success-banner" role="status">
          <mat-icon>check_circle</mat-icon>
          {{ 'internet.endSuspensionSuccess' | transloco }}
        </p>
      }

      @if (requestResult(); as reqRes) {
        <div class="card success-banner" role="status" data-testid="request-success-banner">
          <mat-icon>check_circle</mat-icon>
          <div>
            <strong>{{ 'internet.requests.createdTitle' | transloco }}</strong>
            @if (reqRes.protocolCode) {
              <p class="banner-detail">
                {{ 'internet.requests.protocolLabel' | transloco }}:
                <code class="protocol-code">{{ reqRes.protocolCode }}</code>
              </p>
            }
          </div>
        </div>
      }

      @if (actionErrorKey() && !suspendSub() && !endSuspensionTarget()) {
        <p class="card notice" role="alert">{{ actionErrorKey()! | transloco }}</p>
      }

      @if (error()) {
        <p class="card notice" role="alert">{{ 'internet.error' | transloco }}</p>
      } @else if (loading() && subscriptions().length === 0) {
        <p role="status">{{ 'internet.loading' | transloco }}</p>
      } @else if (subscriptions().length === 0 && !signupOpen()) {
        <div class="card empty-state">
          <mat-icon>wifi_off</mat-icon>
          <p>{{ 'internet.empty' | transloco }}</p>
          @if (canManageRequests()) {
            <button
              matButton="filled"
              type="button"
              data-testid="empty-signup-wizard-btn"
              (click)="signupOpen.set(true)"
            >
              <mat-icon>add</mat-icon>
              {{ 'internet.signup.cta' | transloco }}
            </button>
          }
        </div>
      }

      <div class="subscriptions">
        @for (sub of subscriptions(); track sub.subscriptionUUID) {
          <article class="card subscription-card">
            <div class="head">
              <span class="icon-badge">
                <mat-icon>{{ sub.technology === 'FTTH' ? 'router' : 'wifi' }}</mat-icon>
              </span>
              <div class="name">
                <h2>{{ sub.planName }}</h2>
                <small>
                  #{{ sub.subscriptionID }} · {{ speed(sub.downloadKbps) }} /
                  {{ speed(sub.uploadKbps) }}
                  @if (sub.technology) {
                    · {{ sub.technology }}
                  }
                </small>
              </div>

              <div class="badges">
                @if (sub.dunningBlocked === 1) {
                  <span class="badge danger">{{ 'internet.dunningBlocked' | transloco }}</span>
                }
                @if (sub.trustUnlockActive === 1) {
                  <span class="badge warning">{{ 'internet.trustUnlockActive' | transloco }}</span>
                }
                @if (sub.pendingPlanName) {
                  <span class="badge info">{{ sub.pendingPlanName }}</span>
                }
                <span class="badge" [attr.data-state]="sub.effectiveState">
                  {{ sub.effectiveState }}
                </span>
              </div>
            </div>

            @if (sub.pendingPlanName) {
              <div class="pending-plan-banner">
                <mat-icon>schedule</mat-icon>
                <span>
                  {{ 'internet.pendingPlanChange' | transloco }}:
                  <strong>{{ sub.pendingPlanName }}</strong>
                  @if (sub.pendingPlanDate) {
                    · {{ formatDate(sub.pendingPlanDate) }}
                  }
                </span>
              </div>
            }

            <div class="details-grid">
              <div class="detail-item">
                <span class="label">{{ 'internet.address' | transloco }}</span>
                <span class="value">
                  {{ sub.addressStreet }}, {{ sub.addressNumber }}
                  @if (sub.addressDistrict) {
                    - {{ sub.addressDistrict }}
                  }
                  @if (sub.addressCity) {
                    , {{ sub.addressCity }} - {{ sub.addressState }}
                  }
                </span>
              </div>

              <div class="detail-item">
                <span class="label">{{ 'internet.ipAddress' | transloco }}</span>
                <span class="value">{{ sub.framedIp ?? ('internet.dynamicIp' | transloco) }}</span>
              </div>

              @if (sub.accessUsername) {
                <div class="detail-item">
                  <span class="label">{{ 'internet.username' | transloco }}</span>
                  <span class="value">{{ sub.accessUsername }}</span>
                </div>
              }
            </div>

            @if (sub.equipments && sub.equipments.length > 0) {
              <div class="comodato-panel">
                <mat-icon>devices</mat-icon>
                <div class="comodato-info">
                  <strong>{{ 'internet.equipmentComodato' | transloco }}:</strong>
                  <ul class="comodato-list">
                    @for (eq of sub.equipments; track eq.serialNumber) {
                      <li class="comodato-item">
                        @if (eq.productName) {
                          <strong class="comodato-product">{{ eq.productName }}</strong>
                        }
                        <span>{{ 'internet.equipmentSerial' | transloco }}: {{ eq.serialNumber }}</span>
                        @if (eq.macAddress) {
                          <span>{{ 'internet.equipmentMac' | transloco }}: {{ eq.macAddress }}</span>
                        }
                        @if (eq.gponSn) {
                          <span>{{ 'internet.equipmentGponSn' | transloco }}: {{ eq.gponSn }}</span>
                        }
                        <span class="badge">{{ equipmentState(eq.state) | transloco }}</span>
                      </li>
                    }
                  </ul>
                </div>
              </div>
            }

            <!-- Connection Status Panel -->
            @if (statuses()[sub.subscriptionUUID]; as st) {
              @if (st.billingBlockFrom) {
                <div class="billing-block-banner" role="alert">
                  <mat-icon>warning</mat-icon>
                  <span>
                    {{
                      'internet.billingBlockBanner'
                        | transloco: { date: formatDate(st.billingBlockFrom) }
                    }}
                  </span>
                </div>
              }

              <div class="status-panel">
                @if (st.metricsAvailable === 1) {
                  <div class="status-indicator" [class.online]="st.isOnline === 1">
                    <span class="dot"></span>
                    <strong>
                      {{ (st.isOnline === 1 ? 'internet.online' : 'internet.offline') | transloco }}
                    </strong>
                  </div>
                  <div class="status-metrics">
                    @if (st.isOnline === 1 && st.sessionStartedAt) {
                      <span>
                        {{
                          'internet.connectedSince'
                            | transloco: { date: formatDate(st.sessionStartedAt) }
                        }}
                      </span>
                    }
                    <span>
                      {{ 'internet.trafficMonth' | transloco }}: ↓
                      {{ traffic(st.monthlyDownloadBytes) }} · ↑
                      {{ traffic(st.monthlyUploadBytes) }}
                    </span>
                  </div>
                } @else {
                  <div class="status-indicator">
                    <span class="dot"></span>
                    <strong>{{ 'internet.statusNotMeasured' | transloco }}</strong>
                  </div>
                  <div class="status-metrics">
                    <span>{{ 'internet.metricsNotMeasured' | transloco }}</span>
                  </div>
                }
              </div>

              @if (st.activeSuspension; as activeSusp) {
                <div class="suspension-card">
                  <div class="suspension-card-head">
                    <div class="suspension-card-title">
                      <mat-icon>pause_circle</mat-icon>
                      <strong>{{ 'internet.activeSuspensionTitle' | transloco }}</strong>
                      <span class="badge warning">{{
                        suspensionState(activeSusp.state) | transloco
                      }}</span>
                    </div>
                    <button
                      matButton="outlined"
                      type="button"
                      (click)="openEndSuspension(sub, activeSusp)"
                      [disabled]="endingSuspension()"
                    >
                      <mat-icon>play_circle</mat-icon>
                      {{ 'internet.endSuspensionAction' | transloco }}
                    </button>
                  </div>
                  <div class="suspension-meta">
                    @if (activeSusp.protocol) {
                      <span>
                        <span class="meta-label">{{ 'internet.suspendProtocol' | transloco }}</span>
                        <code class="protocol-code">{{ activeSusp.protocol }}</code>
                      </span>
                    }
                    @if (activeSusp.startsAt || activeSusp.endsAt) {
                      <span>
                        <span class="meta-label"
                          >{{ 'internet.suspensionPeriod' | transloco }}:</span
                        >
                        {{ formatDate(activeSusp.startsAt) }} – {{ formatDate(activeSusp.endsAt) }}
                      </span>
                    }
                  </div>
                </div>
              }
            }

            <div class="actions">
              <mcp-help-link
                slug="internet-status"
                topicKey="internet.helpTopic.internetStatus"
              />
            </div>

            <div class="actions">
              <button
                matButton="filled"
                color="primary"
                type="button"
                data-testid="no-internet-btn"
                (click)="openDiagnose(sub)"
              >
                <mat-icon>troubleshoot</mat-icon>
                {{ 'internet.noInternetAction' | transloco }}
              </button>

              @if (sub.dunningBlocked === 1 && sub.trustUnlockActive !== 1) {
                <button
                  matButton="filled"
                  color="warn"
                  type="button"
                  (click)="unlock(sub)"
                  [disabled]="unlocking() === sub.subscriptionUUID"
                >
                  <mat-icon>lock_open</mat-icon>
                  {{ 'internet.trustUnlockAction' | transloco }}
                </button>
              }

              @if (sub.dunningBlocked === 1 || (sub.overdueInvoices ?? 0) > 0) {
                <div class="overdue-warning" role="status">
                  <mat-icon>warning</mat-icon>
                  <span>
                    {{
                      'internet.overdueInvoicesWarning'
                        | transloco: { count: sub.overdueInvoices ?? 0 }
                    }}
                  </span>
                  <button
                    matButton="outlined"
                    type="button"
                    (click)="openInvoicesSection(sub.subscriptionUUID)"
                  >
                    <mat-icon>receipt_long</mat-icon>
                    {{ 'internet.openInvoicesAction' | transloco }}
                  </button>
                </div>
              }

              @if (canSuspend(statuses()[sub.subscriptionUUID])) {
                <button matButton="outlined" type="button" (click)="openSuspend(sub)">
                  <mat-icon>pause_circle</mat-icon>
                  {{ 'internet.suspendAction' | transloco }}
                </button>
              }

              @if (sub.effectiveState === 'active' || sub.status === 'active') {
                <button matButton="outlined" type="button" (click)="openChangePlan(sub)">
                  <mat-icon>upgrade</mat-icon>
                  {{ 'internet.changePlanAction' | transloco }}
                </button>

                <button matButton="outlined" color="warn" type="button" (click)="openCancel(sub)">
                  <mat-icon>cancel</mat-icon>
                  {{ 'internet.cancelSubscriptionAction' | transloco }}
                </button>
              }

              <button matButton="outlined" type="button" (click)="openDetails(sub)">
                <mat-icon>info</mat-icon>
                {{ 'internet.detailsAction' | transloco }}
              </button>

              <a matButton="outlined" routerLink="/financial">
                <mat-icon>receipt_long</mat-icon>
                {{ 'internet.financialLink' | transloco }}
              </a>

              <a matButton="outlined" routerLink="/teste">
                <mat-icon>speed</mat-icon>
                {{ 'internet.connectionTestLink' | transloco }}
              </a>

              <a matButton="outlined" routerLink="/support">
                <mat-icon>support_agent</mat-icon>
                {{ 'internet.supportLink' | transloco }}
              </a>

              <a
                matButton="outlined"
                routerLink="/support"
                [queryParams]="{ new: '1', subscription: sub.subscriptionUUID }"
              >
                <mat-icon>confirmation_number</mat-icon>
                {{ 'internet.openTicketAction' | transloco }}
              </a>

              <a
                matButton="outlined"
                routerLink="/assistant"
                [queryParams]="{ context: 'isp', subscription: sub.subscriptionUUID }"
                data-testid="talk-to-assistant-btn"
              >
                <mat-icon>smart_toy</mat-icon>
                {{ 'internet.talkToAssistantAction' | transloco }}
              </a>
            </div>

            <div class="actions" data-testid="contextual-help-bar">
              <mcp-help-link
                slug="trust-unlock"
                topicKey="internet.helpTopic.trustUnlock"
              />
              <mcp-help-link
                slug="temporary-suspension"
                topicKey="internet.helpTopic.temporarySuspension"
              />
              <mcp-help-link
                slug="cancel-subscription"
                topicKey="internet.helpTopic.cancelSubscription"
              />
              <mcp-help-link
                slug="open-support-ticket"
                topicKey="internet.helpTopic.openSupportTicket"
              />
            </div>

            @if (getSpeedTestState(sub.subscriptionUUID); as stState) {
              <section
                class="speed-test-card"
                [attr.data-speed-test-for]="sub.subscriptionUUID"
              >
                <div class="speed-test-header">
                  <div class="speed-test-title-group">
                    <h3 class="notices-heading">
                      <mat-icon>speed</mat-icon>
                      {{ 'internet.speedTest.title' | transloco }}
                    </h3>
                    <span class="speed-test-plan-badge" data-testid="speed-test-plan-speeds">
                      {{ 'internet.speedTest.contractedPlan' | transloco }}:
                      {{ speed(stState.planDownloadKbps ?? sub.downloadKbps) }} /
                      {{ speed(stState.planUploadKbps ?? sub.uploadKbps) }}
                    </span>
                  </div>

                  @if (canManageRequests()) {
                    <div class="speed-test-actions">
                      @if (stState.running) {
                        <button
                          matButton="outlined"
                          type="button"
                          data-testid="speed-test-cancel-btn"
                          (click)="cancelSpeedTest(sub.subscriptionUUID)"
                        >
                          <mat-icon>close</mat-icon>
                          {{ 'internet.speedTest.cancel' | transloco }}
                        </button>
                      } @else {
                        <button
                          matButton="filled"
                          type="button"
                          data-testid="speed-test-start-btn"
                          (click)="startSpeedTest(sub)"
                        >
                          <mat-icon>play_arrow</mat-icon>
                          {{ 'internet.speedTest.start' | transloco }}
                        </button>
                      }
                    </div>
                  }
                </div>

                @if (stState.running) {
                  <div class="speed-test-progress" role="status" data-testid="speed-test-progress">
                    <div class="speed-test-progress-label">
                      <span>{{ speedTestPhaseKey(stState.phase) | transloco }}</span>
                      <span>{{ stState.progressPercent }}%</span>
                    </div>
                    <div class="speed-test-progress-track">
                      <div
                        class="speed-test-progress-fill"
                        [style.width.%]="stState.progressPercent"
                      ></div>
                    </div>
                  </div>
                }

                @if (stState.phase === 'cancelled') {
                  <p class="notices-empty" role="status" data-testid="speed-test-cancelled">
                    {{ 'internet.speedTest.cancelled' | transloco }}
                  </p>
                }

                @if (stState.errorKey) {
                  <p class="notices-error" role="alert" data-testid="speed-test-error">
                    {{ stState.errorKey | transloco }}
                  </p>
                }

                @if (stState.lastResult; as res) {
                  <div class="speed-test-result" data-testid="speed-test-latest-result">
                    <div class="speed-test-metric">
                      <span class="label">{{ 'internet.speedTest.latency' | transloco }}</span>
                      <strong>{{ res.latencyMs.toFixed(1) }} ms</strong>
                    </div>
                    <div class="speed-test-metric">
                      <span class="label">{{ 'internet.speedTest.jitter' | transloco }}</span>
                      <strong>{{ res.jitterMs.toFixed(1) }} ms</strong>
                    </div>
                    <div class="speed-test-metric">
                      <span class="label">{{ 'internet.speedTest.download' | transloco }}</span>
                      <strong>{{ formatMbps(res.downloadMbps) }}</strong>
                      @if (
                        speedPercent(
                          res.downloadMbps,
                          res.planDownloadKbps ?? stState.planDownloadKbps ?? sub.downloadKbps
                        );
                        as dlPct
                      ) {
                        <small class="speed-test-comparison">
                          {{
                            'internet.speedTest.ofContracted'
                              | transloco: { percent: dlPct }
                          }}
                        </small>
                      }
                    </div>
                    <div class="speed-test-metric">
                      <span class="label">{{ 'internet.speedTest.upload' | transloco }}</span>
                      <strong>{{ formatMbps(res.uploadMbps) }}</strong>
                      @if (
                        speedPercent(
                          res.uploadMbps,
                          res.planUploadKbps ?? stState.planUploadKbps ?? sub.uploadKbps
                        );
                        as ulPct
                      ) {
                        <small class="speed-test-comparison">
                          {{
                            'internet.speedTest.ofContracted'
                              | transloco: { percent: ulPct }
                          }}
                        </small>
                      }
                    </div>
                    <div class="speed-test-metric">
                      <span class="label">{{ 'internet.speedTest.bytes' | transloco }}</span>
                      <strong>
                        ↓ {{ formatTestBytes(res.downloadBytes) }} · ↑
                        {{ formatTestBytes(res.uploadBytes) }}
                      </strong>
                    </div>
                    <div class="speed-test-metric">
                      <span class="label">{{ 'internet.speedTest.duration' | transloco }}</span>
                      <strong>{{ formatTestDuration(res.durationMs) }}</strong>
                    </div>
                  </div>
                }

                <div class="speed-test-history">
                  <h4 class="work-orders-heading">
                    <mat-icon>history</mat-icon>
                    {{ 'internet.speedTest.historyTitle' | transloco }}
                  </h4>
                  @if (stState.historyLoading) {
                    <p class="notices-empty" role="status">
                      {{ 'internet.speedTest.historyLoading' | transloco }}
                    </p>
                  } @else if (stState.historyError) {
                    <p class="notices-error" role="alert" data-testid="speed-test-history-error">
                      {{ 'internet.speedTest.historyError' | transloco }}
                    </p>
                  } @else if (stState.history.length === 0) {
                    <p class="notices-empty" data-testid="speed-test-history-empty">
                      {{ 'internet.speedTest.historyEmpty' | transloco }}
                    </p>
                  } @else {
                    <ul class="speed-test-history-list" data-testid="speed-test-history-list">
                      @for (item of stState.history; track item.speedTestUUID) {
                        <li class="speed-test-history-row">
                          <span class="speed-test-history-date">
                            {{ formatDate(item.dateCreated) }}
                          </span>
                          <span>
                            {{ 'internet.speedTest.latencyShort' | transloco }}:
                            <strong>{{ item.latencyMs.toFixed(1) }} ms</strong>
                            ({{ 'internet.speedTest.jitterShort' | transloco }}:
                            {{ item.jitterMs.toFixed(1) }} ms)
                          </span>
                          <span>
                            ↓ <strong>{{ formatMbps(item.downloadMbps) }}</strong> · ↑
                            <strong>{{ formatMbps(item.uploadMbps) }}</strong>
                          </span>
                          <span class="speed-test-history-meta">
                            {{ formatTestDuration(item.durationMs) }} ·
                            {{
                              speed(item.planDownloadKbps ?? stState.planDownloadKbps ?? sub.downloadKbps)
                            }}
                            /
                            {{
                              speed(item.planUploadKbps ?? stState.planUploadKbps ?? sub.uploadKbps)
                            }}
                          </span>
                        </li>
                      }
                    </ul>
                  }
                </div>
              </section>
            }

            <section class="usage-section" [attr.data-usage-for]="sub.subscriptionUUID">
              <button
                type="button"
                class="usage-toggle"
                data-testid="usage-toggle"
                (click)="toggleUsage(sub.subscriptionUUID)"
                [attr.aria-expanded]="getUsageState(sub.subscriptionUUID).open"
              >
                <span class="invoices-toggle-title">
                  <mat-icon>bar_chart</mat-icon>
                  <span>{{ 'internet.usage.title' | transloco }}</span>
                </span>
                <mat-icon>
                  {{ getUsageState(sub.subscriptionUUID).open ? 'expand_less' : 'expand_more' }}
                </mat-icon>
              </button>

              @if (getUsageState(sub.subscriptionUUID); as uState) {
                @if (uState.open) {
                  <div class="usage-panel">
                    <div class="usage-toolbar">
                      <div class="usage-granularity" role="group" [attr.aria-label]="'internet.usage.granularityLabel' | transloco">
                        <button
                          matButton="outlined"
                          type="button"
                          data-testid="usage-granularity-month"
                          [class.usage-btn-active]="uState.granularity === 'month'"
                          [attr.aria-pressed]="uState.granularity === 'month'"
                          [disabled]="uState.loading"
                          (click)="setUsageGranularity(sub.subscriptionUUID, 'month')"
                        >
                          {{ 'internet.usage.months' | transloco }}
                        </button>
                        <button
                          matButton="outlined"
                          type="button"
                          data-testid="usage-granularity-day"
                          [class.usage-btn-active]="uState.granularity === 'day'"
                          [attr.aria-pressed]="uState.granularity === 'day'"
                          [disabled]="uState.loading"
                          (click)="setUsageGranularity(sub.subscriptionUUID, 'day')"
                        >
                          {{ 'internet.usage.days' | transloco }}
                        </button>
                      </div>

                      @if (uState.granularity === 'day' && uState.availableMonths.length > 0) {
                        <label class="usage-month-select">
                          <span>{{ 'internet.usage.monthSelectLabel' | transloco }}</span>
                          <select
                            data-testid="usage-month-select"
                            [ngModel]="uState.selectedMonth"
                            (ngModelChange)="selectUsageMonth(sub.subscriptionUUID, $event)"
                            [disabled]="uState.loading"
                          >
                            @for (m of uState.availableMonths; track m) {
                              <option [value]="m">{{ m }}</option>
                            }
                          </select>
                        </label>
                      }
                    </div>

                    @if (uState.loading) {
                      <p class="notices-empty" role="status" data-testid="usage-loading">
                        {{ 'internet.usage.loading' | transloco }}
                      </p>
                    } @else if (uState.error; as errKey) {
                      <div class="usage-error" role="alert" data-testid="usage-error">
                        <span class="notices-error">{{ errKey | transloco }}</span>
                        <button
                          matButton="outlined"
                          type="button"
                          data-testid="usage-retry"
                          (click)="retryUsage(sub.subscriptionUUID)"
                        >
                          {{ 'internet.usage.retry' | transloco }}
                        </button>
                      </div>
                    } @else if (uState.data; as usage) {
                      @if (usage.metricsAvailable === 0) {
                        <p class="notices-empty" data-testid="usage-empty">
                          {{ 'internet.usage.empty' | transloco }}
                        </p>
                      } @else {
                        <div class="usage-totals" data-testid="usage-totals">
                          <span>
                            {{ 'internet.usage.totalDownload' | transloco }}:
                            <strong>{{ traffic(usage.totalDownloadBytes) }}</strong>
                          </span>
                          <span>
                            {{ 'internet.usage.totalUpload' | transloco }}:
                            <strong>{{ traffic(usage.totalUploadBytes) }}</strong>
                          </span>
                        </div>
                        <mcp-usage-chart
                          [points]="usage.points"
                          [granularity]="usage.granularity"
                          [totalDownloadBytes]="usage.totalDownloadBytes"
                          [totalUploadBytes]="usage.totalUploadBytes"
                        />
                        @if (usage.estimated === 1 || usage.granularity === 'day') {
                          <p class="usage-estimate-note" data-testid="usage-estimate-note">
                            {{ 'internet.usage.estimateNote' | transloco }}
                          </p>
                        }
                      }
                    }
                  </div>
                }
              }
            </section>

            <section class="invoices-section" [attr.data-invoices-for]="sub.subscriptionUUID">
              <div class="invoices-header-row">
                <button
                  type="button"
                  class="invoices-toggle"
                  (click)="toggleInvoices(sub.subscriptionUUID)"
                  [attr.aria-expanded]="getInvoicesState(sub.subscriptionUUID).open"
                >
                  <span class="invoices-toggle-title">
                    <mat-icon>receipt_long</mat-icon>
                    <span>{{ 'internet.invoicesTitle' | transloco }}</span>
                    @if ((sub.overdueInvoices ?? 0) > 0) {
                      <span class="badge danger">{{ sub.overdueInvoices }}</span>
                    } @else if ((sub.openInvoices ?? 0) > 0) {
                      <span class="badge warning">{{ sub.openInvoices }}</span>
                    }
                  </span>
                  <mat-icon>
                    {{ getInvoicesState(sub.subscriptionUUID).open ? 'expand_less' : 'expand_more' }}
                  </mat-icon>
                </button>
                <mcp-help-link
                  slug="pay-invoice"
                  topicKey="internet.helpTopic.payInvoice"
                />
              </div>

              @if (getInvoicesState(sub.subscriptionUUID); as invState) {
                @if (invState.open) {
                  <div class="invoices-panel">
                    @if (invState.loading) {
                      <p class="notices-empty" role="status">
                        {{ 'internet.invoicesLoading' | transloco }}
                      </p>
                    } @else if (invState.error) {
                      <p class="notices-error" role="alert">{{ invState.error | transloco }}</p>
                    } @else if (invState.items.length === 0) {
                      <p class="notices-empty">{{ 'internet.invoicesEmpty' | transloco }}</p>
                    } @else {
                      <ul class="invoices-list">
                        @for (inv of invState.items; track inv.invoiceUUID) {
                          <li class="invoice-card">
                            <div class="invoice-header">
                              <div class="invoice-meta">
                                <strong>#{{ inv.invoiceID }}</strong>
                                <span>
                                  {{ 'internet.invoiceDueDate' | transloco }}:
                                  {{ formatDate(inv.dueDate) }}
                                </span>
                                @if (inv.periodStart || inv.periodEnd) {
                                  <span>
                                    {{ 'internet.invoicePeriod' | transloco }}:
                                    {{ formatDate(inv.periodStart) }} –
                                    {{ formatDate(inv.periodEnd) }}
                                  </span>
                                }
                              </div>
                              <div class="invoice-summary">
                                <strong class="invoice-amount">
                                  {{ formatCurrency(inv.amount, inv.currency) }}
                                </strong>
                                <span class="badge invoice-status" [attr.data-status]="inv.status">
                                  {{ invoiceStatus(inv.status) | transloco }}
                                </span>
                              </div>
                            </div>

                            @if (inv.payment && isInvoicePayable(inv)) {
                              @if (inv.payment.pixEncodedImage) {
                                <div class="pix-qrcode-box">
                                  <img
                                    [src]="'data:image/png;base64,' + inv.payment.pixEncodedImage"
                                    [alt]="'internet.invoicePixQrAlt' | transloco"
                                    class="pix-qrcode-image"
                                  />
                                </div>
                              }

                              @if (inv.payment.pixCopyPaste) {
                                <div class="payment-code-row">
                                  <code class="payment-code">{{ inv.payment.pixCopyPaste }}</code>
                                  <button
                                    matButton="tonal"
                                    type="button"
                                    (click)="
                                      copyToClipboard(
                                        inv.payment.pixCopyPaste,
                                        'internet.invoicePixLabel'
                                      )
                                    "
                                  >
                                    <mat-icon>qr_code</mat-icon>
                                    {{ 'internet.invoiceCopyPix' | transloco }}
                                  </button>
                                </div>
                              }

                              @if (inv.payment.digitableLine) {
                                <div class="payment-code-row">
                                  <code class="payment-code">{{ inv.payment.digitableLine }}</code>
                                  <button
                                    matButton="outlined"
                                    type="button"
                                    (click)="
                                      copyToClipboard(
                                        inv.payment.digitableLine,
                                        'internet.invoiceDigitableLineLabel'
                                      )
                                    "
                                  >
                                    <mat-icon>content_copy</mat-icon>
                                    {{ 'internet.invoiceCopyDigitableLine' | transloco }}
                                  </button>
                                </div>
                              }

                              <div class="invoice-actions">
                                @if (inv.payment.boletoUrl) {
                                  <a
                                    matButton="outlined"
                                    [href]="inv.payment.boletoUrl"
                                    target="_blank"
                                    rel="noopener"
                                  >
                                    <mat-icon>description</mat-icon>
                                    {{ 'internet.invoiceOpenBoleto' | transloco }}
                                  </a>
                                }
                                @if (inv.payment.invoiceUrl) {
                                  <a
                                    matButton="outlined"
                                    [href]="inv.payment.invoiceUrl"
                                    target="_blank"
                                    rel="noopener"
                                  >
                                    <mat-icon>open_in_new</mat-icon>
                                    {{ 'internet.invoiceOpenInvoice' | transloco }}
                                  </a>
                                }
                                @if (inv.payment.reissueOption === 'available') {
                                  <button
                                    matButton="filled"
                                    type="button"
                                    [disabled]="reissuingPayment() === inv.payment.paymentUUID"
                                    (click)="
                                      reissueInvoice(sub.subscriptionUUID, inv.payment.paymentUUID)
                                    "
                                  >
                                    <mat-icon>event_repeat</mat-icon>
                                    {{ 'internet.invoiceSecondCopy' | transloco }}
                                  </button>
                                }
                              </div>
                            }
                          </li>
                        }
                      </ul>

                      @if (invState.items.length < invState.total) {
                        <div class="invoices-more">
                          <button
                            matButton="outlined"
                            type="button"
                            [disabled]="invState.loadingMore"
                            (click)="loadMoreInvoices(sub.subscriptionUUID)"
                          >
                            {{ 'internet.invoicesLoadMore' | transloco }}
                          </button>
                        </div>
                      }
                    }
                  </div>
                }
              }
            </section>

            <section class="notices-section">
              <h3 class="notices-heading">
                <mat-icon>notifications</mat-icon>
                {{ 'internet.noticesTitle' | transloco }}
              </h3>
              @if (noticesError()[sub.subscriptionUUID]) {
                <p class="notices-error" role="alert">
                  {{ 'internet.noticesLoadError' | transloco }}
                </p>
              } @else if ((notices()[sub.subscriptionUUID] ?? []).length === 0) {
                <p class="notices-empty">{{ 'internet.noticesEmpty' | transloco }}</p>
              } @else {
                <ul class="notices-list">
                  @for (notice of notices()[sub.subscriptionUUID] ?? []; track notice.noticeUUID) {
                    <li class="notice-row">
                      <span class="notice-kind">{{ noticeKind(notice.kind) | transloco }}</span>
                      @if (notice.protocol) {
                        <code class="protocol-code">{{ notice.protocol }}</code>
                      }
                      <span class="notice-date">{{ formatDate(notice.date) }}</span>
                    </li>
                  }
                </ul>
              }
            </section>

            <section
              class="requests-section"
              [attr.data-requests-for]="sub.subscriptionUUID"
            >
              <div class="requests-header">
                <h3 class="notices-heading">
                  <mat-icon>assignment</mat-icon>
                  {{ 'internet.requests.title' | transloco }}
                </h3>
                @if (canManageRequests()) {
                  <div class="requests-actions">
                    <button
                      matButton="outlined"
                      type="button"
                      data-testid="request-address-btn"
                      (click)="openAddressRequest(sub)"
                    >
                      <mat-icon>location_on</mat-icon>
                      {{ 'internet.requests.addressAction' | transloco }}
                    </button>
                    <button
                      matButton="outlined"
                      type="button"
                      data-testid="request-contact-btn"
                      (click)="openContactRequest(sub)"
                    >
                      <mat-icon>contact_phone</mat-icon>
                      {{ 'internet.requests.contactAction' | transloco }}
                    </button>
                  </div>
                }
              </div>

              @if (requestsError()[sub.subscriptionUUID]) {
                <p class="notices-error" role="alert">
                  {{ 'internet.requests.loadError' | transloco }}
                </p>
              } @else if ((requests()[sub.subscriptionUUID] ?? []).length === 0) {
                <p class="notices-empty" data-testid="requests-empty">
                  {{ 'internet.requests.empty' | transloco }}
                </p>
              } @else {
                <ul class="requests-list" data-testid="requests-list">
                  @for (req of requests()[sub.subscriptionUUID] ?? []; track req.requestUUID) {
                    <li class="request-card">
                      <div class="request-card-top">
                        <span class="notice-kind">{{ requestKind(req.kind) | transloco }}</span>
                        <span
                          class="status-chip request-status"
                          [attr.data-status]="req.status"
                        >
                          {{ requestStatus(req.status) | transloco }}
                        </span>
                        @if (req.protocolCode) {
                          <code class="protocol-code">{{ req.protocolCode }}</code>
                        }
                      </div>
                      @if (formatRequested(req.kind, req.requested); as summary) {
                        <p class="request-summary">{{ summary }}</p>
                      }
                      <div class="request-dates">
                        <span>
                          {{ 'internet.requests.createdAt' | transloco }}:
                          {{ formatDate(req.dateCreated) }}
                        </span>
                        @if (req.dateDecided) {
                          <span>
                            {{ 'internet.requests.decidedAt' | transloco }}:
                            {{ formatDate(req.dateDecided) }}
                          </span>
                        }
                      </div>
                      @if (req.decisionNote) {
                        <p class="request-note">
                          <strong>{{ 'internet.requests.decisionNote' | transloco }}:</strong>
                          {{ req.decisionNote }}
                        </p>
                      }
                    </li>
                  }
                </ul>
              }

              <div class="work-orders-subsection">
                <h4 class="work-orders-heading">
                  <mat-icon>build</mat-icon>
                  {{ 'internet.workOrders.title' | transloco }}
                </h4>
                @if (workOrdersError()[sub.subscriptionUUID]) {
                  <p class="notices-error" role="alert">
                    {{ 'internet.workOrders.loadError' | transloco }}
                  </p>
                } @else if ((workOrders()[sub.subscriptionUUID] ?? []).length === 0) {
                  <p class="notices-empty" data-testid="work-orders-empty">
                    {{ 'internet.workOrders.empty' | transloco }}
                  </p>
                } @else {
                  <ul class="requests-list" data-testid="work-orders-list">
                    @for (wo of workOrders()[sub.subscriptionUUID] ?? []; track wo.workOrderUUID) {
                      <li class="request-card">
                        <div class="request-card-top">
                          <span class="notice-kind">{{ workOrderKind(wo.kind) | transloco }}</span>
                          <span
                            class="status-chip work-order-status"
                            [attr.data-status]="wo.status"
                          >
                            {{ workOrderStatus(wo.status) | transloco }}
                          </span>
                        </div>
                        <div class="request-dates">
                          <span>
                            {{ 'internet.workOrders.scheduledAt' | transloco }}:
                            @if (wo.scheduledAt) {
                              {{ formatDate(wo.scheduledAt) }}
                            } @else {
                              {{ 'internet.workOrders.notScheduled' | transloco }}
                            }
                          </span>
                        </div>
                      </li>
                    }
                  </ul>
                }
              </div>
            </section>
          </article>
        }
      </div>

      <!-- Change Plan Modal -->
      @if (changePlanSub()) {
        <div class="modal-backdrop">
          <div class="modal card">
            <h3>{{ 'internet.changePlanTitle' | transloco }}</h3>
            <p>{{ 'internet.changePlanPrompt' | transloco }}</p>
            @if (loadingPlans()) {
              <div class="field-block">
                <span class="field-label">{{ 'internet.loadingPlans' | transloco }}</span>
              </div>
            } @else if (eligiblePlans().length === 0) {
              <div class="field-block no-plans">
                <p>{{ 'internet.noEligiblePlans' | transloco }}</p>
              </div>
            } @else {
              <div class="field-block">
                <label class="field-label" for="plan-select">{{
                  'internet.selectPlan' | transloco
                }}</label>
                <select
                  id="plan-select"
                  class="plan-select"
                  [value]="selectedPlanUUID()"
                  (change)="selectedPlanUUID.set($any($event.target).value)"
                >
                  @for (plan of eligiblePlans(); track plan.planUUID) {
                    <option [value]="plan.planUUID">
                      {{ plan.name }} ({{ speed(plan.downloadKbps) }} /
                      {{ speed(plan.uploadKbps) }})
                    </option>
                  }
                </select>
              </div>
            }
            <textarea
              class="notes-input"
              rows="3"
              [value]="changePlanNotes()"
              (input)="changePlanNotes.set($any($event.target).value)"
            ></textarea>
            <div class="modal-actions">
              <button
                matButton="outlined"
                type="button"
                (click)="closeDialogs()"
                [disabled]="changingPlan()"
              >
                {{ 'internet.dialogCancel' | transloco }}
              </button>
              <button
                matButton="filled"
                type="button"
                (click)="submitChangePlan()"
                [disabled]="
                  changingPlan() ||
                  loadingPlans() ||
                  !selectedPlanUUID() ||
                  eligiblePlans().length === 0
                "
              >
                {{ 'internet.changePlanSubmit' | transloco }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Cancel Subscription Modal -->
      @if (cancelSub()) {
        <div class="modal-backdrop">
          <div class="modal card">
            <h3>{{ 'internet.cancelDialogTitle' | transloco }}</h3>
            <p class="warning-text">{{ 'internet.cancelDialogWarning' | transloco }}</p>
            <p>{{ 'internet.cancelReasonPrompt' | transloco }}</p>
            <textarea
              class="notes-input"
              rows="3"
              [value]="cancelReason()"
              (input)="cancelReason.set($any($event.target).value)"
            ></textarea>
            <div class="modal-actions">
              <button
                matButton="outlined"
                type="button"
                (click)="closeDialogs()"
                [disabled]="cancelling()"
              >
                {{ 'internet.dialogBack' | transloco }}
              </button>
              <button
                matButton="filled"
                color="warn"
                type="button"
                (click)="submitCancel()"
                [disabled]="cancelling()"
              >
                {{ 'internet.cancelConfirm' | transloco }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Temporary Suspension Modal -->
      @if (suspendSub(); as sub) {
        <div class="modal-backdrop">
          <div class="modal card" role="dialog" aria-modal="true">
            <h3>{{ 'internet.suspendDialogTitle' | transloco }}</h3>

            <div class="field-block">
              <label class="field-label" for="suspend-start-date">
                {{ 'internet.suspendStartDate' | transloco }}
              </label>
              <input
                id="suspend-start-date"
                class="field-input"
                type="date"
                [min]="todayDateInput()"
                [max]="maxSuspendStartDateInput()"
                [value]="suspendStartDate()"
                (input)="onSuspendStartDateInput($any($event.target).value)"
              />
              <small class="field-hint">{{ 'internet.suspendStartDateHint' | transloco }}</small>
            </div>

            <div class="field-block">
              <label class="field-label" for="suspend-days">
                {{ 'internet.suspendDays' | transloco }}
              </label>
              <input
                id="suspend-days"
                class="field-input"
                type="number"
                [min]="1"
                [max]="suspendMaxDaysFor(sub.subscriptionUUID)"
                step="1"
                [value]="suspendDays()"
                (input)="onSuspendDaysInput($any($event.target).value)"
              />
              <small class="field-hint">
                {{
                  'internet.suspendDaysHint'
                    | transloco: { max: suspendMaxDaysFor(sub.subscriptionUUID) }
                }}
              </small>
            </div>

            <p class="consent-box">{{ 'internet.suspendConsent' | transloco }}</p>

            @if (!isSuspendStartDateValid()) {
              <p class="form-error" role="alert">
                {{ 'internet.errors.suspendStartDateInvalid' | transloco }}
              </p>
            } @else if (
              actionErrorKey() && actionErrorKey() !== 'internet.errors.suspendStartDateInvalid'
            ) {
              <p class="form-error" role="alert">{{ actionErrorKey()! | transloco }}</p>
            }

            <div class="modal-actions">
              <button
                matButton="outlined"
                type="button"
                (click)="closeDialogs()"
                [disabled]="suspending()"
              >
                {{ 'internet.dialogCancel' | transloco }}
              </button>
              <button
                matButton="filled"
                type="button"
                (click)="submitSuspend()"
                [disabled]="suspending() || !isSuspendDaysValid() || !isSuspendStartDateValid()"
              >
                {{ 'internet.suspendSubmit' | transloco }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Guided Connection Diagnose Modal -->
      @if (diagnoseTarget(); as target) {
        <div class="modal-backdrop">
          <div class="modal card detail-modal" role="dialog" aria-modal="true" data-testid="diagnose-dialog">
            <h3>{{ 'internet.diagnose.title' | transloco }}</h3>

            @if (diagnosing()) {
              <p role="status">{{ 'internet.diagnose.loading' | transloco }}</p>
            } @else if (diagnoseError(); as errKey) {
              <p class="form-error" role="alert">{{ errKey | transloco }}</p>
              <div class="modal-actions">
                <button matButton="outlined" type="button" (click)="closeDialogs()">
                  {{ 'internet.dialogClose' | transloco }}
                </button>
                <button matButton="filled" type="button" (click)="retryDiagnose()">
                  <mat-icon>refresh</mat-icon>
                  {{ 'internet.diagnose.retry' | transloco }}
                </button>
              </div>
            } @else if (diagnoseResult(); as diag) {
              @if (diagnoseView(); as view) {
                <div class="diagnose-outcome" [attr.data-outcome]="diag.outcome">
                  <h4>{{ view.titleKey | transloco }}</h4>
                  @if (view.descriptionKey; as descKey) {
                    <p>{{ descKey | transloco: view.descriptionParams }}</p>
                  }
                  @for (line of view.metaLines; track line.key) {
                    <p class="meta-line">{{ line.key | transloco: line.params }}</p>
                  }
                  @if (view.suspensionPeriod; as period) {
                    <p class="meta-line">
                      {{ 'internet.suspensionPeriod' | transloco }}:
                      {{ formatDate(period.startsAt) }} –
                      {{ formatDate(period.endsAt) }}
                    </p>
                  }
                  @if (view.outageBox; as outage) {
                    <div class="diagnose-outage-box">
                      @if (outage.subject) {
                        <strong>{{ outage.subject }}</strong>
                      }
                      @if (outage.message) {
                        <p class="outage-message">{{ outage.message }}</p>
                      }
                    </div>
                  }
                  @if (view.showTips) {
                    <div class="diagnose-tips">
                      <strong>{{ 'internet.diagnose.tipsTitle' | transloco }}</strong>
                      <ul>
                        <li>{{ 'internet.diagnose.tips.checkCables' | transloco }}</li>
                        <li>{{ 'internet.diagnose.tips.restartRouter' | transloco }}</li>
                      </ul>
                    </div>
                  }
                </div>
              }

              <div class="modal-actions diagnose-actions">
                <button matButton="outlined" type="button" (click)="closeDialogs()">
                  {{ 'internet.dialogClose' | transloco }}
                </button>

                @if (diag.outcome === 'payment_pending') {
                  <button
                    matButton="outlined"
                    type="button"
                    (click)="viewInvoicesFromDiagnose(target)"
                  >
                    <mat-icon>receipt_long</mat-icon>
                    {{ 'internet.diagnose.actions.viewInvoices' | transloco }}
                  </button>
                  @if (diag.trustUnlock.available === 1) {
                    <button
                      matButton="filled"
                      color="warn"
                      type="button"
                      (click)="trustUnlockFromDiagnose(target)"
                      [disabled]="unlocking() === target.subscriptionUUID"
                    >
                      <mat-icon>lock_open</mat-icon>
                      {{ 'internet.trustUnlockAction' | transloco }}
                    </button>
                  }
                }

                @if (
                  diag.outcome === 'suspended' &&
                  diag.suspension.kind === 'customer_request' &&
                  diag.suspension.canEnd === 1 &&
                  diag.suspension.holdUUID
                ) {
                  <button
                    matButton="filled"
                    type="button"
                    (click)="endSuspensionFromDiagnose(target, diag)"
                    [disabled]="endingSuspension()"
                  >
                    <mat-icon>play_circle</mat-icon>
                    {{ 'internet.endSuspensionAction' | transloco }}
                  </button>
                }

                @if (
                  diag.canOpenTicket === 1 &&
                  (diag.outcome === 'normal' ||
                    diag.outcome === 'offline' ||
                    (diag.outcome === 'suspended' && diag.suspension.kind === 'provider'))
                ) {
                  <button
                    matButton="filled"
                    type="button"
                    (click)="openTicketFromDiagnose(target, diag)"
                  >
                    <mat-icon>confirmation_number</mat-icon>
                    {{
                      (diag.outcome === 'normal'
                        ? 'internet.diagnose.actions.openTicketStillOffline'
                        : 'internet.diagnose.actions.openTicket') | transloco
                    }}
                  </button>
                }

                @if (diag.outcome !== 'normal') {
                  <a
                    matButton="outlined"
                    routerLink="/assistant"
                    [queryParams]="diagnoseAssistantQueryParams(target.subscriptionUUID)"
                    (click)="closeDialogs()"
                    data-testid="diagnose-assistant-btn"
                  >
                    <mat-icon>smart_toy</mat-icon>
                    {{ 'internet.talkToAssistantAction' | transloco }}
                  </a>
                }
              </div>
            }
          </div>
        </div>
      }

      <!-- End Temporary Suspension Confirmation Modal -->
      @if (endSuspensionTarget(); as target) {
        <div class="modal-backdrop">
          <div class="modal card" role="dialog" aria-modal="true">
            <h3>{{ 'internet.endSuspensionDialogTitle' | transloco }}</h3>
            <p>{{ 'internet.endSuspensionDialogBody' | transloco }}</p>
            @if (target.suspension.protocol) {
              <p class="meta-line">
                <span class="meta-label">{{ 'internet.suspendProtocol' | transloco }}</span>
                <code class="protocol-code">{{ target.suspension.protocol }}</code>
              </p>
            }
            @if (actionErrorKey()) {
              <p class="form-error" role="alert">{{ actionErrorKey()! | transloco }}</p>
            }
            <div class="modal-actions">
              <button
                matButton="outlined"
                type="button"
                (click)="closeDialogs()"
                [disabled]="endingSuspension()"
              >
                {{ 'internet.dialogBack' | transloco }}
              </button>
              <button
                matButton="filled"
                type="button"
                (click)="confirmEndSuspension()"
                [disabled]="endingSuspension()"
              >
                {{ 'internet.endSuspensionConfirm' | transloco }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Subscription Details Modal -->
      @if (detailTarget()) {
        <div class="modal-backdrop">
          <div class="modal card detail-modal" role="dialog" aria-modal="true">
            <h3>{{ 'internet.detailDialogTitle' | transloco }}</h3>
            @if (loadingDetail()) {
              <p role="status">{{ 'internet.detailLoading' | transloco }}</p>
            } @else if (detailError()) {
              <p class="form-error" role="alert">{{ 'internet.detailError' | transloco }}</p>
            } @else if (detailItem(); as detail) {
              <div class="detail-list">
                <div class="detail-item">
                  <span class="label">{{ 'internet.detailContract' | transloco }}</span>
                  <span class="value">{{ detail.contractID ?? '—' }}</span>
                </div>
                <div class="detail-item">
                  <span class="label">{{ 'internet.detailPlan' | transloco }}</span>
                  <span class="value">{{ detail.planName }}</span>
                </div>
                <div class="detail-item">
                  <span class="label">{{ 'internet.detailSpeeds' | transloco }}</span>
                  <span class="value">
                    {{ speed(detail.downloadKbps) }} / {{ speed(detail.uploadKbps) }}
                  </span>
                </div>
                <div class="detail-item">
                  <span class="label">{{ 'internet.detailTechnology' | transloco }}</span>
                  <span class="value">{{ detail.technology || '—' }}</span>
                </div>
                <div class="detail-item">
                  <span class="label">{{ 'internet.detailActivationDate' | transloco }}</span>
                  <span class="value">{{ formatDate(detail.activationDate) }}</span>
                </div>
                <div class="detail-item">
                  <span class="label">{{ 'internet.username' | transloco }}</span>
                  <span class="value">{{ detail.accessUsername ?? '—' }}</span>
                </div>
                <div class="detail-item detail-full">
                  <span class="label">{{ 'internet.address' | transloco }}</span>
                  <span class="value">{{ formatFullAddress(detail) }}</span>
                </div>
              </div>

              <div class="detail-equipments">
                <strong>{{ 'internet.equipmentComodato' | transloco }}</strong>
                @if (detail.equipments && detail.equipments.length > 0) {
                  <ul class="comodato-list">
                    @for (eq of detail.equipments; track eq.serialNumber) {
                      <li class="comodato-item">
                        @if (eq.productName) {
                          <strong class="comodato-product">{{ eq.productName }}</strong>
                        }
                        <span>{{ 'internet.equipmentSerial' | transloco }}: {{ eq.serialNumber }}</span>
                        @if (eq.macAddress) {
                          <span>{{ 'internet.equipmentMac' | transloco }}: {{ eq.macAddress }}</span>
                        }
                        @if (eq.gponSn) {
                          <span>{{ 'internet.equipmentGponSn' | transloco }}: {{ eq.gponSn }}</span>
                        }
                        <span class="badge">{{ equipmentState(eq.state) | transloco }}</span>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="notices-empty">{{ 'internet.detailNoEquipment' | transloco }}</p>
                }
              </div>
            }
            <div class="modal-actions">
              <button matButton="outlined" type="button" (click)="closeDialogs()">
                {{ 'internet.dialogClose' | transloco }}
              </button>
            </div>
          </div>
        </div>
      }
    </section>
  `,
  styles: `
    .notice {
      padding: 16px;
      color: var(--mat-sys-error);
    }
    .success-banner {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 16px;
      color: var(--mat-sys-on-primary-container);
      background: var(--mat-sys-primary-container);
    }
    .subscriptions {
      display: grid;
      gap: 16px;
    }
    .subscription-card {
      display: grid;
      gap: 16px;
      padding: 20px;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }
    .name {
      flex: 1 1 auto;
      min-width: 0;
    }
    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 650;
    }
    small {
      color: var(--muted);
    }
    .badges {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .badge {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--mat-sys-surface-container-high);
    }
    .badge[data-state='active'] {
      color: var(--mat-sys-on-primary-container);
      background: var(--mat-sys-primary-container);
    }
    .badge[data-state='suspended'] {
      color: var(--mat-sys-on-error-container);
      background: var(--mat-sys-error-container);
    }
    .badge.danger {
      color: var(--mat-sys-on-error-container);
      background: var(--mat-sys-error-container);
    }
    .badge.warning {
      color: #92400e;
      background: #fef3c7;
    }
    .details-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
      padding: 12px 0;
      border-top: 1px solid var(--mat-sys-outline-variant);
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .detail-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .detail-item .label {
      font-size: 12px;
      color: var(--muted);
    }
    .detail-item .value {
      font-size: 14px;
      font-weight: 500;
    }
    .comodato-panel {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 6px;
      background: var(--mat-sys-surface-container-low);
      font-size: 13px;
    }
    .comodato-info {
      display: grid;
      gap: 6px;
      flex: 1 1 auto;
    }
    .comodato-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 6px;
    }
    .comodato-item {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .comodato-product {
      font-weight: 600;
    }
    .detail-modal {
      max-width: 560px;
      max-height: 90vh;
      overflow-y: auto;
    }
    .detail-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
      margin: 12px 0 16px 0;
    }
    .detail-full {
      grid-column: 1 / -1;
    }
    .detail-equipments {
      display: grid;
      gap: 8px;
      padding-top: 12px;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .status-panel {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
      flex-wrap: wrap;
      gap: 8px;
    }
    .status-indicator {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--mat-sys-error);
    }
    .status-indicator.online {
      color: #16a34a;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: currentColor;
    }
    .status-metrics {
      font-size: 13px;
      color: var(--muted);
    }
    .actions,
    .invoices-header-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .invoices-header-row .invoices-toggle {
      flex: 1 1 260px;
      width: auto;
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }
    .modal {
      width: 100%;
      max-width: 480px;
      padding: 24px;
      border-radius: 12px;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
    }
    .modal h3 {
      margin: 0 0 12px 0;
    }
    .warning-text {
      color: var(--mat-sys-error);
      font-weight: 500;
    }
    .notes-input {
      margin: 12px 0;
      resize: vertical;
    }
    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 16px;
    }
    .pending-plan-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      margin-bottom: 16px;
      background: rgba(33, 150, 243, 0.12);
      color: #1976d2;
      border: 1px solid rgba(33, 150, 243, 0.3);
      border-radius: 8px;
      font-size: 14px;
    }
    .field-block {
      margin: 12px 0 8px 0;
      text-align: left;
    }
    .field-label {
      display: block;
      font-size: 13px;
      font-weight: 500;
      margin-bottom: 4px;
      color: var(--mat-sys-on-surface);
    }
    .notes-input,
    .plan-select,
    .field-input {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--mat-sys-outline);
      border-radius: 6px;
      padding: 8px 12px;
      font-family: inherit;
      font-size: 14px;
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
    }
    .field-hint {
      display: block;
      margin-top: 4px;
      font-size: 12px;
      color: var(--muted);
    }
    .banner-detail {
      margin: 4px 0 0 0;
    }
    .billing-block-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border-radius: 8px;
      color: var(--warning);
      background: var(--warning-container);
      font-size: 14px;
      font-weight: 500;
    }
    .suspension-card {
      display: grid;
      gap: 10px;
      padding: 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface-muted);
    }
    .suspension-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .suspension-card-title {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .suspension-meta {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .meta-label {
      color: var(--muted);
      margin-right: 4px;
    }
    .meta-line {
      margin: 8px 0 0 0;
      font-size: 14px;
    }
    .protocol-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      padding: 2px 6px;
      border-radius: 6px;
      background: var(--neutral-container);
    }
    .consent-box {
      margin: 12px 0;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      font-size: 13px;
      line-height: 1.45;
      color: var(--text);
    }
    .notices-section {
      border-top: 1px solid var(--mat-sys-outline-variant);
      padding-top: 12px;
      display: grid;
      gap: 8px;
    }
    .notices-heading {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .notices-empty {
      margin: 0;
      font-size: 13px;
      color: var(--muted);
    }
    .notices-error,
    .form-error {
      margin: 8px 0 0 0;
      font-size: 13px;
      color: var(--mat-sys-error);
    }
    .notices-error {
      margin: 0;
    }
    .notices-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 6px;
    }
    .notice-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--surface-muted);
      font-size: 13px;
    }
    .notice-kind {
      font-weight: 500;
    }
    .notice-date {
      margin-left: auto;
      color: var(--muted);
      font-size: 12px;
    }
    .overdue-warning {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 6px 10px;
      border-radius: 8px;
      background: var(--warning-container, #fef3c7);
      color: var(--warning, #92400e);
      font-size: 13px;
      font-weight: 500;
    }
    .invoices-section,
    .usage-section {
      border-top: 1px solid var(--mat-sys-outline-variant);
      padding-top: 12px;
      display: grid;
      gap: 10px;
    }
    .usage-panel {
      display: grid;
      gap: 12px;
      padding: 4px 0;
    }
    .usage-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .usage-granularity {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .usage-btn-active {
      background: var(--mat-sys-secondary-container, #e0f2fe);
      color: var(--mat-sys-on-secondary-container, #0c4a6e);
      border-color: var(--mat-sys-primary, #2563eb);
    }
    .usage-month-select {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--muted);
    }
    .usage-month-select select {
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--surface, #fff);
      color: inherit;
      font: inherit;
    }
    .usage-totals {
      display: flex;
      gap: 20px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .usage-estimate-note {
      margin: 0;
      font-size: 12px;
      color: var(--muted);
    }
    .usage-error {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .invoices-toggle,
    .usage-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      background: var(--surface-muted, var(--mat-sys-surface-container-low));
      color: inherit;
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .invoices-toggle-title {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .invoices-panel {
      display: grid;
      gap: 10px;
    }
    .invoices-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    .invoice-card {
      display: grid;
      gap: 10px;
      padding: 12px;
      border-radius: 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface-container-low);
    }
    .invoice-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .invoice-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }
    .invoice-summary {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .invoice-amount {
      font-size: 15px;
      font-weight: 700;
    }
    .invoice-status[data-status='open'] {
      color: #92400e;
      background: #fef3c7;
    }
    .invoice-status[data-status='overdue'] {
      color: var(--mat-sys-on-error-container);
      background: var(--mat-sys-error-container);
    }
    .invoice-status[data-status='paid'] {
      color: var(--mat-sys-on-primary-container);
      background: var(--mat-sys-primary-container);
    }
    .pix-qrcode-box {
      display: flex;
      justify-content: flex-start;
    }
    .pix-qrcode-image {
      width: 120px;
      height: 120px;
      border-radius: 6px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: #fff;
      padding: 4px;
    }
    .payment-code-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .payment-code {
      flex: 1 1 200px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--mat-sys-surface-container);
    }
    .invoice-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .invoices-more {
      display: flex;
      justify-content: center;
    }
    .diagnose-outcome {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .diagnose-outcome h4 {
      margin: 0;
      font-size: 16px;
    }
    .diagnose-outcome p {
      margin: 0;
    }
    .diagnose-tips {
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .diagnose-tips ul {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .diagnose-outage-box {
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .outage-message {
      white-space: pre-wrap;
    }
    .diagnose-actions {
      flex-wrap: wrap;
    }
    .requests-section {
      display: grid;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .requests-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .requests-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .requests-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .request-card {
      display: grid;
      gap: 6px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface-container-low);
      font-size: 13px;
    }
    .request-card-top {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .request-summary,
    .request-note {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
    }
    .request-dates {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .request-status[data-status='pending'] {
      color: #92400e;
      background: #fef3c7;
    }
    .request-status[data-status='approved'] {
      color: #065f46;
      background: #d1fae5;
    }
    .request-status[data-status='rejected'] {
      color: var(--mat-sys-on-error-container);
      background: var(--mat-sys-error-container);
    }
    .work-orders-subsection {
      display: grid;
      gap: 8px;
      margin-top: 4px;
    }
    .work-orders-heading {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--mat-sys-on-surface-variant);
    }
    .speed-test-card{border-top:1px solid var(--mat-sys-outline-variant);padding-top:12px;display:grid;gap:10px}
    .speed-test-header,.speed-test-title-group,.speed-test-history-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .speed-test-header,.speed-test-history-row{justify-content:space-between}
    .speed-test-plan-badge{padding:3px 9px;border-radius:999px;border:1px solid var(--mat-sys-outline-variant);font-size:12px;color:var(--mat-sys-on-surface-variant)}
    .speed-test-progress{display:grid;gap:6px}
    .speed-test-progress-label{display:flex;justify-content:space-between;font-size:13px;color:var(--mat-sys-on-surface-variant)}
    .speed-test-progress-track{height:8px;border-radius:999px;background:var(--mat-sys-surface-container-highest,#e5e7eb);overflow:hidden}
    .speed-test-progress-fill{height:100%;border-radius:999px;background:var(--mat-sys-primary,#2563eb);transition:width 150ms ease}
    .speed-test-result{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;padding:10px;border-radius:8px;border:1px solid var(--mat-sys-outline-variant);background:var(--mat-sys-surface-container-low)}
    .speed-test-metric{display:grid;gap:2px}
    .speed-test-metric .label,.speed-test-comparison,.speed-test-history-date,.speed-test-history-meta{font-size:12px;color:var(--mat-sys-on-surface-variant)}
    .speed-test-history{display:grid;gap:8px}
    .speed-test-history-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
    .speed-test-history-row{padding:8px 10px;border-radius:8px;background:var(--mat-sys-surface-container-low);font-size:13px}
  `,
})
export class InternetPageComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly internetService = inject(InternetService);
  private readonly i18n = inject(PortalI18nService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly speedTestControllers = new Map<string, AbortController>();
  readonly canManageRequests = computed(() =>
    canManageSubscriptionRequests(this.auth.user()?.role),
  );
  readonly subscriptions = signal<CustomerPortalIspSubscription[]>([]);
  readonly statuses = signal<Record<string, CustomerPortalIspSubscriptionStatus>>({});
  readonly notices = signal<Record<string, CustomerPortalIspNotice[]>>({});
  readonly noticesError = signal<Record<string, boolean>>({});
  readonly requests = signal<Record<string, CustomerPortalIspSubscriptionRequest[]>>({});
  readonly requestsError = signal<Record<string, boolean>>({});
  readonly workOrders = signal<Record<string, CustomerPortalIspWorkOrder[]>>({});
  readonly workOrdersError = signal<Record<string, boolean>>({});
  readonly requestResult = signal<CustomerPortalIspCreateRequestResult | null>(null);
  readonly invoicesState = signal<Record<string, SubscriptionInvoicesState>>({});
  readonly usageState = signal<Record<string, SubscriptionUsageState>>({});
  readonly speedTestState = signal<Record<string, SubscriptionSpeedTestState>>({});
  readonly reissuingPayment = signal<string | null>(null);
  readonly loading = signal(false);
  readonly signupOpen = signal(false);
  readonly error = signal(false);
  readonly actionErrorKey = signal<string | null>(null);
  readonly unlocking = signal<string | null>(null);
  readonly unlockSuccess = signal(false);

  readonly suspendSub = signal<CustomerPortalIspSubscription | null>(null);
  readonly suspendStartDate = signal('');
  readonly suspendDays = signal<number>(30);
  readonly suspending = signal(false);
  readonly suspensionResult = signal<CustomerPortalIspSuspensionResult | null>(null);

  readonly endSuspensionTarget = signal<{
    subscription: CustomerPortalIspSubscription;
    suspension: CustomerPortalIspActiveSuspension;
  } | null>(null);
  readonly endingSuspension = signal(false);
  readonly endSuspensionSuccess = signal(false);

  readonly changePlanSub = signal<CustomerPortalIspSubscription | null>(null);
  readonly changePlanNotes = signal('');
  readonly changePlanSuccess = signal<string | null>(null);
  readonly changingPlan = signal(false);
  readonly loadingPlans = signal(false);
  readonly eligiblePlans = signal<CustomerPortalIspPlan[]>([]);
  readonly selectedPlanUUID = signal<string>('');

  readonly cancelSub = signal<CustomerPortalIspSubscription | null>(null);
  readonly cancelReason = signal('');
  readonly cancelResult = signal<CustomerPortalIspCancelResult | null>(null);
  readonly cancelling = signal(false);

  readonly detailTarget = signal<CustomerPortalIspSubscription | null>(null);
  readonly detailItem = signal<CustomerPortalIspSubscriptionDetail | null>(null);
  readonly loadingDetail = signal(false);
  readonly detailError = signal(false);

  readonly diagnoseTarget = signal<CustomerPortalIspSubscription | null>(null);
  readonly diagnoseResult = signal<CustomerPortalIspDiagnose | null>(null);
  readonly diagnoseView = computed<DiagnoseOutcomeView | null>(() => {
    const diag = this.diagnoseResult();
    return diag ? this.buildDiagnoseOutcomeView(diag) : null;
  });
  readonly diagnosing = signal(false);
  readonly diagnoseError = signal<string | null>(null);

  readonly speed = speedLabel;
  readonly traffic = trafficLabel;
  readonly canSuspend = canRequestSuspension;
  readonly suspensionState = suspensionStateKey;
  readonly equipmentState = equipmentStateKey;
  readonly noticeKind = noticeKindKey;
  readonly invoiceStatus = invoiceStatusKey;
  readonly requestKind = requestKindKey;
  readonly requestStatus = requestStatusKey;
  readonly workOrderKind = workOrderKindKey;
  readonly workOrderStatus = workOrderStatusKey;
  readonly formatRequested = formatRequestedSummary;
  readonly formatMbps = formatSpeedMbps;
  readonly formatTestBytes = formatSpeedTestBytes;
  readonly formatTestDuration = formatSpeedTestDuration;
  readonly speedPercent = speedComparisonPercent;
  readonly invoicePageLimit = 12;

  constructor() {
    this.destroyRef.onDestroy(() => this.abortAllSpeedTests());
    void this.load();
  }

  onSignupCompleted(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<{ items: CustomerPortalIspSubscription[] }>>(
        'customer-portal/isp/subscriptions',
      );
      const items = response.data?.items ?? [];
      this.subscriptions.set(items);
      await Promise.all(
        items.flatMap((item) => [
          this.loadStatus(item.subscriptionUUID),
          this.loadNotices(item.subscriptionUUID),
          this.loadRequests(item.subscriptionUUID),
          this.loadWorkOrders(item.subscriptionUUID),
          this.loadSpeedTests(item.subscriptionUUID),
        ]),
      );
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async loadStatus(uuid: string): Promise<void> {
    try {
      const response = await this.api.get<
        ApiEnvelope<{ status: CustomerPortalIspSubscriptionStatus }>
      >(`customer-portal/isp/subscriptions/${uuid}/status`);
      if (response.data?.status) {
        const normalized = normalizeSubscriptionStatus(response.data.status);
        this.statuses.update((prev) => ({ ...prev, [uuid]: normalized }));
      }
    } catch {
      // status unavailable
    }
  }

  async loadNotices(uuid: string): Promise<void> {
    this.noticesError.update((prev) => ({ ...prev, [uuid]: false }));
    try {
      const response = await this.api.get<ApiEnvelope<{ items: unknown[] }>>(
        `customer-portal/isp/subscriptions/${uuid}/notices?limit=20&offset=0`,
      );
      const rawItems = Array.isArray(response.data?.items) ? response.data.items : [];
      const items = rawItems
        .map((item, idx) => normalizeNotice(item, idx))
        .filter((item): item is CustomerPortalIspNotice => item !== null);
      this.notices.update((prev) => ({ ...prev, [uuid]: items }));
    } catch {
      this.noticesError.update((prev) => ({ ...prev, [uuid]: true }));
    }
  }

  async loadRequests(uuid: string): Promise<void> {
    this.requestsError.update((prev) => ({ ...prev, [uuid]: false }));
    try {
      const items = await this.internetService.listRequests(uuid);
      this.requests.update((prev) => ({ ...prev, [uuid]: items }));
    } catch {
      this.requestsError.update((prev) => ({ ...prev, [uuid]: true }));
    }
  }

  async loadWorkOrders(uuid: string): Promise<void> {
    this.workOrdersError.update((prev) => ({ ...prev, [uuid]: false }));
    try {
      const items = await this.internetService.listWorkOrders(uuid);
      this.workOrders.update((prev) => ({ ...prev, [uuid]: items }));
    } catch {
      this.workOrdersError.update((prev) => ({ ...prev, [uuid]: true }));
    }
  }

  openAddressRequest(sub: CustomerPortalIspSubscription): void {
    this.openRequestDialog(sub, AddressChangeRequestDialogComponent);
  }

  openContactRequest(sub: CustomerPortalIspSubscription): void {
    this.openRequestDialog(sub, ContactUpdateRequestDialogComponent);
  }

  private openRequestDialog(
    sub: CustomerPortalIspSubscription,
    component: ComponentType<
      AddressChangeRequestDialogComponent | ContactUpdateRequestDialogComponent
    >,
  ): void {
    const data: SubscriptionRequestDialogData = {
      subscriptionUUID: sub.subscriptionUUID,
      subscriptionID: sub.subscriptionID,
    };
    const ref = this.dialog.open<
      AddressChangeRequestDialogComponent | ContactUpdateRequestDialogComponent,
      SubscriptionRequestDialogData,
      CustomerPortalIspCreateRequestResult
    >(component, {
      width: '520px',
      data,
    });
    ref.afterClosed().subscribe((created) => {
      if (!created) return;
      this.requestResult.set(created);
      this.snackBar.open(
        this.i18n.t('internet.requests.createdToast', { protocol: created.protocolCode }),
        this.i18n.t('common.ok'),
        { duration: 5000 },
      );
      void this.loadRequests(sub.subscriptionUUID);
      void this.loadWorkOrders(sub.subscriptionUUID);
    });
  }

  async unlock(sub: CustomerPortalIspSubscription): Promise<void> {
    this.unlocking.set(sub.subscriptionUUID);
    this.actionErrorKey.set(null);
    this.unlockSuccess.set(false);
    try {
      await this.api.post<ApiEnvelope<{ result: CustomerPortalIspTrustUnlockResult }>>(
        `customer-portal/isp/subscriptions/${sub.subscriptionUUID}/trust-unlock`,
        { reason: this.i18n.t('internet.trustUnlockReason') },
      );
      await this.load();
      this.unlockSuccess.set(true);
    } catch (err) {
      this.actionErrorKey.set(mapIspPortalErrorKey(err, 'internet.errors.trustUnlockFailed'));
    } finally {
      this.unlocking.set(null);
    }
  }

  todayDateInput(): string {
    return formatLocalDateInput(new Date());
  }

  maxSuspendStartDateInput(): string {
    return formatLocalDateInput(addLocalDays(new Date(), MAX_SUSPEND_START_AHEAD_DAYS));
  }

  suspendMaxDaysFor(uuid: string): number {
    return this.statuses()[uuid]?.suspendMaxDays ?? 120;
  }

  onSuspendStartDateInput(raw: string): void {
    this.suspendStartDate.set(raw);
    if (this.actionErrorKey() === 'internet.errors.suspendStartDateInvalid') {
      this.actionErrorKey.set(null);
    }
  }

  onSuspendDaysInput(raw: string): void {
    const parsed = Number(raw);
    this.suspendDays.set(Number.isFinite(parsed) ? parsed : 0);
  }

  isSuspendStartDateValid(): boolean {
    return isSuspensionStartDateValid(this.suspendStartDate(), this.todayDateInput());
  }

  isSuspendDaysValid(): boolean {
    const sub = this.suspendSub();
    if (!sub) return false;
    const days = this.suspendDays();
    const max = this.suspendMaxDaysFor(sub.subscriptionUUID);
    return Number.isInteger(days) && days >= 1 && days <= max;
  }

  openSuspend(sub: CustomerPortalIspSubscription): void {
    this.actionErrorKey.set(null);
    this.suspensionResult.set(null);
    this.endSuspensionSuccess.set(false);
    this.suspendSub.set(sub);
    this.suspendStartDate.set('');
    this.suspendDays.set(Math.min(30, this.suspendMaxDaysFor(sub.subscriptionUUID)));
  }

  async submitSuspend(): Promise<void> {
    const sub = this.suspendSub();
    if (!sub || !this.isSuspendDaysValid()) return;
    const payload = buildSuspensionRequestBody(
      this.suspendDays(),
      this.suspendStartDate(),
      this.todayDateInput(),
    );
    if (!payload) {
      this.actionErrorKey.set('internet.errors.suspendStartDateInvalid');
      return;
    }
    this.suspending.set(true);
    this.actionErrorKey.set(null);
    try {
      const response = await this.api.post<ApiEnvelope<{ item?: unknown }>>(
        `customer-portal/isp/subscriptions/${sub.subscriptionUUID}/suspension`,
        payload,
      );
      const result = normalizeSuspensionResult(response.data?.item ?? response.data);
      if (result) {
        this.suspensionResult.set(result);
      }
      this.closeDialogs();
      await this.load();
    } catch (err) {
      this.actionErrorKey.set(mapIspPortalErrorKey(err, 'internet.errors.suspensionFailed'));
    } finally {
      this.suspending.set(false);
    }
  }

  openEndSuspension(
    sub: CustomerPortalIspSubscription,
    suspension: CustomerPortalIspActiveSuspension,
  ): void {
    this.actionErrorKey.set(null);
    this.suspensionResult.set(null);
    this.endSuspensionSuccess.set(false);
    this.endSuspensionTarget.set({ subscription: sub, suspension });
  }

  async confirmEndSuspension(): Promise<void> {
    const target = this.endSuspensionTarget();
    if (!target) return;
    this.endingSuspension.set(true);
    this.actionErrorKey.set(null);
    try {
      await this.api.post<ApiEnvelope<unknown>>(
        `customer-portal/isp/subscriptions/${target.subscription.subscriptionUUID}/suspension/${target.suspension.holdUUID}/end`,
        {},
      );
      this.endSuspensionSuccess.set(true);
      this.closeDialogs();
      await this.load();
    } catch (err) {
      this.actionErrorKey.set(mapIspPortalErrorKey(err, 'internet.errors.endSuspensionFailed'));
    } finally {
      this.endingSuspension.set(false);
    }
  }

  formatDate(value: string | null | undefined): string {
    if (!value) return '—';
    const parsed = parsePortalDate(value);
    return parsed ? this.i18n.formatDate(parsed) : value;
  }

  formatDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const parsed = parsePortalDate(value);
    return parsed ? parsed.toLocaleString(this.i18n.language()) : value;
  }

  openDiagnose(sub: CustomerPortalIspSubscription): void {
    this.closeDialogs();
    this.diagnoseTarget.set(sub);
    void this.runDiagnose(sub.subscriptionUUID);
  }

  retryDiagnose(): void {
    const target = this.diagnoseTarget();
    if (!target) return;
    void this.runDiagnose(target.subscriptionUUID);
  }

  private async runDiagnose(uuid: string): Promise<void> {
    this.diagnosing.set(true);
    this.diagnoseError.set(null);
    this.diagnoseResult.set(null);
    try {
      const result = await this.internetService.diagnose(uuid);
      if (this.diagnoseTarget()?.subscriptionUUID === uuid) {
        this.diagnoseResult.set(result);
      }
    } catch (err) {
      if (this.diagnoseTarget()?.subscriptionUUID === uuid) {
        this.diagnoseError.set(mapIspPortalErrorKey(err, 'internet.diagnose.error'));
      }
    } finally {
      if (this.diagnoseTarget()?.subscriptionUUID === uuid) {
        this.diagnosing.set(false);
      }
    }
  }

  diagnoseAssistantQueryParams(subscriptionUUID: string): {
    context: 'isp';
    subscription: string;
    message: string;
  } {
    return {
      context: 'isp',
      subscription: subscriptionUUID,
      message: this.i18n.t('internet.diagnose.assistantPrefill'),
    };
  }

  viewInvoicesFromDiagnose(sub: CustomerPortalIspSubscription): void {
    this.closeDialogs();
    this.openInvoicesSection(sub.subscriptionUUID);
    if (typeof document !== 'undefined') {
      const el = document.querySelector(`[data-invoices-for="${sub.subscriptionUUID}"]`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  async trustUnlockFromDiagnose(sub: CustomerPortalIspSubscription): Promise<void> {
    this.closeDialogs();
    await this.unlock(sub);
  }

  endSuspensionFromDiagnose(
    sub: CustomerPortalIspSubscription,
    diag: CustomerPortalIspDiagnose,
  ): void {
    const holdUUID = diag.suspension.holdUUID;
    if (!holdUUID) return;
    this.closeDialogs();
    this.openEndSuspension(sub, {
      holdUUID,
      protocol: null,
      startsAt: diag.suspension.startsAt,
      endsAt: diag.suspension.endsAt,
      state: 'active',
    });
  }

  openTicketFromDiagnose(
    sub: CustomerPortalIspSubscription,
    diag: CustomerPortalIspDiagnose,
  ): void {
    this.closeDialogs();
    const data: SupportTicketDialogData = {
      preselectedSubscriptionUUID: sub.subscriptionUUID,
      initialSubject: this.i18n.t('internet.diagnose.ticketSubject'),
      initialDescription: this.buildDiagnoseTicketDescription(diag),
    };
    const ref = this.dialog.open(SupportTicketDialogComponent, {
      width: '540px',
      maxWidth: '95vw',
      data,
    });
    ref.afterClosed().subscribe((created?: SupportTicketDetail) => {
      if (created) {
        this.snackBar.open(
          this.i18n.t('internet.diagnose.ticketCreated', { protocol: created.ticketID ?? '' }),
          undefined,
          { duration: 4000 },
        );
      }
    });
  }

  private buildDiagnoseOutcomeView(diag: CustomerPortalIspDiagnose): DiagnoseOutcomeView {
    const view: DiagnoseOutcomeView = {
      titleKey: '',
      descriptionKey: null,
      metaLines: [],
      suspensionPeriod: null,
      outageBox: null,
      showTips: false,
    };

    const appendLastObserved = () => {
      if (diag.connection.lastObservedAt) {
        view.metaLines.push({
          key: 'internet.diagnose.lastObservedAt',
          params: { date: this.formatDateTime(diag.connection.lastObservedAt) },
        });
      }
    };

    switch (diag.outcome) {
      case 'normal':
        view.titleKey = 'internet.diagnose.outcomes.normal.title';
        if (diag.connection.metricsAvailable === 1) {
          view.descriptionKey = 'internet.diagnose.outcomes.normal.online';
          appendLastObserved();
        } else {
          view.descriptionKey = 'internet.diagnose.outcomes.normal.notMeasured';
        }
        view.showTips = true;
        return view;

      case 'offline':
        view.titleKey = 'internet.diagnose.outcomes.offline.title';
        view.descriptionKey = 'internet.diagnose.outcomes.offline.description';
        appendLastObserved();
        view.showTips = true;
        return view;

      case 'payment_pending':
        view.titleKey = 'internet.diagnose.outcomes.paymentPending.title';
        view.descriptionKey = 'internet.diagnose.outcomes.paymentPending.summary';
        view.descriptionParams = {
          open: diag.payment.openCharges,
          overdue: diag.payment.overdueCharges,
        };
        if (diag.payment.oldestDueDate) {
          view.metaLines.push({
            key: 'internet.diagnose.outcomes.paymentPending.oldestDue',
            params: { date: this.formatDate(diag.payment.oldestDueDate) },
          });
        }
        if (diag.trustUnlock.active === 1 && diag.trustUnlock.endsAt) {
          view.metaLines.push({
            key: 'internet.diagnose.outcomes.paymentPending.trustUnlockActive',
            params: { date: this.formatDateTime(diag.trustUnlock.endsAt) },
          });
        }
        return view;

      case 'suspended':
        if (diag.suspension.kind === 'customer_request') {
          view.titleKey = 'internet.diagnose.outcomes.suspendedCustomer.title';
          view.descriptionKey = 'internet.diagnose.outcomes.suspendedCustomer.description';
          if (diag.suspension.startsAt || diag.suspension.endsAt) {
            view.suspensionPeriod = {
              startsAt: diag.suspension.startsAt,
              endsAt: diag.suspension.endsAt,
            };
          }
        } else {
          view.titleKey = 'internet.diagnose.outcomes.suspendedProvider.title';
          view.descriptionKey = 'internet.diagnose.outcomes.suspendedProvider.description';
        }
        return view;

      case 'outage':
        view.titleKey = 'internet.diagnose.outcomes.outage.title';
        if (diag.outage.since) {
          view.metaLines.push({
            key: 'internet.diagnose.outcomes.outage.since',
            params: { date: this.formatDateTime(diag.outage.since) },
          });
        }
        view.outageBox = {
          subject: diag.outage.subject,
          message: diag.outage.message,
        };
        return view;

      case 'cancelled':
        view.titleKey = 'internet.diagnose.outcomes.cancelled.title';
        view.descriptionKey = 'internet.diagnose.outcomes.cancelled.description';
        return view;
    }
  }

  private buildDiagnoseTicketDescription(diag: CustomerPortalIspDiagnose): string {
    switch (diag.outcome) {
      case 'normal':
        return this.i18n.t('internet.diagnose.ticketDescription.normal');
      case 'suspended':
        return this.i18n.t('internet.diagnose.ticketDescription.suspendedProvider');
      default:
        return this.i18n.t('internet.diagnose.ticketDescription.offline');
    }
  }

  formatCurrency(value: number, currency?: string | null): string {
    return this.i18n.formatCurrency(value, currency || 'BRL');
  }

  isInvoicePayable(invoice: CustomerPortalIspInvoice): boolean {
    return invoice.status === 'open' || invoice.status === 'overdue';
  }

  getUsageState(uuid: string): SubscriptionUsageState {
    return (
      this.usageState()[uuid] ?? {
        open: false,
        loaded: false,
        loading: false,
        error: null,
        granularity: 'month',
        selectedMonth: '',
        availableMonths: [],
        data: null,
      }
    );
  }

  toggleUsage(uuid: string): void {
    const current = this.getUsageState(uuid);
    const nextOpen = !current.open;
    this.usageState.update((prev) => ({
      ...prev,
      [uuid]: { ...current, open: nextOpen },
    }));
    if (nextOpen && !current.loaded && !current.loading) {
      void this.loadUsage(uuid);
    }
  }

  setUsageGranularity(uuid: string, granularity: CustomerPortalIspUsageGranularity): void {
    const current = this.getUsageState(uuid);
    if (current.granularity === granularity && current.loaded && !current.error) return;
    const month =
      granularity === 'day'
        ? current.selectedMonth || current.availableMonths.at(-1) || this.currentUtcMonth()
        : current.selectedMonth;
    this.usageState.update((prev) => ({
      ...prev,
      [uuid]: { ...current, granularity, selectedMonth: month },
    }));
    void this.loadUsage(uuid, granularity, granularity === 'day' ? month : undefined);
  }

  selectUsageMonth(uuid: string, month: string): void {
    const current = this.getUsageState(uuid);
    this.usageState.update((prev) => ({
      ...prev,
      [uuid]: { ...current, granularity: 'day', selectedMonth: month },
    }));
    void this.loadUsage(uuid, 'day', month);
  }

  retryUsage(uuid: string): void {
    const current = this.getUsageState(uuid);
    const month = current.granularity === 'day' ? current.selectedMonth || undefined : undefined;
    void this.loadUsage(uuid, current.granularity, month);
  }

  private async loadUsage(
    uuid: string,
    granularity?: CustomerPortalIspUsageGranularity,
    month?: string,
  ): Promise<void> {
    const current = this.getUsageState(uuid);
    const targetGranularity = granularity ?? current.granularity;
    const targetMonth = targetGranularity === 'day' ? month ?? (current.selectedMonth || undefined) : undefined;
    this.usageState.update((prev) => ({
      ...prev,
      [uuid]: {
        ...current,
        open: true,
        granularity: targetGranularity,
        loading: true,
        error: null,
      },
    }));
    try {
      const result = await this.internetService.usage(uuid, targetGranularity, targetMonth);
      const latest = this.getUsageState(uuid);
      const monthsFromPoints =
        result.granularity === 'month' && result.points.length > 0
          ? result.points.map((p) => p.period)
          : latest.availableMonths.length > 0
            ? latest.availableMonths
            : this.recentUtcMonths();
      const selectedMonth =
        result.month ?? (latest.selectedMonth || monthsFromPoints.at(-1) || this.currentUtcMonth());
      this.usageState.update((prev) => ({
        ...prev,
        [uuid]: {
          ...latest,
          loaded: true,
          loading: false,
          error: null,
          granularity: result.granularity,
          selectedMonth,
          availableMonths: monthsFromPoints,
          data: result,
        },
      }));
    } catch (err) {
      const latest = this.getUsageState(uuid);
      this.usageState.update((prev) => ({
        ...prev,
        [uuid]: {
          ...latest,
          loading: false,
          error: mapIspPortalErrorKey(err, 'internet.usage.error'),
        },
      }));
    }
  }

  private currentUtcMonth(): string {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  private recentUtcMonths(): string[] {
    const now = new Date();
    const months: string[] = [];
    for (let offset = 11; offset >= 0; offset--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
      months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return months;
  }

  getInvoicesState(uuid: string): SubscriptionInvoicesState {
    return (
      this.invoicesState()[uuid] ?? {
        open: false,
        loaded: false,
        loading: false,
        loadingMore: false,
        error: null,
        items: [],
        total: 0,
      }
    );
  }

  toggleInvoices(uuid: string): void {
    const current = this.getInvoicesState(uuid);
    const nextOpen = !current.open;
    this.invoicesState.update((prev) => ({
      ...prev,
      [uuid]: { ...current, open: nextOpen },
    }));
    if (nextOpen && !current.loaded && !current.loading) {
      void this.loadInvoices(uuid, 0, false);
    }
  }

  openInvoicesSection(uuid: string): void {
    const current = this.getInvoicesState(uuid);
    this.invoicesState.update((prev) => ({
      ...prev,
      [uuid]: { ...current, open: true },
    }));
    if (!current.loaded && !current.loading) {
      void this.loadInvoices(uuid, 0, false);
    }
  }

  async loadInvoices(uuid: string, offset = 0, append = false): Promise<void> {
    const current = this.getInvoicesState(uuid);
    this.invoicesState.update((prev) => ({
      ...prev,
      [uuid]: {
        ...current,
        open: true,
        loading: !append,
        loadingMore: append,
        error: null,
      },
    }));
    try {
      const response = await this.api.get<ApiEnvelope<CustomerPortalIspInvoicePage>>(
        `customer-portal/isp/subscriptions/${uuid}/invoices?limit=${this.invoicePageLimit}&offset=${offset}`,
      );
      const nextItems = Array.isArray(response.data?.items) ? response.data.items : [];
      const total = typeof response.data?.total === 'number' ? response.data.total : nextItems.length;
      const latest = this.getInvoicesState(uuid);
      this.invoicesState.update((prev) => ({
        ...prev,
        [uuid]: {
          ...latest,
          loaded: true,
          loading: false,
          loadingMore: false,
          error: null,
          items: append ? [...latest.items, ...nextItems] : nextItems,
          total,
        },
      }));
    } catch (err) {
      const latest = this.getInvoicesState(uuid);
      this.invoicesState.update((prev) => ({
        ...prev,
        [uuid]: {
          ...latest,
          loading: false,
          loadingMore: false,
          error: mapIspPortalErrorKey(err, 'internet.invoicesLoadError'),
        },
      }));
    }
  }

  async loadMoreInvoices(uuid: string): Promise<void> {
    const current = this.getInvoicesState(uuid);
    if (current.loading || current.loadingMore) return;
    await this.loadInvoices(uuid, current.items.length, true);
  }

  async reissueInvoice(subscriptionUUID: string, paymentUUID: string): Promise<void> {
    this.reissuingPayment.set(paymentUUID);
    try {
      await this.api.post<ApiEnvelope<unknown>>(
        `customer-portal/financial/boletos/${encodeURIComponent(paymentUUID)}/second-copy`,
        {},
      );
      this.snackBar.open(this.i18n.t('internet.invoiceReissued'), this.i18n.t('common.ok'), {
        duration: 6000,
      });
      await this.loadInvoices(subscriptionUUID, 0, false);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      this.snackBar.open(
        this.i18n.t(
          status === 409 ? 'internet.invoiceReissueUnavailable' : 'internet.invoiceReissueFailed',
        ),
        this.i18n.t('common.ok'),
        { duration: 6000 },
      );
    } finally {
      this.reissuingPayment.set(null);
    }
  }

  async copyToClipboard(text: string, labelKey: string): Promise<void> {
    const label = this.i18n.t(labelKey);
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        document.body.removeChild(textarea);
      }
    }
    if (copied) {
      this.snackBar.open(this.i18n.t('internet.invoiceCopied', { label }), undefined, {
        duration: 3000,
      });
    } else {
      this.snackBar.open(this.i18n.t('internet.invoiceCopyFailed', { label }), this.i18n.t('common.ok'), {
        duration: 5000,
      });
    }
  }

  async openChangePlan(sub: CustomerPortalIspSubscription): Promise<void> {
    this.changePlanSub.set(sub);
    this.changePlanNotes.set('');
    this.selectedPlanUUID.set('');
    this.loadingPlans.set(true);
    try {
      const response = await this.api.get<ApiEnvelope<{ items: CustomerPortalIspPlan[] }>>(
        `customer-portal/isp/subscriptions/${sub.subscriptionUUID}/eligible-plans`,
      );
      const items = response.data?.items ?? [];
      this.eligiblePlans.set(items);
      this.selectedPlanUUID.set(items[0]?.planUUID ?? '');
    } catch {
      this.eligiblePlans.set([]);
      this.selectedPlanUUID.set('');
    } finally {
      this.loadingPlans.set(false);
    }
  }

  async submitChangePlan(): Promise<void> {
    const sub = this.changePlanSub();
    const planUUID = this.selectedPlanUUID();
    if (!sub || !planUUID || this.eligiblePlans().length === 0) return;
    this.changingPlan.set(true);
    try {
      const response = await this.api.post<
        ApiEnvelope<{ item: CustomerPortalIspChangePlanResult }>
      >(`customer-portal/isp/subscriptions/${sub.subscriptionUUID}/change-plan`, {
        planUUID,
        notes: this.changePlanNotes(),
      });
      const pendingName = response.data?.item?.pendingPlanName;
      if (pendingName) {
        this.changePlanSuccess.set(
          this.i18n.t('internet.changePlanSuccessWithPlan', { planName: pendingName }),
        );
        this.subscriptions.update((list) =>
          list.map((item) =>
            item.subscriptionUUID === sub.subscriptionUUID
              ? {
                  ...item,
                  pendingPlanUUID: response.data?.item?.pendingPlanUUID,
                  pendingPlanName: pendingName,
                  pendingPlanDate: response.data?.item?.pendingPlanDate,
                }
              : item,
          ),
        );
      } else {
        this.changePlanSuccess.set(this.i18n.t('internet.changePlanSuccess'));
      }
      this.closeDialogs();
      await this.load();
    } catch {
      this.error.set(true);
    } finally {
      this.changingPlan.set(false);
    }
  }

  openCancel(sub: CustomerPortalIspSubscription): void {
    this.cancelSub.set(sub);
    this.cancelReason.set('');
  }

  async submitCancel(): Promise<void> {
    const sub = this.cancelSub();
    if (!sub) return;
    this.cancelling.set(true);
    try {
      const response = await this.api.post<ApiEnvelope<{ item: CustomerPortalIspCancelResult }>>(
        `customer-portal/isp/subscriptions/${sub.subscriptionUUID}/cancel`,
        { reason: this.cancelReason() || this.i18n.t('internet.cancelReasonDefault') },
      );
      if (response.data?.item) {
        this.cancelResult.set(response.data.item);
      }
      this.closeDialogs();
      await this.load();
    } catch {
      this.error.set(true);
    } finally {
      this.cancelling.set(false);
    }
  }

  async openDetails(sub: CustomerPortalIspSubscription): Promise<void> {
    this.closeDialogs();
    this.detailTarget.set(sub);
    this.detailItem.set(null);
    this.detailError.set(false);
    this.loadingDetail.set(true);
    try {
      const response = await this.api.get<
        ApiEnvelope<{ item: CustomerPortalIspSubscriptionDetail }>
      >(`customer-portal/isp/subscriptions/${sub.subscriptionUUID}`);
      if (response.data?.item) {
        this.detailItem.set(response.data.item);
      } else {
        this.detailError.set(true);
      }
    } catch {
      this.detailError.set(true);
    } finally {
      this.loadingDetail.set(false);
    }
  }

  formatFullAddress(detail: CustomerPortalIspSubscriptionDetail): string {
    const addr = detail.installationAddress;
    const street = detail.addressStreet ?? addr?.street ?? null;
    const number = detail.addressNumber ?? addr?.number ?? null;
    const complement = detail.addressComplement ?? addr?.complement ?? null;
    const district = detail.addressDistrict ?? addr?.district ?? null;
    const city = detail.addressCity ?? addr?.city ?? null;
    const state = detail.addressState ?? addr?.state ?? null;
    const zip = detail.addressZip ?? addr?.zip ?? null;

    const line1 = [street, number, complement].filter(Boolean).join(', ');
    const cityState = [city, state].filter(Boolean).join(' - ');
    const line2 = [district, cityState, zip].filter(Boolean).join(', ');
    const full = [line1, line2].filter(Boolean).join(' — ');
    return full || '—';
  }

  getSpeedTestState(uuid: string): SubscriptionSpeedTestState {
    return (
      this.speedTestState()[uuid] ?? {
        phase: 'idle',
        progressPercent: 0,
        running: false,
        errorKey: null,
        lastResult: null,
        historyLoading: false,
        historyError: false,
        history: [],
        planDownloadKbps: null,
        planUploadKbps: null,
      }
    );
  }

  speedTestPhaseKey(phase: SpeedTestPhase): string {
    switch (phase) {
      case 'ping':
        return 'internet.speedTest.phase.ping';
      case 'download':
        return 'internet.speedTest.phase.download';
      case 'upload':
        return 'internet.speedTest.phase.upload';
      case 'saving':
        return 'internet.speedTest.phase.saving';
      default:
        return 'internet.speedTest.phase.running';
    }
  }

  async loadSpeedTests(uuid: string): Promise<void> {
    this.patchSpeedTestState(uuid, { historyLoading: true, historyError: false });
    try {
      const history = await this.internetService.listSpeedTests(uuid);
      this.patchSpeedTestState(uuid, {
        historyLoading: false,
        historyError: false,
        history: history.items,
        planDownloadKbps: history.downloadKbps,
        planUploadKbps: history.uploadKbps,
      });
    } catch {
      this.patchSpeedTestState(uuid, {
        historyLoading: false,
        historyError: true,
      });
    }
  }

  async startSpeedTest(sub: CustomerPortalIspSubscription): Promise<void> {
    if (!this.canManageRequests()) {
      return;
    }
    const uuid = sub.subscriptionUUID;
    if (this.speedTestControllers.has(uuid)) {
      return;
    }

    const controller = new AbortController();
    this.speedTestControllers.set(uuid, controller);
    this.patchSpeedTestState(uuid, {
      running: true,
      phase: 'ping',
      progressPercent: 5,
      errorKey: null,
    });

    const testStart = performance.now();

    try {
      const pingSamples: number[] = [];
      for (let i = 0; i < SPEED_TEST_PING_COUNT; i++) {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const pingStart = performance.now();
        await this.runWithPhaseTimeout(
          controller.signal,
          SPEED_TEST_PHASE_TIMEOUT_MS,
          (signal) => this.internetService.speedTestPing(uuid, signal),
        );
        pingSamples.push(Math.max(0, performance.now() - pingStart));
        const pct = 5 + Math.round(((i + 1) / SPEED_TEST_PING_COUNT) * 20);
        this.patchSpeedTestState(uuid, { progressPercent: pct });
      }
      const { latencyMs, jitterMs } = calculatePingMetrics(pingSamples);

      this.patchSpeedTestState(uuid, { phase: 'download', progressPercent: 30 });
      const dlStart = performance.now();
      const dlResult = await this.runWithPhaseTimeout(
        controller.signal,
        SPEED_TEST_PHASE_TIMEOUT_MS,
        (signal) =>
          this.internetService.speedTestDownload(
            uuid,
            SPEED_TEST_DOWNLOAD_BYTES,
            signal,
            (loaded, total) => {
              if (total > 0) {
                const ratio = Math.min(1, loaded / total);
                this.patchSpeedTestState(uuid, {
                  progressPercent: 30 + Math.round(ratio * 35),
                });
              }
            },
          ),
      );
      const dlDurationMs = Math.max(1, performance.now() - dlStart);
      const downloadMbps = calculateMbps(dlResult.bytes, dlDurationMs);

      this.patchSpeedTestState(uuid, { phase: 'upload', progressPercent: 68 });
      const uploadBlob = buildSpeedTestUploadBlob(SPEED_TEST_UPLOAD_BYTES);
      const ulStart = performance.now();
      const ulResult = await this.runWithPhaseTimeout(
        controller.signal,
        SPEED_TEST_PHASE_TIMEOUT_MS,
        (signal) => this.internetService.speedTestUpload(uuid, uploadBlob, signal),
      );
      const ulDurationMs = Math.max(1, performance.now() - ulStart);
      const uploadBytes =
        ulResult.bytesReceived > 0 ? ulResult.bytesReceived : uploadBlob.size;
      const uploadMbps = calculateMbps(uploadBytes, ulDurationMs);

      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      this.patchSpeedTestState(uuid, { phase: 'saving', progressPercent: 92 });
      const durationMs = Math.max(1, Math.round(performance.now() - testStart));
      const userAgent =
        typeof navigator !== 'undefined' && navigator.userAgent
          ? navigator.userAgent.slice(0, 160)
          : undefined;

      const created = await this.runWithPhaseTimeout(
        controller.signal,
        SPEED_TEST_PHASE_TIMEOUT_MS,
        (signal) =>
          this.internetService.createSpeedTest(
            uuid,
            {
              latencyMs,
              jitterMs,
              downloadMbps,
              uploadMbps,
              downloadBytes: dlResult.bytes,
              uploadBytes,
              durationMs,
              userAgent,
            },
            signal,
          ),
      );

      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      this.patchSpeedTestState(uuid, {
        running: false,
        phase: 'done',
        progressPercent: 100,
        errorKey: null,
        lastResult: created,
      });
      await this.loadSpeedTests(uuid);
    } catch (err) {
      if (controller.signal.aborted && !(err instanceof SpeedTestTimeoutError)) {
        this.patchSpeedTestState(uuid, {
          running: false,
          phase: 'cancelled',
          progressPercent: 0,
          errorKey: null,
        });
      } else {
        this.patchSpeedTestState(uuid, {
          running: false,
          phase: 'error',
          progressPercent: 0,
          errorKey: mapSpeedTestErrorKey(err),
        });
      }
    } finally {
      this.speedTestControllers.delete(uuid);
    }
  }

  cancelSpeedTest(uuid: string): void {
    const controller = this.speedTestControllers.get(uuid);
    if (controller) {
      controller.abort();
    }
    this.patchSpeedTestState(uuid, {
      running: false,
      phase: 'cancelled',
      progressPercent: 0,
      errorKey: null,
    });
  }

  private abortAllSpeedTests(): void {
    for (const controller of this.speedTestControllers.values()) {
      controller.abort();
    }
    this.speedTestControllers.clear();
  }

  private async runWithPhaseTimeout<T>(
    parentSignal: AbortSignal,
    timeoutMs: number,
    fn: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (parentSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const phaseController = new AbortController();
    let timedOut = false;
    const onParentAbort = () => phaseController.abort();
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      phaseController.abort();
    }, timeoutMs);
    try {
      return await fn(phaseController.signal);
    } catch (err) {
      if (timedOut) {
        throw new SpeedTestTimeoutError();
      }
      throw err;
    } finally {
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }

  private patchSpeedTestState(
    uuid: string,
    patch: Partial<SubscriptionSpeedTestState>,
  ): void {
    this.speedTestState.update((prev) => ({
      ...prev,
      [uuid]: {
        ...this.getSpeedTestState(uuid),
        ...patch,
      },
    }));
  }

  closeDialogs(): void {
    this.changePlanSub.set(null);
    this.cancelSub.set(null);
    this.suspendSub.set(null);
    this.endSuspensionTarget.set(null);
    this.detailTarget.set(null);
    this.detailItem.set(null);
    this.detailError.set(false);
    this.loadingDetail.set(false);
    this.diagnoseTarget.set(null);
    this.diagnoseResult.set(null);
    this.diagnoseError.set(null);
    this.diagnosing.set(false);
    this.actionErrorKey.set(null);
  }
}
