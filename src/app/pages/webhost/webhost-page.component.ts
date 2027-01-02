import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTabsModule } from '@angular/material/tabs';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ApiError, ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';

export type WebhostFailureReason =
  | 'password_rejected'
  | 'already_exists'
  | 'limit_reached'
  | 'invalid_input'
  | 'server_unavailable'
  | 'unknown';

export type WebhostHost = {
  HwhUUID: string;
  HwhName: string;
  Domain: string;
  HwhUsername: string;
  HwhStatus: string;
  HwhProvisionStatus: string;
  PlanName: string;
  DiskQuotaMb: number;
  BandwidthQuotaMb: number;
  EmailAccountsMax: number;
  DatabasesMax: number;
  EmailsCount: number;
  DatabasesCount: number;
  ServerIp: string | null;
  Nameservers: string[] | null;
  CanEmails: number;
  CanDatabases: number;
  CanDns: number;
  HwhRevision: string;
  CreatedAt: string;
};

export type WebhostEmail = {
  HweUUID: string;
  HweLocalPart: string;
  Email: string;
  HweQuotaMb: number | null;
  HweStatus: string;
  HweProvisionStatus: string;
  ProvisionReason?: WebhostFailureReason;
  CreatedAt: string;
};

export type WebhostDatabase = {
  HwdUUID: string;
  HwdName: string;
  HwdStatus: string;
  HwdProvisionStatus: string;
  ProvisionReason?: WebhostFailureReason;
  CreatedAt: string;
};

export type WebhostDatabaseUser = {
  HduUUID: string;
  HduName: string;
  HduStatus: string;
  HduProvisionStatus: string;
  ProvisionReason?: WebhostFailureReason;
  CreatedAt: string;
};

export type WebhostDatabaseGrant = {
  HdgUUID: string;
  DatabaseUUID: string;
  DatabaseName: string;
  UserUUID: string;
  UserName: string;
  Privileges: string[];
  HdgStatus: string;
  HdgProvisionStatus: string;
  ProvisionReason?: WebhostFailureReason;
};

export type WebhostDatabaseData = {
  databases: WebhostDatabase[];
  users: WebhostDatabaseUser[];
  grants: WebhostDatabaseGrant[];
};

export type WebhostDnsRecord = {
  HwzUUID: string;
  HwzName: string;
  HwzType: string;
  HwzValue: string;
  HwzPriority: number | null;
  HwzWeight: number | null;
  HwzPort: number | null;
  HwzTtl: number;
  HwzManaged: number;
  HwzStatus: string;
  HwzProvisionStatus: string;
  ProvisionReason?: WebhostFailureReason;
  CreatedAt: string;
};

export type WebhostConnectionProfile = {
  hostUuid: string;
  domain: string;
  mode: 'server' | 'alias';
  aliasStatus: 'disabled' | 'active';
  serviceDomain: string | null;
  username: string | null;
  incoming: {
    imap: { host: string | null; port: number; security: string };
    pop3: { host: string | null; port: number; security: string };
  };
  outgoing: {
    smtp: { host: string | null; port: number; security: string };
    smtpFallback: { host: string | null; port: number; security: string };
    auth: string;
  };
  webmailUrl: string | null;
  site: { domain: string; temporaryUrl: string | null };
  files: { protocol: string | null; host: string | null; port: number | null; available: boolean };
  limits: { mailboxQuotaMb: number | null; maxMailboxes: number | null };
};

type DnsMode = 'M1' | 'M2' | 'M3';
type DnsPartialScope = 'site' | 'email';
type ExpectedDnsRecord = {
  key: string;
  service: 'site' | 'email' | 'delegation';
  type: string;
  name: string;
  fqdn: string;
  value: string | null;
  status: 'ready' | 'pending_value';
  ttl: number;
  priority?: number;
  required: boolean;
  notes: string[];
};
type DnsSetup = {
  mode: DnsMode;
  partialScope: DnsPartialScope | null;
  modesAvailable: DnsMode[];
  detection: {
    status: 'pending' | 'detected' | 'unknown' | 'failed';
    providerKey: string | null;
    nameservers: string[];
    soaMname: string | null;
    domainConnect: boolean;
    checkedAt: string | null;
    requestedAt: string | null;
    errorCode: string | null;
  } | null;
  provider: { key: string; apexCname: 'yes' | 'no' | 'unverified'; verified: boolean; proxyWarning: boolean } | null;
  expectedRecords: ExpectedDnsRecord[];
  revision: string;
};

type HostsResponse = {
  items: WebhostHost[];
};

type EmailsResponse = {
  items: WebhostEmail[];
};

type DnsResponse = {
  items: WebhostDnsRecord[];
};

/** While an operation is in flight the lists refresh by themselves, for at most this long. */
const REFRESH_INTERVAL_MS = 5000;
const REFRESH_MAX_ROUNDS = 36;

@Component({
  selector: 'mcp-webhost-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatTabsModule,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1>{{ 'webhost.title' | transloco }}</h1>
          <p>{{ 'webhost.description' | transloco }}</p>
        </div>
      </header>

      @if (actionStatus()) {
        <div class="action-banner card" [class.success]="actionStatus() === 'success'" [class.error]="actionStatus() === 'error'">
          <span>{{ actionMessage() }}</span>
        </div>
      }

      @if (error()) {
        <p class="card" role="alert">{{ 'webhost.error' | transloco }}</p>
      }
      @if (loading()) {
        <p role="status">{{ 'webhost.loading' | transloco }}</p>
      } @else if (!error() && hosts().length === 0) {
        <p class="card">{{ 'webhost.empty' | transloco }}</p>
      }

      @if (hosts().length > 0) {
        <div class="hosts-grid">
          @for (host of hosts(); track host.HwhUUID) {
            <article
              class="card host-card"
              [class.selected]="selectedHost()?.HwhUUID === host.HwhUUID"
              (click)="selectHost(host)"
            >
              <div class="host-header">
                <span class="icon-badge">
                  <mat-icon>language</mat-icon>
                </span>
                <div class="host-titles">
                  <h2>{{ host.Domain }}</h2>
                  <small>{{ host.HwhName }} · {{ host.PlanName }}</small>
                </div>
              </div>
              <div class="host-status">
                <span class="badge" [class.badge-active]="stateKey(host.HwhStatus, host.HwhProvisionStatus) === 'webhost.state.active'" [class.badge-pending]="isInFlight(host.HwhProvisionStatus)" [class.badge-failed]="host.HwhProvisionStatus === 'failed'">{{ stateKey(host.HwhStatus, host.HwhProvisionStatus) | transloco }}</span>
              </div>
            </article>
          }
        </div>

        @if (selectedHost(); as current) {
          <section class="host-details">
            <mat-tab-group animationDuration="0ms" [selectedIndex]="selectedTabIndex()" (selectedIndexChange)="onTabChange($event, current)">
              <!-- Aba: Visão Geral -->
              <mat-tab [label]="'webhost.tab.overview' | transloco">
                <div class="tab-content">
                  <div class="specs-grid">
                    <div class="spec-item">
                      <span class="spec-label">{{ 'webhost.specs.domain' | transloco }}</span>
                      <strong class="spec-value">{{ current.Domain }}</strong>
                    </div>
                    <div class="spec-item">
                      <span class="spec-label">{{ 'webhost.specs.plan' | transloco }}</span>
                      <strong class="spec-value">{{ current.PlanName }}</strong>
                    </div>
                    <div class="spec-item">
                      <span class="spec-label">{{ 'webhost.specs.disk' | transloco }}</span>
                      <strong class="spec-value">{{ current.DiskQuotaMb }} MB</strong>
                    </div>
                    <div class="spec-item">
                      <span class="spec-label">{{ 'webhost.specs.bandwidth' | transloco }}</span>
                      <strong class="spec-value">{{ current.BandwidthQuotaMb }} MB</strong>
                    </div>
                    @if (current.ServerIp) {
                      <div class="spec-item">
                        <span class="spec-label">{{ 'webhost.specs.serverIp' | transloco }}</span>
                        <strong class="spec-value">{{ current.ServerIp }}</strong>
                      </div>
                    }
                    @if (current.Nameservers && current.Nameservers.length > 0) {
                      <div class="spec-item full-width">
                        <span class="spec-label">{{ 'webhost.specs.nameservers' | transloco }}</span>
                        <strong class="spec-value">{{ current.Nameservers.join(', ') }}</strong>
                      </div>
                    }
                  </div>
                </div>
              </mat-tab>

              <!-- Aba: Configurar e-mail -->
              <mat-tab [label]="'webhost.tab.configure' | transloco">
                <div class="tab-content">
                  @if (profileLoading()) {
                    <p role="status">{{ 'webhost.connection.loading' | transloco }}</p>
                  } @else if (profileError()) {
                    <p class="card" role="alert">{{ 'webhost.connection.error' | transloco }}</p>
                  } @else if (profileVisible() && connectionProfile(); as profile) {
                    @if (isValidConnectionProfile(profile)) {
                    <div class="connection-header">
                      <div>
                        <h3>{{ 'webhost.connection.title' | transloco }}</h3>
                        <p>{{ 'webhost.connection.description' | transloco }}</p>
                      </div>
                      <span class="badge" [class.badge-active]="profile.aliasStatus === 'active'">
                        {{ profile.mode === 'alias' ? ('webhost.connection.aliasMode' | transloco) : ('webhost.connection.serverMode' | transloco) }}
                      </span>
                    </div>

                    <div class="connection-grid">
                      <div class="card connection-section">
                        <h4>{{ 'webhost.connection.incoming' | transloco }}</h4>
                        <div class="connection-row">
                          <span>{{ 'webhost.connection.imap' | transloco }}</span>
                          <strong>{{ connectionDisplay(connectionImap(profile)) | transloco }}</strong>
                          <button mat-icon-button (click)="copyValue(connectionImap(profile)?.host ?? null)" [disabled]="!connectionImap(profile)?.host" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button>
                          <button mat-icon-button (click)="copyValue(connectionValue(connectionImap(profile)))" [disabled]="!connectionImap(profile)?.host" [title]="'webhost.connection.copyAll' | transloco"><mat-icon>content_copy</mat-icon></button>
                        </div>
                        <div class="connection-row">
                          <span>{{ 'webhost.connection.pop3' | transloco }}</span>
                          <strong>{{ connectionDisplay(connectionPop3(profile)) | transloco }}</strong>
                          <button mat-icon-button (click)="copyValue(connectionPop3(profile)?.host ?? null)" [disabled]="!connectionPop3(profile)?.host" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button>
                          <button mat-icon-button (click)="copyValue(connectionValue(connectionPop3(profile)))" [disabled]="!connectionPop3(profile)?.host" [title]="'webhost.connection.copyAll' | transloco"><mat-icon>content_copy</mat-icon></button>
                        </div>
                      </div>
                      <div class="card connection-section">
                        <h4>{{ 'webhost.connection.outgoing' | transloco }}</h4>
                        <div class="connection-row">
                          <span>{{ 'webhost.connection.smtp' | transloco }}</span>
                          <strong>{{ connectionDisplay(profile.outgoing?.smtp) | transloco }}</strong>
                          <button mat-icon-button (click)="copyValue(profile.outgoing?.smtp?.host ?? null)" [disabled]="!profile.outgoing?.smtp?.host" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button>
                          <button mat-icon-button (click)="copyValue(connectionValue(profile.outgoing?.smtp))" [disabled]="!profile.outgoing?.smtp?.host" [title]="'webhost.connection.copyAll' | transloco"><mat-icon>content_copy</mat-icon></button>
                        </div>
                        <div class="connection-row">
                          <span>{{ 'webhost.connection.smtpFallback' | transloco }}</span>
                          <strong>{{ connectionDisplay(profile.outgoing?.smtpFallback) | transloco }}</strong>
                          <button mat-icon-button (click)="copyValue(profile.outgoing?.smtpFallback?.host ?? null)" [disabled]="!profile.outgoing?.smtpFallback?.host" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button>
                          <button mat-icon-button (click)="copyValue(connectionValue(profile.outgoing?.smtpFallback))" [disabled]="!profile.outgoing?.smtpFallback?.host" [title]="'webhost.connection.copyAll' | transloco"><mat-icon>content_copy</mat-icon></button>
                        </div>
                      </div>
                    </div>

                    <div class="card connection-section connection-details">
                      <div class="connection-row"><span>{{ 'webhost.connection.username' | transloco }}</span><strong>{{ (profile.username || 'webhost.connection.fullAddress') | transloco }}</strong><button mat-icon-button (click)="copyValue(profile.username)" [disabled]="!profile.username" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button></div>
                      <div class="connection-row"><span>{{ 'webhost.connection.webmail' | transloco }}</span><strong>{{ profile.webmailUrl || ('webhost.connection.notConfigured' | transloco) }}</strong><button mat-icon-button (click)="copyValue(profile.webmailUrl)" [disabled]="!profile.webmailUrl" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button></div>
                      <div class="connection-row"><span>{{ 'webhost.connection.site' | transloco }}</span><strong>{{ profile.site?.domain || profile.domain }}</strong><button mat-icon-button (click)="copyValue(profile.site?.domain || profile.domain)" [title]="'webhost.connection.copy' | transloco"><mat-icon>content_copy</mat-icon></button></div>
                    </div>

                    <div class="card gmail-notice">
                      <h4>{{ 'webhost.connection.gmail.title' | transloco }}</h4>
                      <p>{{ 'webhost.connection.gmail.text' | transloco }}</p>
                    </div>
                    <div class="guides">
                      <h4>{{ 'webhost.connection.guides' | transloco }}</h4>
                      @for (guide of connectionGuideKeys; track guide) {
                        <details class="card guide"><summary>{{ ('webhost.connection.guide.' + guide + '.title') | transloco }}</summary><p>{{ ('webhost.connection.guide.' + guide + '.text') | transloco }}</p></details>
                      }
                    </div>
                    }
                  }
                </div>
              </mat-tab>

              <!-- Aba: E-mails -->
              @if (current.CanEmails) {
                <mat-tab [label]="'webhost.tab.emails' | transloco">
                  <div class="tab-content">
                    <div class="tab-actions-bar">
                      <button mat-flat-button color="primary" (click)="toggleCreateEmail()">
                        <mat-icon>add</mat-icon> {{ 'webhost.emails.createBtn' | transloco }}
                      </button>
                    </div>

                    @if (showCreateEmail()) {
                      <div class="card inline-form">
                        <div class="form-row">
                          <div class="form-group">
                            <label>{{ 'webhost.emails.localPart' | transloco }}</label>
                            <div class="input-suffix">
                              <input [(ngModel)]="emailLocalPart" placeholder="contato" />
                              <span class="suffix-label">&#64;{{ current.Domain }}</span>
                            </div>
                          </div>
                          <div class="form-group">
                            <label>{{ 'webhost.emails.quota' | transloco }}</label>
                            <input type="number" [(ngModel)]="emailQuotaMb" placeholder="500" />
                          </div>
                          <div class="form-group">
                            <label>{{ 'webhost.emails.password' | transloco }}</label>
                            <input type="password" [(ngModel)]="emailPassword" />
                          </div>
                        </div>
                        <div class="form-actions">
                          <button mat-flat-button color="primary" [disabled]="actionLoading() || !emailLocalPart() || emailPassword().trim().length < 8" (click)="createEmail(current)">
                            {{ 'webhost.emails.createSubmit' | transloco }}
                          </button>
                          <button mat-button (click)="toggleCreateEmail()">{{ 'webhost.emails.cancel' | transloco }}</button>
                        </div>
                      </div>
                    }

                    @if (loadingSub()) {
                      <p role="status">{{ 'webhost.loading' | transloco }}</p>
                    } @else if (emails().length === 0) {
                      <p class="card">{{ 'webhost.emails.empty' | transloco }}</p>
                    } @else {
                      <div class="resource-list">
                        @for (mail of emails(); track mail.HweUUID) {
                          <div class="card resource-item">
                            <div class="resource-main">
                              <mat-icon class="resource-icon">mail</mat-icon>
                              <div>
                                <strong>{{ mail.Email }}</strong>
                                <small>{{ 'webhost.emails.quotaLabel' | transloco }}: {{ mail.HweQuotaMb ? mail.HweQuotaMb + ' MB' : ('webhost.quotaUnlimited' | transloco) }}</small>
                                @if (mail.HweProvisionStatus === 'failed') {
                                  <small class="failure-reason">{{ reasonKey(mail.ProvisionReason) | transloco }}</small>
                                }
                              </div>
                            </div>
                            <div class="resource-actions">
                              <span class="badge" [class.badge-active]="stateKey(mail.HweStatus, mail.HweProvisionStatus) === 'webhost.state.active'" [class.badge-pending]="isInFlight(mail.HweProvisionStatus)" [class.badge-failed]="mail.HweProvisionStatus === 'failed'">{{ stateKey(mail.HweStatus, mail.HweProvisionStatus) | transloco }}</span>
                              @if (mail.HweProvisionStatus === 'failed') {
                                <button mat-stroked-button (click)="openPasswordModal(mail)">
                                  <mat-icon>refresh</mat-icon> {{ 'webhost.retry.button' | transloco }}
                                </button>
                              }
                              <button mat-stroked-button (click)="openConnectionProfile(current, mail.Email, $event)">{{ 'webhost.emails.configure' | transloco }}</button>
                              <button mat-icon-button (click)="openQuotaModal(mail)" [title]="'webhost.emails.updateQuota' | transloco">
                                <mat-icon>data_usage</mat-icon>
                              </button>
                              <button mat-icon-button (click)="openPasswordModal(mail)" [title]="'webhost.emails.resetPassword' | transloco">
                                <mat-icon>vpn_key</mat-icon>
                              </button>
                              <button mat-icon-button color="warn" (click)="deleteEmail(current, mail)" [title]="'webhost.emails.delete' | transloco">
                                <mat-icon>delete</mat-icon>
                              </button>
                            </div>
                          </div>

                          @if (editingQuotaEmailUUID() === mail.HweUUID) {
                            <div class="card inline-form edit-subcard">
                              <div class="form-row">
                                <div class="form-group">
                                  <label>{{ 'webhost.emails.newQuota' | transloco }}</label>
                                  <input type="number" [(ngModel)]="editQuotaValue" />
                                </div>
                              </div>
                              <div class="form-actions">
                                <button mat-flat-button color="primary" [disabled]="actionLoading()" (click)="saveEmailQuota(current, mail.HweUUID)">
                                  {{ 'webhost.emails.saveQuota' | transloco }}
                                </button>
                                <button mat-button (click)="cancelEditQuota()">{{ 'webhost.emails.cancel' | transloco }}</button>
                              </div>
                            </div>
                          }

                          @if (resettingPasswordEmailUUID() === mail.HweUUID) {
                            <div class="card inline-form edit-subcard">
                              <div class="form-row">
                                <div class="form-group">
                                  <label>{{ 'webhost.emails.newPassword' | transloco }}</label>
                                  <input type="password" [(ngModel)]="resetPasswordValue" />
                                  @if (mail.HweProvisionStatus === 'failed') {
                                    <small>{{ 'webhost.retry.mailboxHint' | transloco }}</small>
                                  }
                                </div>
                              </div>
                              <div class="form-actions">
                                <button mat-flat-button color="primary" [disabled]="actionLoading() || resetPasswordValue().trim().length < 8" (click)="saveEmailPassword(current, mail.HweUUID)">
                                  {{ 'webhost.emails.savePassword' | transloco }}
                                </button>
                                <button mat-button (click)="cancelResetPassword()">{{ 'webhost.emails.cancel' | transloco }}</button>
                              </div>
                            </div>
                          }
                        }
                      </div>
                    }
                  </div>
                </mat-tab>
              }

              <!-- Aba: Bancos de Dados -->
              @if (current.CanDatabases) {
                <mat-tab [label]="'webhost.tab.databases' | transloco">
                  <div class="tab-content">
                    <div class="db-section">
                      <div class="section-header">
                        <h4>{{ 'webhost.databases.title' | transloco }}</h4>
                        <button mat-stroked-button (click)="toggleCreateDb()">
                          <mat-icon>add</mat-icon> {{ 'webhost.databases.createDbBtn' | transloco }}
                        </button>
                      </div>

                      @if (showCreateDb()) {
                        <div class="card inline-form">
                          <div class="form-row">
                            <div class="form-group">
                              <label>{{ 'webhost.databases.dbName' | transloco }}</label>
                              <div class="input-prefix">
                                <span class="prefix-label">{{ current.HwhUsername }}_</span>
                                <input [(ngModel)]="dbName" placeholder="db" />
                              </div>
                            </div>
                          </div>
                          <div class="form-actions">
                            <button mat-flat-button color="primary" [disabled]="actionLoading() || !dbName()" (click)="createDatabase(current)">
                              {{ 'webhost.databases.createDbSubmit' | transloco }}
                            </button>
                            <button mat-button (click)="toggleCreateDb()">{{ 'webhost.emails.cancel' | transloco }}</button>
                          </div>
                        </div>
                      }

                      <div class="resource-list">
                        @for (db of databases()?.databases; track db.HwdUUID) {
                          <div class="card resource-item">
                            <div class="resource-main">
                              <mat-icon class="resource-icon">storage</mat-icon>
                              <div>
                                <strong>{{ db.HwdName }}</strong>
                                @if (db.HwdProvisionStatus === 'failed') {
                                  <small class="failure-reason">{{ reasonKey(db.ProvisionReason) | transloco }}</small>
                                }
                              </div>
                            </div>
                            <div class="resource-actions">
                              <span class="badge" [class.badge-active]="stateKey(db.HwdStatus, db.HwdProvisionStatus) === 'webhost.state.active'" [class.badge-pending]="isInFlight(db.HwdProvisionStatus)" [class.badge-failed]="db.HwdProvisionStatus === 'failed'">{{ stateKey(db.HwdStatus, db.HwdProvisionStatus) | transloco }}</span>
                              @if (db.HwdProvisionStatus === 'failed') {
                                <button mat-stroked-button [disabled]="actionLoading()" (click)="retryResource(current, 'databases', db.HwdUUID)">
                                  <mat-icon>refresh</mat-icon> {{ 'webhost.retry.button' | transloco }}
                                </button>
                              }
                              <button mat-icon-button color="warn" (click)="deleteDatabase(current, db)" [title]="'webhost.databases.delete' | transloco">
                                <mat-icon>delete</mat-icon>
                              </button>
                            </div>
                          </div>
                        }
                      </div>

                      <div class="section-header mt-4">
                        <h4>{{ 'webhost.databases.users' | transloco }}</h4>
                        <button mat-stroked-button (click)="toggleCreateUser()">
                          <mat-icon>add</mat-icon> {{ 'webhost.databases.createUserBtn' | transloco }}
                        </button>
                      </div>

                      @if (showCreateUser()) {
                        <div class="card inline-form">
                          <div class="form-row">
                            <div class="form-group">
                              <label>{{ 'webhost.databases.username' | transloco }}</label>
                              <div class="input-prefix">
                                <span class="prefix-label">{{ current.HwhUsername }}_</span>
                                <input [(ngModel)]="dbUsername" placeholder="user" />
                              </div>
                            </div>
                            <div class="form-group">
                              <label>{{ 'webhost.databases.password' | transloco }}</label>
                              <input type="password" [(ngModel)]="dbUserPassword" />
                            </div>
                          </div>
                          <div class="form-actions">
                            <button mat-flat-button color="primary" [disabled]="actionLoading() || !dbUsername() || dbUserPassword().trim().length < 12" (click)="createDatabaseUser(current)">
                              {{ 'webhost.databases.createUserSubmit' | transloco }}
                            </button>
                            <button mat-button (click)="toggleCreateUser()">{{ 'webhost.emails.cancel' | transloco }}</button>
                          </div>
                        </div>
                      }

                      <div class="resource-list">
                        @for (user of databases()?.users; track user.HduUUID) {
                          <div class="card resource-item">
                            <div class="resource-main">
                              <mat-icon class="resource-icon">person</mat-icon>
                              <div>
                                <strong>{{ user.HduName }}</strong>
                                @if (user.HduProvisionStatus === 'failed') {
                                  <small class="failure-reason">{{ reasonKey(user.ProvisionReason) | transloco }}</small>
                                }
                              </div>
                            </div>
                            <div class="resource-actions">
                              <span class="badge" [class.badge-active]="stateKey(user.HduStatus, user.HduProvisionStatus) === 'webhost.state.active'" [class.badge-pending]="isInFlight(user.HduProvisionStatus)" [class.badge-failed]="user.HduProvisionStatus === 'failed'">{{ stateKey(user.HduStatus, user.HduProvisionStatus) | transloco }}</span>
                              @if (user.HduProvisionStatus === 'failed') {
                                <button mat-stroked-button (click)="openRetryDatabaseUser(user)">
                                  <mat-icon>refresh</mat-icon> {{ 'webhost.retry.button' | transloco }}
                                </button>
                              }
                              <button mat-icon-button color="warn" (click)="deleteDatabaseUser(current, user)" [title]="'webhost.databases.delete' | transloco">
                                <mat-icon>delete</mat-icon>
                              </button>
                            </div>
                          </div>
                          @if (retryingDatabaseUserUUID() === user.HduUUID) {
                            <div class="card inline-form edit-subcard">
                              <div class="form-row">
                                <div class="form-group">
                                  <label>{{ 'webhost.emails.newPassword' | transloco }}</label>
                                  <input type="password" [(ngModel)]="retryDatabaseUserPassword" />
                                  <small>{{ 'webhost.retry.databaseUserHint' | transloco }}</small>
                                </div>
                              </div>
                              <div class="form-actions">
                                <button mat-flat-button color="primary" [disabled]="actionLoading() || retryDatabaseUserPassword().trim().length < 12" (click)="retryDatabaseUser(current, user.HduUUID)">
                                  {{ 'webhost.retry.button' | transloco }}
                                </button>
                                <button mat-button (click)="retryingDatabaseUserUUID.set(null)">{{ 'webhost.emails.cancel' | transloco }}</button>
                              </div>
                            </div>
                          }
                        }
                      </div>

                      <div class="section-header mt-4">
                        <h4>{{ 'webhost.databases.grants' | transloco }}</h4>
                        @if ((databases()?.databases?.length ?? 0) > 0 && (databases()?.users?.length ?? 0) > 0) {
                          <button mat-stroked-button (click)="toggleCreateGrant()">
                            <mat-icon>add</mat-icon> {{ 'webhost.databases.createGrantBtn' | transloco }}
                          </button>
                        }
                      </div>

                      @if (showCreateGrant()) {
                        <div class="card inline-form">
                          <div class="form-row">
                            <div class="form-group">
                              <label>{{ 'webhost.databases.selectDb' | transloco }}</label>
                              <select [(ngModel)]="grantDbUUID">
                                <option value="">-- {{ 'webhost.databases.selectDb' | transloco }} --</option>
                                @for (db of databases()?.databases; track db.HwdUUID) {
                                  <option [value]="db.HwdUUID">{{ db.HwdName }}</option>
                                }
                              </select>
                            </div>
                            <div class="form-group">
                              <label>{{ 'webhost.databases.selectUser' | transloco }}</label>
                              <select [(ngModel)]="grantUserUUID">
                                <option value="">-- {{ 'webhost.databases.selectUser' | transloco }} --</option>
                                @for (usr of databases()?.users; track usr.HduUUID) {
                                  <option [value]="usr.HduUUID">{{ usr.HduName }}</option>
                                }
                              </select>
                            </div>
                          </div>
                          <div class="form-actions">
                            <button mat-flat-button color="primary" [disabled]="actionLoading() || !grantDbUUID() || !grantUserUUID()" (click)="createDatabaseGrant(current)">
                              {{ 'webhost.databases.createGrantSubmit' | transloco }}
                            </button>
                            <button mat-button (click)="toggleCreateGrant()">{{ 'webhost.emails.cancel' | transloco }}</button>
                          </div>
                        </div>
                      }

                      @if ((databases()?.grants?.length ?? 0) === 0) {
                        <p class="card">{{ 'webhost.databases.grantsEmpty' | transloco }}</p>
                      } @else {
                        <div class="resource-list">
                          @for (grant of databases()?.grants; track grant.HdgUUID) {
                            <div class="card resource-item">
                              <div class="resource-main">
                                <mat-icon class="resource-icon">lock_open</mat-icon>
                                <div>
                                  <strong>{{ grant.DatabaseName }} &larr; {{ grant.UserName }}</strong>
                                  <small>{{ 'webhost.databases.allPrivileges' | transloco }}</small>
                                  @if (grant.HdgProvisionStatus === 'failed') {
                                  <small class="failure-reason">{{ reasonKey(grant.ProvisionReason) | transloco }}</small>
                                }
                                </div>
                              </div>
                              <div class="resource-actions">
                                <span class="badge" [class.badge-active]="stateKey(grant.HdgStatus, grant.HdgProvisionStatus) === 'webhost.state.active'" [class.badge-pending]="isInFlight(grant.HdgProvisionStatus)" [class.badge-failed]="grant.HdgProvisionStatus === 'failed'">{{ stateKey(grant.HdgStatus, grant.HdgProvisionStatus) | transloco }}</span>
                                @if (grant.HdgProvisionStatus === 'failed') {
                                  <button mat-stroked-button [disabled]="actionLoading()" (click)="retryResource(current, 'database-grants', grant.HdgUUID)">
                                    <mat-icon>refresh</mat-icon> {{ 'webhost.retry.button' | transloco }}
                                  </button>
                                }
                                <button mat-icon-button color="warn" (click)="deleteDatabaseGrant(current, grant)" [title]="'webhost.databases.delete' | transloco">
                                  <mat-icon>delete</mat-icon>
                                </button>
                              </div>
                            </div>
                          }
                        </div>
                      }
                    </div>
                  </div>
                </mat-tab>
              }

              <!-- Aba: DNS -->
              @if (current.CanDns) {
                <mat-tab [label]="'webhost.tab.dns' | transloco">
                  <div class="tab-content">
                    @if (dnsSetupLoading()) {
                      <p role="status">{{ 'webhost.dnsSetup.loading' | transloco }}</p>
                    } @else if (dnsSetup(); as setup) {
                      <div class="card dns-setup">
                        <div class="section-header">
                          <h3>{{ 'webhost.dnsSetup.title' | transloco }}</h3>
                          <button mat-stroked-button (click)="requestDnsDetection(current)" [disabled]="dnsDetectionLoading()">
                            <mat-icon>sync</mat-icon> {{ 'webhost.dnsSetup.verify' | transloco }}
                          </button>
                        </div>
                        <div class="form-row">
                          <div class="form-group">
                            <label for="dns-mode">{{ 'webhost.dnsSetup.mode' | transloco }}</label>
                            <select id="dns-mode" [ngModel]="setup.mode" (ngModelChange)="setDnsMode(current, $event, $event === 'M3' ? (setup.partialScope ?? 'site') : null)">
                              @for (mode of availableDnsModes(setup); track mode) {
                                <option [value]="mode">{{ ('webhost.dnsSetup.modes.' + mode) | transloco }}</option>
                              }
                            </select>
                          </div>
                          @if (setup.mode === 'M3') {
                            <div class="form-group">
                              <label for="dns-scope">{{ 'webhost.dnsSetup.scope' | transloco }}</label>
                              <select id="dns-scope" [ngModel]="setup.partialScope" (ngModelChange)="setDnsMode(current, 'M3', $event)">
                                <option value="site">{{ 'webhost.dnsSetup.scopeSite' | transloco }}</option>
                                <option value="email">{{ 'webhost.dnsSetup.scopeEmail' | transloco }}</option>
                              </select>
                            </div>
                          }
                        </div>
                        @if (setup.detection; as detection) {
                          <div class="dns-detection">
                            <strong>{{ 'webhost.dnsSetup.detection' | transloco }}:</strong>
                            {{ ('webhost.dnsSetup.status.' + detection.status) | transloco }}
                            @if (setup.provider?.key; as providerKey) {
                              <span> · {{ ('webhost.dnsGuides.' + providerKey + '.title') | transloco }}</span>
                            }
                            @if (detection.nameservers.length) {
                              <small>{{ detection.nameservers.join(', ') }}</small>
                            }
                          </div>
                        }
                      </div>

                      <div class="card dns-expected">
                        <div class="section-header">
                          <h3>{{ 'webhost.dnsSetup.expectedTitle' | transloco }}</h3>
                          <button mat-stroked-button (click)="copyExpectedDns(setup.expectedRecords)">{{ 'webhost.dnsSetup.copyAll' | transloco }}</button>
                        </div>
                        <div class="dns-table" role="table">
                          @for (record of setup.expectedRecords; track record.key) {
                            <div class="dns-table-row" role="row">
                              <span class="dns-cell"><strong>{{ record.name }}</strong><button mat-icon-button (click)="copyDnsCell(record.name)" [attr.aria-label]="'webhost.dnsSetup.copyName' | transloco" [title]="'webhost.dnsSetup.copyName' | transloco"><mat-icon>content_copy</mat-icon></button></span>
                              <span class="dns-cell"><small>{{ record.fqdn }}</small><button mat-icon-button (click)="copyDnsCell(record.fqdn)" [attr.aria-label]="'webhost.dnsSetup.copyFqdn' | transloco" [title]="'webhost.dnsSetup.copyFqdn' | transloco"><mat-icon>content_copy</mat-icon></button></span>
                              <span class="dns-cell"><strong>{{ record.type }}</strong><button mat-icon-button (click)="copyDnsCell(record.type)" [attr.aria-label]="'webhost.dnsSetup.copyType' | transloco" [title]="'webhost.dnsSetup.copyType' | transloco"><mat-icon>content_copy</mat-icon></button></span>
                              <span class="dns-cell"><span>{{ dnsRecordValue(record) }}</span><button mat-icon-button (click)="copyDnsCell(record.value)" [disabled]="!record.value" [attr.aria-label]="'webhost.dnsSetup.copyValue' | transloco" [title]="'webhost.dnsSetup.copyValue' | transloco"><mat-icon>content_copy</mat-icon></button></span>
                              <span class="dns-cell"><span>{{ record.ttl }}</span><button mat-icon-button (click)="copyDnsCell(record.ttl)" [attr.aria-label]="'webhost.dnsSetup.copyTtl' | transloco" [title]="'webhost.dnsSetup.copyTtl' | transloco"><mat-icon>content_copy</mat-icon></button></span>
                              @if (record.priority !== undefined) { <span class="dns-cell"><span>{{ record.priority }}</span><button mat-icon-button (click)="copyDnsCell(record.priority)" [attr.aria-label]="'webhost.dnsSetup.copyPriority' | transloco" [title]="'webhost.dnsSetup.copyPriority' | transloco"><mat-icon>content_copy</mat-icon></button></span> }
                            </div>
                            @for (note of record.notes; track note) {
                              <small class="dns-note">{{ ('webhost.dnsSetup.notes.' + note) | transloco }}</small>
                            }
                          }
                        </div>
                      </div>

                      <div class="guides dns-guide">
                        <h3>{{ 'webhost.dnsSetup.guide' | transloco }}</h3>
                        <div class="card guide">
                          <h4>{{ ('webhost.dnsGuides.' + guideProviderKey(setup) + '.title') | transloco }}</h4>
                          <p><strong>{{ 'webhost.dnsSetup.where' | transloco }}:</strong> {{ ('webhost.dnsGuides.' + guideProviderKey(setup) + '.where') | transloco }}</p>
                          <ol><li>{{ ('webhost.dnsGuides.' + guideProviderKey(setup) + '.steps.0') | transloco }}</li><li>{{ ('webhost.dnsGuides.' + guideProviderKey(setup) + '.steps.1') | transloco }}</li></ol>
                          <p><strong>{{ 'webhost.dnsSetup.cautions' | transloco }}:</strong> {{ ('webhost.dnsGuides.' + guideProviderKey(setup) + '.cautions.0') | transloco }}</p>
                          @if (setup.provider && !setup.provider.verified) { <p class="dns-warning">{{ 'webhost.dnsSetup.unverified' | transloco }}</p> }
                        </div>
                      </div>
                    }
                    <div class="tab-actions-bar">
                      <button mat-flat-button color="primary" (click)="toggleCreateDns()">
                        <mat-icon>add</mat-icon> {{ 'webhost.dns.createBtn' | transloco }}
                      </button>
                    </div>

                    @if (showCreateDns()) {
                      <div class="card inline-form">
                        <div class="form-row">
                          <div class="form-group">
                            <label>{{ 'webhost.dns.name' | transloco }}</label>
                            <input [(ngModel)]="dnsName" placeholder="sub.dominio.com." />
                          </div>
                          <div class="form-group">
                            <label>{{ 'webhost.dns.type' | transloco }}</label>
                            <select [(ngModel)]="dnsType">
                              <option value="A">A</option>
                              <option value="AAAA">AAAA</option>
                              <option value="CNAME">CNAME</option>
                              <option value="MX">MX</option>
                              <option value="TXT">TXT</option>
                              <option value="SRV">SRV</option>
                            </select>
                          </div>
                          <div class="form-group">
                            <label>{{ 'webhost.dns.value' | transloco }}</label>
                            <input [(ngModel)]="dnsValue" placeholder="192.0.2.1" />
                          </div>
                          <div class="form-group">
                            <label>{{ 'webhost.dns.ttl' | transloco }}</label>
                            <input type="number" [(ngModel)]="dnsTtl" placeholder="3600" />
                          </div>
                          @if (dnsType() === 'MX' || dnsType() === 'SRV') {
                            <div class="form-group">
                              <label>{{ 'webhost.dns.priority' | transloco }}</label>
                              <input type="number" [(ngModel)]="dnsPriority" placeholder="10" />
                            </div>
                          }
                        </div>
                        <div class="form-actions">
                          <button mat-flat-button color="primary" [disabled]="actionLoading() || !dnsName() || !dnsValue()" (click)="createDnsRecord(current)">
                            {{ 'webhost.dns.createSubmit' | transloco }}
                          </button>
                          <button mat-button (click)="toggleCreateDns()">{{ 'webhost.emails.cancel' | transloco }}</button>
                        </div>
                      </div>
                    }

                    @if (loadingSub()) {
                      <p role="status">{{ 'webhost.loading' | transloco }}</p>
                    } @else if (dnsRecords().length === 0) {
                      <p class="card">{{ 'webhost.dns.empty' | transloco }}</p>
                    } @else {
                      <div class="resource-list">
                        @for (rec of dnsRecords(); track rec.HwzUUID) {
                          <div class="card resource-item">
                            <div class="resource-main">
                              <span class="dns-type-tag">{{ rec.HwzType }}</span>
                              <div>
                                <strong>{{ rec.HwzName }}</strong>
                                <small>{{ rec.HwzValue }} (TTL: {{ rec.HwzTtl }})</small>
                                @if (rec.HwzProvisionStatus === 'failed') {
                                  <small class="failure-reason">{{ reasonKey(rec.ProvisionReason) | transloco }}</small>
                                }
                              </div>
                            </div>
                            <div class="resource-actions">
                              <span class="badge" [class.badge-active]="stateKey(rec.HwzStatus, rec.HwzProvisionStatus) === 'webhost.state.active'" [class.badge-pending]="isInFlight(rec.HwzProvisionStatus)" [class.badge-failed]="rec.HwzProvisionStatus === 'failed'">{{ stateKey(rec.HwzStatus, rec.HwzProvisionStatus) | transloco }}</span>
                              @if (rec.HwzManaged && rec.HwzProvisionStatus === 'failed') {
                                <button mat-stroked-button [disabled]="actionLoading()" (click)="retryResource(current, 'dns', rec.HwzUUID)">
                                  <mat-icon>refresh</mat-icon> {{ 'webhost.retry.button' | transloco }}
                                </button>
                              }
                              @if (rec.HwzManaged) {
                                <button mat-icon-button color="warn" (click)="deleteDnsRecord(current, rec)" [title]="'webhost.dns.delete' | transloco">
                                  <mat-icon>delete</mat-icon>
                                </button>
                              }
                            </div>
                          </div>
                        }
                      </div>
                    }
                  </div>
                </mat-tab>
              }

              <!-- Aba: Suporte -->
              <mat-tab [label]="'webhost.tab.support' | transloco">
                <div class="tab-content">
                  <div class="card support-box">
                    <mat-icon class="support-icon">support_agent</mat-icon>
                    <div>
                      <h3>{{ 'webhost.support.title' | transloco }}</h3>
                      <p>{{ 'webhost.support.text' | transloco }}</p>
                    </div>
                  </div>
                </div>
              </mat-tab>
            </mat-tab-group>
          </section>
        }
      }
    </section>
  `,
  styles: [`
    .page { padding: 24px; max-width: 1200px; margin: 0 auto; }
    .page-header { margin-bottom: 24px; }
    .page-header h1 { margin: 0 0 4px 0; font-size: 1.75rem; }
    .page-header p { margin: 0; color: var(--mat-sys-on-surface-variant, #666); }
    .action-banner {
      padding: 12px 16px;
      margin-bottom: 16px;
      border-radius: 6px;
      font-weight: 500;
    }
    .action-banner.success { background: #e8f5e9; color: #2e7d32; border: 1px solid #a5d6a7; }
    .action-banner.error { background: #ffebee; color: #c62828; border: 1px solid #ef9a9a; }
    .hosts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .host-card {
      padding: 16px;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
      border: 1px solid var(--mat-sys-outline-variant, #e0e0e0);
    }
    .host-card.selected {
      border-color: var(--mat-sys-primary, #1976d2);
      box-shadow: 0 0 0 1px var(--mat-sys-primary, #1976d2);
    }
    .host-header { display: flex; align-items: center; gap: 12px; }
    .icon-badge {
      width: 40px;
      height: 40px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container, #f5f5f5);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--mat-sys-primary, #1976d2);
    }
    .host-titles h2 { margin: 0; font-size: 1rem; font-weight: 600; }
    .host-titles small { color: var(--mat-sys-on-surface-variant, #666); }
    .badge {
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 0.75rem;
      font-weight: 500;
      background: var(--mat-sys-surface-container, #eee);
      color: var(--mat-sys-on-surface-variant, #666);
    }
    .badge.badge-active { background: #e8f5e9; color: #2e7d32; }
    .badge.badge-pending { background: #fff8e1; color: #8d6e00; }
    .badge.badge-failed { background: #ffebee; color: #c62828; }
    .failure-reason { display: block; color: #c62828; }
    .host-details { margin-top: 16px; }
    .tab-content { padding: 24px 0; }
    .tab-actions-bar { margin-bottom: 16px; }
    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .section-header h4 { margin: 0; font-size: 1.1rem; }
    .inline-form {
      padding: 16px;
      margin-bottom: 16px;
      border: 1px solid var(--mat-sys-primary, #1976d2);
      border-radius: 8px;
      background: var(--mat-sys-surface-container-low, #fafafa);
    }
    .edit-subcard {
      margin-top: 8px;
      border-color: var(--mat-sys-secondary, #455a64);
    }
    .form-row {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 16px;
    }
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1;
      min-width: 180px;
    }
    .form-group label {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--mat-sys-on-surface-variant, #666);
    }
    .form-group input, .form-group select {
      padding: 8px 12px;
      border-radius: 4px;
      border: 1px solid var(--mat-sys-outline, #ccc);
      font-size: 0.95rem;
      background: #fff;
    }
    .input-suffix, .input-prefix {
      display: flex;
      align-items: center;
      border: 1px solid var(--mat-sys-outline, #ccc);
      border-radius: 4px;
      background: #fff;
      overflow: hidden;
    }
    .input-suffix input, .input-prefix input {
      border: none;
      flex: 1;
      outline: none;
    }
    .suffix-label, .prefix-label {
      padding: 0 10px;
      background: var(--mat-sys-surface-container, #eee);
      color: var(--mat-sys-on-surface-variant, #666);
      font-size: 0.85rem;
      white-space: nowrap;
    }
    .form-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
    .specs-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 16px;
    }
    .spec-item {
      padding: 16px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container-low, #fafafa);
      border: 1px solid var(--mat-sys-outline-variant, #eee);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .spec-item.full-width { grid-column: 1 / -1; }
    .spec-label { font-size: 0.75rem; color: var(--mat-sys-on-surface-variant, #666); }
    .spec-value { font-size: 1rem; }
    .resource-list { display: flex; flex-direction: column; gap: 8px; }
    .resource-item {
      padding: 12px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border: 1px solid var(--mat-sys-outline-variant, #eee);
    }
    .resource-main { display: flex; align-items: center; gap: 12px; }
    .resource-actions { display: flex; align-items: center; gap: 8px; }
    .resource-icon { color: var(--mat-sys-primary, #1976d2); }
    .resource-main div { display: flex; flex-direction: column; }
    .resource-main small { color: var(--mat-sys-on-surface-variant, #666); }
    .dns-type-tag {
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 0.75rem;
      font-weight: 600;
      background: var(--mat-sys-secondary-container, #e3f2fd);
      color: var(--mat-sys-on-secondary-container, #1565c0);
      min-width: 44px;
      text-align: center;
    }
    .mt-4 { margin-top: 24px; margin-bottom: 8px; }
    .support-box {
      padding: 24px;
      display: flex;
      align-items: flex-start;
      gap: 16px;
      background: var(--mat-sys-surface-container-low, #fafafa);
      border: 1px solid var(--mat-sys-outline-variant, #eee);
    }
    .support-icon { font-size: 48px; width: 48px; height: 48px; color: var(--mat-sys-primary, #1976d2); }
    .support-box h3 { margin: 0 0 8px 0; }
    .support-box p { margin: 0; color: var(--mat-sys-on-surface-variant, #666); }
    .connection-header { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; margin-bottom: 20px; }
    .connection-header h3, .connection-header p { margin: 0 0 6px; }
    .connection-header p { color: var(--mat-sys-on-surface-variant, #666); }
    .connection-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
    .connection-section { padding: 16px; border: 1px solid var(--mat-sys-outline-variant, #eee); }
    .connection-section h4, .guides h4 { margin: 0 0 12px; }
    .connection-row { display: grid; grid-template-columns: minmax(90px, 0.7fr) minmax(0, 2fr) auto; align-items: center; gap: 8px; min-height: 44px; border-bottom: 1px solid var(--mat-sys-outline-variant, #eee); }
    .connection-row:last-child { border-bottom: 0; }
    .connection-row span { color: var(--mat-sys-on-surface-variant, #666); font-size: 0.85rem; }
    .connection-row strong { overflow-wrap: anywhere; }
    .connection-details { margin-top: 16px; }
    .gmail-notice { margin: 16px 0; padding: 16px; border: 1px solid var(--mat-sys-primary, #1976d2); }
    .gmail-notice h4, .gmail-notice p { margin: 0 0 8px; }
    .gmail-notice p { margin-bottom: 0; }
    .guides { margin-top: 20px; }
    .guide { padding: 12px 16px; margin-bottom: 8px; }
    .guide summary { cursor: pointer; font-weight: 600; }
    .guide p { margin: 12px 0 0; color: var(--mat-sys-on-surface-variant, #666); }
    .dns-setup, .dns-expected { padding: 16px; margin-bottom: 16px; }
    .dns-setup h3, .dns-expected h3, .dns-guide h3 { margin: 0; }
    .dns-detection { padding: 12px; border-top: 1px solid var(--mat-sys-outline-variant, #eee); }
    .dns-detection small { display: block; margin-top: 6px; overflow-wrap: anywhere; color: var(--mat-sys-on-surface-variant, #666); }
    .dns-table { display: flex; flex-direction: column; gap: 8px; }
    .dns-table-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); align-items: center; gap: 8px; padding: 8px; border-bottom: 1px solid var(--mat-sys-outline-variant, #eee); }
    .dns-cell { display: flex; align-items: center; gap: 4px; min-width: 0; }
    .dns-cell > span, .dns-cell > small, .dns-cell > strong { overflow-wrap: anywhere; }
    .dns-table-row small { color: var(--mat-sys-on-surface-variant, #666); overflow-wrap: anywhere; }
    .dns-note { display: block; margin: 0 8px 4px; color: var(--mat-sys-on-surface-variant, #666); }
    .dns-warning { color: #8d6e00; }
    .dns-guide { margin-bottom: 16px; }
  `],
})
export class WebhostPageComponent {
  private readonly api = inject(ApiService);
  private readonly transloco = inject(TranslocoService);
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshRounds = 0;
  private destroyed = false;
  /** Only the newest detail load may write the lists or schedule the next refresh. */
  private loadSequence = 0;

  readonly hosts = signal<WebhostHost[]>([]);
  readonly selectedHost = signal<WebhostHost | null>(null);
  readonly emails = signal<WebhostEmail[]>([]);
  readonly databases = signal<WebhostDatabaseData | null>(null);
  readonly dnsRecords = signal<WebhostDnsRecord[]>([]);
  readonly dnsSetup = signal<DnsSetup | null>(null);
  readonly dnsSetupLoading = signal(false);
  readonly dnsDetectionLoading = signal(false);
  readonly connectionProfile = signal<WebhostConnectionProfile | null>(null);
  readonly profileVisible = signal(false);
  readonly profileLoading = signal(false);
  readonly profileError = signal(false);
  readonly selectedTabIndex = signal(0);
  readonly connectionGuideKeys = ['outlookClassic', 'outlookNew', 'thunderbird', 'appleMail', 'gmailApp', 'samsungEmail'];

  readonly loading = signal(false);
  readonly loadingSub = signal(false);
  readonly error = signal(false);

  // Action status banner
  readonly actionLoading = signal(false);
  readonly actionStatus = signal<'success' | 'error' | null>(null);
  readonly actionMessage = signal<string>('');

  // Email form state
  readonly showCreateEmail = signal(false);
  readonly emailLocalPart = signal('');
  readonly emailQuotaMb = signal<number | null>(500);
  readonly emailPassword = signal('');
  readonly editingQuotaEmailUUID = signal<string | null>(null);
  readonly editQuotaValue = signal<number>(500);
  readonly resettingPasswordEmailUUID = signal<string | null>(null);
  readonly resetPasswordValue = signal('');

  // Database form state
  readonly showCreateDb = signal(false);
  readonly dbName = signal('');
  readonly showCreateUser = signal(false);
  readonly dbUsername = signal('');
  readonly dbUserPassword = signal('');
  readonly showCreateGrant = signal(false);
  readonly grantDbUUID = signal('');
  readonly grantUserUUID = signal('');

  // DNS form state
  readonly showCreateDns = signal(false);
  readonly dnsName = signal('');
  readonly dnsType = signal('A');
  readonly dnsValue = signal('');
  readonly dnsTtl = signal<number>(3600);
  readonly dnsPriority = signal<number | null>(null);

  // Retry of a failed database user (a new password is required)
  readonly retryingDatabaseUserUUID = signal<string | null>(null);
  readonly retryDatabaseUserPassword = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopRefresh();
    });
    void this.loadHosts();
  }

  t(key: string): string {
    return this.transloco.translate(key);
  }

  /** Translation key of the state shown to the customer: the operation first, then the record. */
  stateKey(status: string | null | undefined, provision: string | null | undefined): string {
    if (provision === 'pending' || provision === 'provisioning' || provision === 'failed') {
      return `webhost.state.${provision}`;
    }
    return status === 'active' ? 'webhost.state.active' : 'webhost.state.inactive';
  }

  isInFlight(provision: string | null | undefined): boolean {
    return provision === 'pending' || provision === 'provisioning';
  }

  reasonKey(reason: WebhostFailureReason | null | undefined): string {
    return `webhost.reason.${reason ?? 'unknown'}`;
  }

  private hasInFlight(): boolean {
    const db = this.databases();
    const states = [
      ...this.emails().map((m) => m.HweProvisionStatus),
      ...(db?.databases ?? []).map((d) => d.HwdProvisionStatus),
      ...(db?.users ?? []).map((u) => u.HduProvisionStatus),
      ...(db?.grants ?? []).map((g) => g.HdgProvisionStatus),
      ...this.dnsRecords().map((r) => r.HwzProvisionStatus),
    ];
    return states.some((state) => this.isInFlight(state));
  }

  private stopRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
  }

  private scheduleRefresh(host: WebhostHost): void {
    this.stopRefresh();
    if (this.destroyed || !this.hasInFlight() || this.refreshRounds >= REFRESH_MAX_ROUNDS) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.destroyed || this.selectedHost()?.HwhUUID !== host.HwhUUID) return;
      this.refreshRounds++;
      void this.loadHostDetails(host, true);
    }, REFRESH_INTERVAL_MS);
  }

  async loadHosts(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const response = await this.api.get<ApiEnvelope<HostsResponse>>('customer-portal/webhost/hosts');
      const items = response.data?.items ?? [];
      this.hosts.set(items);
      if (items.length > 0) {
        await this.selectHost(items[0]);
      }
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  selectHost(host: WebhostHost): Promise<void> {
    const changed = this.selectedHost()?.HwhUUID !== host.HwhUUID;
    this.selectedHost.set(host);
    if (changed) {
      this.connectionProfile.set(null);
      this.profileVisible.set(false);
      this.profileError.set(false);
      this.dnsSetup.set(null);
    }
    return this.loadHostDetails(host);
  }

  /** silent: automatic refresh, without the loading state. Any other load restarts the refresh. */
  async loadHostDetails(host: WebhostHost, silent = false): Promise<void> {
    const sequence = ++this.loadSequence;
    const current = () => sequence === this.loadSequence && !this.destroyed;
    this.stopRefresh();
    if (!silent) {
      this.refreshRounds = 0;
      this.loadingSub.set(true);
    }
    try {
      if (host.CanEmails) {
        const res = await this.api.get<ApiEnvelope<EmailsResponse>>(
          `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/emails`,
        );
        if (current()) this.emails.set(res.data?.items ?? []);
      } else {
        this.emails.set([]);
      }

      if (host.CanDatabases) {
        const res = await this.api.get<ApiEnvelope<WebhostDatabaseData>>(
          `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/databases`,
        );
        if (current()) this.databases.set(res.data ?? { databases: [], users: [], grants: [] });
      } else {
        this.databases.set(null);
      }

      if (host.CanDns) {
        if (current()) this.dnsSetupLoading.set(true);
        const res = await this.api.get<ApiEnvelope<DnsResponse>>(
          `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/dns`,
        );
        if (current()) this.dnsRecords.set(res.data?.items ?? []);
        const setup = await this.api.get<ApiEnvelope<DnsSetup>>(
          `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/dns-setup`,
        );
        if (current() && setup.data?.mode && Array.isArray(setup.data.expectedRecords)) this.dnsSetup.set(setup.data);
        if (current()) this.dnsSetupLoading.set(false);
      } else {
        this.dnsRecords.set([]);
        this.dnsSetup.set(null);
        this.dnsSetupLoading.set(false);
      }
    } catch {
      // Sub-resource failure does not fail the whole page
    } finally {
      if (current()) {
        this.dnsSetupLoading.set(false);
        this.loadingSub.set(false);
        this.scheduleRefresh(host);
      }
    }
  }

  // --- Retry of failed operations ---
  async retryResource(
    host: WebhostHost,
    kind: 'databases' | 'database-grants' | 'dns',
    uuid: string,
  ): Promise<void> {
    await this.runRetry(host, kind, uuid, {});
  }

  openRetryDatabaseUser(user: WebhostDatabaseUser): void {
    this.retryingDatabaseUserUUID.set(user.HduUUID);
    this.retryDatabaseUserPassword.set('');
  }

  async retryDatabaseUser(host: WebhostHost, uuid: string): Promise<void> {
    const password = this.retryDatabaseUserPassword().trim();
    if (password.length < 12) return;
    if (await this.runRetry(host, 'database-users', uuid, { password })) {
      this.retryingDatabaseUserUUID.set(null);
      this.retryDatabaseUserPassword.set('');
    }
  }

  private async runRetry(
    host: WebhostHost,
    kind: 'databases' | 'database-users' | 'database-grants' | 'dns',
    uuid: string,
    body: Record<string, string>,
  ): Promise<boolean> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/${kind}/${encodeURIComponent(uuid)}/retry`,
        body,
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.retryQueued'));
      await this.loadHostDetails(host);
      return true;
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.retryFailed'));
      return false;
    } finally {
      this.actionLoading.set(false);
    }
  }

  onTabChange(index: number, host: WebhostHost): void {
    this.selectedTabIndex.set(index);
    if (index === 1 && this.connectionProfile()?.hostUuid !== host.HwhUUID) {
      void this.loadConnectionProfile(host);
    }
  }

  guideProviderKey(setup: DnsSetup): string {
    const key = setup.provider?.key ?? setup.detection?.providerKey;
    const supportedProviders = new Set([
      'registrobr', 'cloudflare', 'godaddy', 'hostinger', 'hostgator', 'locaweb',
      'kinghost', 'namecheap', 'squarespace', 'route53',
    ]);
    return key && supportedProviders.has(key) ? key : 'generic';
  }

  availableDnsModes(setup: DnsSetup): DnsMode[] {
    return (['M1', 'M2', 'M3'] as DnsMode[]).filter((mode) => setup.modesAvailable.includes(mode));
  }

  dnsRecordValue(record: ExpectedDnsRecord): string {
    return record.value ?? this.t('webhost.dnsSetup.pendingValue');
  }

  async setDnsMode(host: WebhostHost, mode: DnsMode, partialScope: DnsPartialScope | null = null): Promise<void> {
    if (!['M1', 'M2', 'M3'].includes(mode) || (mode === 'M3' && !partialScope)) return;
    const current = this.dnsSetup();
    if (current?.mode === mode && current.partialScope === partialScope) return;
    try {
      const response = await this.api.put<ApiEnvelope<DnsSetup>>(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/dns-mode`,
        { mode, ...(mode === 'M3' ? { partialScope } : {}) },
      );
      if (response.data) this.dnsSetup.set(response.data);
    } catch (error) {
      this.actionStatus.set('error');
      this.actionMessage.set(error instanceof ApiError && error.status === 409
        ? this.t('webhost.dnsSetup.modeUnavailable')
        : this.t('webhost.msg.dnsSetupFailed'));
    }
  }

  async requestDnsDetection(host: WebhostHost): Promise<void> {
    this.dnsDetectionLoading.set(true);
    try {
      await this.api.post(`customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/dns-detection`);
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.dnsSetup.detectionRequested'));
      await this.loadHostDetails(host);
    } catch (error) {
      this.actionStatus.set('error');
      this.actionMessage.set(error instanceof ApiError && error.status === 429
        ? this.t('webhost.dnsSetup.rateLimited')
        : this.t('webhost.dnsSetup.detectionFailed'));
    } finally {
      this.dnsDetectionLoading.set(false);
    }
  }

  async copyExpectedDns(records: ExpectedDnsRecord[]): Promise<void> {
    const text = records
      .map((record) => `${record.type}\t${record.fqdn}\t${record.value ?? ''}${record.priority !== undefined ? `\t${record.priority}` : ''}`)
      .join('\n');
    await this.copyValue(text);
  }

  async copyDnsCell(value: string | number | null | undefined): Promise<void> {
    if (value === null || value === undefined || value === '') return;
    await this.copyValue(String(value));
  }

  async loadConnectionProfile(host: WebhostHost, mailbox?: string): Promise<void> {
    this.profileLoading.set(true);
    this.profileError.set(false);
    try {
      const localPart = mailbox?.split('@', 1)[0]?.trim() || undefined;
      const query = localPart ? `?mailbox=${encodeURIComponent(localPart)}` : '';
      const response = await this.api.get<ApiEnvelope<WebhostConnectionProfile>>(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/connection-profile${query}`,
      );
      if (
        !response.data?.hostUuid ||
        (response.data.mode !== 'server' && response.data.mode !== 'alias') ||
        !response.data.incoming ||
        !response.data.outgoing
      ) {
        this.connectionProfile.set(null);
        this.profileVisible.set(false);
        return;
      }
      this.connectionProfile.set(response.data);
      this.profileVisible.set(true);
    } catch {
      this.connectionProfile.set(null);
      this.profileVisible.set(false);
      this.profileError.set(true);
    } finally {
      this.profileLoading.set(false);
    }
  }

  displayHost(host: string | null): string {
    return host || 'webhost.connection.notConfigured';
  }

  connectionValue(connection: { host: string | null; port: number; security: string } | null | undefined): string {
    return connection?.host ? `${connection.host}:${connection.port} (${connection.security.toUpperCase()})` : '';
  }

  connectionDisplay(connection: { host: string | null; port: number; security: string } | null | undefined): string {
    return connection?.host ? this.connectionValue(connection) : this.displayHost(null);
  }

  connectionImap(profile: WebhostConnectionProfile | null | undefined): WebhostConnectionProfile['incoming']['imap'] | null {
    const incoming = profile && profile.incoming;
    return incoming ? incoming.imap ?? null : null;
  }

  connectionPop3(profile: WebhostConnectionProfile | null | undefined): WebhostConnectionProfile['incoming']['pop3'] | null {
    const incoming = profile && profile.incoming;
    return incoming ? incoming.pop3 ?? null : null;
  }

  isValidConnectionProfile(profile: WebhostConnectionProfile | null | undefined): boolean {
    return Boolean(profile && profile.incoming && profile.outgoing);
  }

  async copyValue(value: string | null): Promise<void> {
    if (!value) return;
    await navigator.clipboard?.writeText(value);
  }

  openConnectionProfile(host: WebhostHost, mailbox: string, event?: Event): void {
    event?.stopPropagation();
    this.selectedTabIndex.set(1);
    void this.loadConnectionProfile(host, mailbox);
  }

  // --- Emails Actions ---
  toggleCreateEmail(): void {
    this.showCreateEmail.set(!this.showCreateEmail());
  }

  async createEmail(host: WebhostHost): Promise<void> {
    const localPart = this.emailLocalPart().trim();
    const password = this.emailPassword().trim();
    if (!localPart || password.length < 8) return;

    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/emails`,
        {
          localPart,
          quotaMb: this.emailQuotaMb() ?? undefined,
          password,
        },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.showCreateEmail.set(false);
      this.emailLocalPart.set('');
      this.emailPassword.set('');
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.emailCreateFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  openQuotaModal(mail: WebhostEmail): void {
    this.editingQuotaEmailUUID.set(mail.HweUUID);
    this.editQuotaValue.set(mail.HweQuotaMb ?? 500);
  }

  cancelEditQuota(): void {
    this.editingQuotaEmailUUID.set(null);
  }

  async saveEmailQuota(host: WebhostHost, emailUUID: string): Promise<void> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.put(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/emails/${encodeURIComponent(emailUUID)}/quota`,
        { quotaMb: this.editQuotaValue() },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.editingQuotaEmailUUID.set(null);
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.emailQuotaFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  openPasswordModal(mail: WebhostEmail): void {
    this.resettingPasswordEmailUUID.set(mail.HweUUID);
    this.resetPasswordValue.set('');
  }

  cancelResetPassword(): void {
    this.resettingPasswordEmailUUID.set(null);
  }

  async saveEmailPassword(host: WebhostHost, emailUUID: string): Promise<void> {
    const pwd = this.resetPasswordValue().trim();
    if (pwd.length < 8) return;

    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/emails/${encodeURIComponent(emailUUID)}/reset-password`,
        { password: pwd },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.resettingPasswordEmailUUID.set(null);
      // A mailbox not yet on the server is provisioned with this password: show its new state.
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.emailPasswordFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  async deleteEmail(host: WebhostHost, mail: WebhostEmail): Promise<void> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.delete(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/emails/${encodeURIComponent(mail.HweUUID)}`,
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.removed'));
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.emailDeleteFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  // --- Database Actions ---
  toggleCreateDb(): void {
    this.showCreateDb.set(!this.showCreateDb());
  }

  async createDatabase(host: WebhostHost): Promise<void> {
    const name = this.dbName().trim();
    if (!name) return;

    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/databases`,
        { name },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.showCreateDb.set(false);
      this.dbName.set('');
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.databaseCreateFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  async deleteDatabase(host: WebhostHost, db: WebhostDatabase): Promise<void> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.delete(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/databases/${encodeURIComponent(db.HwdUUID)}`,
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.removalQueued'));
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.databaseDeleteFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  toggleCreateUser(): void {
    this.showCreateUser.set(!this.showCreateUser());
  }

  async createDatabaseUser(host: WebhostHost): Promise<void> {
    const username = this.dbUsername().trim();
    const password = this.dbUserPassword().trim();
    if (!username || password.length < 12) return;

    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/database-users`,
        {
          username,
          password,
        },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.showCreateUser.set(false);
      this.dbUsername.set('');
      this.dbUserPassword.set('');
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.databaseUserCreateFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  async deleteDatabaseUser(host: WebhostHost, user: WebhostDatabaseUser): Promise<void> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.delete(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/database-users/${encodeURIComponent(user.HduUUID)}`,
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.removalQueued'));
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.databaseUserDeleteFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  toggleCreateGrant(): void {
    this.showCreateGrant.set(!this.showCreateGrant());
  }

  async createDatabaseGrant(host: WebhostHost): Promise<void> {
    const databaseUUID = this.grantDbUUID();
    const userUUID = this.grantUserUUID();
    if (!databaseUUID || !userUUID) return;

    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/database-grants`,
        { databaseUUID, userUUID },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.showCreateGrant.set(false);
      this.grantDbUUID.set('');
      this.grantUserUUID.set('');
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.grantCreateFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  async deleteDatabaseGrant(host: WebhostHost, grant: WebhostDatabaseGrant): Promise<void> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.delete(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/database-grants/${encodeURIComponent(grant.HdgUUID)}`,
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.removalQueued'));
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.grantDeleteFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  // --- DNS Actions ---
  toggleCreateDns(): void {
    this.showCreateDns.set(!this.showCreateDns());
  }

  async createDnsRecord(host: WebhostHost): Promise<void> {
    const name = this.dnsName().trim();
    const value = this.dnsValue().trim();
    if (!name || !value) return;

    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.post(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/dns`,
        {
          name,
          type: this.dnsType(),
          value,
          ttl: this.dnsTtl() || 3600,
          priority: this.dnsPriority() ?? undefined,
        },
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.queued'));
      this.showCreateDns.set(false);
      this.dnsName.set('');
      this.dnsValue.set('');
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.dnsCreateFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }

  async deleteDnsRecord(host: WebhostHost, rec: WebhostDnsRecord): Promise<void> {
    this.actionLoading.set(true);
    this.actionStatus.set(null);
    try {
      await this.api.delete(
        `customer-portal/webhost/hosts/${encodeURIComponent(host.HwhUUID)}/dns/${encodeURIComponent(rec.HwzUUID)}`,
      );
      this.actionStatus.set('success');
      this.actionMessage.set(this.t('webhost.msg.removalQueued'));
      await this.loadHostDetails(host);
    } catch {
      this.actionStatus.set('error');
      this.actionMessage.set(this.t('webhost.msg.dnsDeleteFailed'));
    } finally {
      this.actionLoading.set(false);
    }
  }
}
