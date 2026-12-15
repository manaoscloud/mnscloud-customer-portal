import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import type { ApiEnvelope } from '../../models/session.model';
import type { SecurityAccount } from './security-page.component';

type Rule = {
  ruleUUID: string;
  name: string;
  vulnCode: string | null;
  package: string | null;
  osId: string | null;
  osVersionId: string | null;
  maxCvss: number | null;
  reasonCode: string | null;
  validUntil: string | null;
  status: string;
  acceptedFindings: number;
  createdVia: string;
  canRevoke: boolean | number;
  criteriaSummary?: string | null;
};
type Preview = Partial<Record<(typeof PREVIEW_COUNTS)[number] | (typeof BLOCKED_COUNTS)[number], number>>;
type Created = { acceptedFindings?: number };

export const DISTRO_STATES = ['', 'affected', 'fix_deferred', 'will_not_fix', 'end_of_life', 'under_investigation'] as const;
export const REASON_CODES = ['no_vendor_fix', 'compensating_control', 'not_exploitable', 'risk_accepted'] as const;
export const PREVIEW_COUNTS = ['matchedFindings', 'matchedServers', 'matchedVulnerabilities'] as const;
export const BLOCKED_COUNTS = ['blockedFindings', 'blockedHasFix', 'blockedNotInfo', 'blockedKev', 'blockedAttacked', 'blockedNeedsControl'] as const;

/** Local calendar date (YYYY-MM-DD) `days` from today; never through UTC. */
export const localDate = (days = 0): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export function ruleCanRevoke(rule: Pick<Rule, 'canRevoke'>): boolean {
  return rule.canRevoke === true || Number(rule.canRevoke) === 1;
}

@Component({
  selector: 'mcp-risk-rules-panel',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rules-panel" aria-labelledby="risk-rules-title">
      <h2 id="risk-rules-title">{{ 'security.riskRules.title' | transloco }}</h2>
      <p class="hint">{{ 'security.riskRules.description' | transloco }}</p>
      @if (canList()) {
        <div class="table-wrap card">
          <table>
            <thead><tr>
              <th>{{ 'security.riskRules.name' | transloco }}</th>
              <th>{{ 'security.riskRules.criteria' | transloco }}</th>
              <th>{{ 'security.riskRules.validUntil' | transloco }}</th>
              <th>{{ 'security.findingStatus' | transloco }}</th>
              <th>{{ 'security.riskRules.acceptedFindings' | transloco }}</th>
              <th>{{ 'security.riskRules.origin' | transloco }}</th>
              <th><span class="visually-hidden">{{ 'security.actions' | transloco }}</span></th>
            </tr></thead>
            <tbody>
              @for (rule of rules(); track rule.ruleUUID) {
                <tr>
                  <td>{{ rule.name }}</td>
                  <td class="wrap">{{ rule.criteriaSummary || criteria(rule) }}</td>
                  <td>{{ rule.validUntil || '—' }}</td>
                  <td><span class="badge">{{ ('security.riskRules.status.' + rule.status) | transloco }}</span></td>
                  <td>{{ rule.acceptedFindings }}</td>
                  <td><span class="badge">{{ (rule.createdVia === 'portal' ? 'security.riskRules.portalOrigin' : 'security.riskRules.appOrigin') | transloco }}</span></td>
                  <td>@if (canManage() && ruleCanRevoke(rule)) { <button matButton type="button" (click)="revoke(rule)">{{ 'security.riskRules.revoke' | transloco }}</button> }</td>
                </tr>
              } @empty { <tr><td colspan="7">{{ 'security.riskRules.empty' | transloco }}</td></tr> }
            </tbody>
          </table>
        </div>
        @if (message(); as text) { <p class="card" [attr.role]="isError() ? 'alert' : 'status'">{{ text }}</p> }
        @if (canManage()) {
        <div class="actions"><button matButton="filled" type="button" (click)="editing.set(!editing())">{{ 'security.riskRules.new' | transloco }}</button></div>
        }
        @if (editing() && canManage()) {
          <form class="rule-form card" (ngSubmit)="create()">
            <div class="form-grid">
              <mat-form-field><mat-label>{{ 'security.riskRules.name' | transloco }}</mat-label><input matInput name="name" minlength="3" maxlength="120" required [(ngModel)]="form.name" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.server' | transloco }}</mat-label><mat-select name="agentUUID" [(ngModel)]="form.agentUUID"><mat-option value="">{{ 'security.riskRules.allServers' | transloco }}</mat-option>@for (server of servers(); track server.uuid) { <mat-option [value]="server.uuid">{{ server.name }}</mat-option> }</mat-select></mat-form-field>
              <mat-form-field><mat-label>CVE</mat-label><input matInput name="vulnCode" [(ngModel)]="form.vulnCode" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.package' | transloco }}</mat-label><input matInput name="package" [(ngModel)]="form.package" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.riskRules.osId' | transloco }}</mat-label><input matInput name="osId" [(ngModel)]="form.osId" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.riskRules.osVersion' | transloco }}</mat-label><input matInput name="osVersionId" [(ngModel)]="form.osVersionId" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.riskRules.maxCvss' | transloco }}</mat-label><input matInput type="number" name="maxCvss" min="0" max="10" step="0.1" [(ngModel)]="form.maxCvss" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.riskRules.distroState' | transloco }}</mat-label><mat-select name="distroState" [(ngModel)]="form.distroState">@for (state of distroStates; track state) { <mat-option [value]="state">{{ ('security.riskRules.distro.' + (state || 'any')) | transloco }}</mat-option> }</mat-select></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.riskRules.reasonCode' | transloco }}</mat-label><mat-select name="reasonCode" [(ngModel)]="form.reasonCode">@for (code of reasonCodes; track code) { <mat-option [value]="code">{{ ('security.riskRules.reasonCodes.' + code) | transloco }}</mat-option> }</mat-select></mat-form-field>
              <mat-form-field><mat-label>{{ 'security.riskRules.reason' | transloco }}</mat-label><textarea matInput name="reason" rows="3" minlength="5" required [(ngModel)]="form.reason"></textarea></mat-form-field>
              @if (form.reasonCode === 'compensating_control') {
                <mat-form-field><mat-label>{{ 'security.riskRules.control' | transloco }}</mat-label><textarea matInput name="compensatingControl" rows="3" minlength="10" required [(ngModel)]="form.compensatingControl"></textarea></mat-form-field>
              }
              <mat-form-field><mat-label>{{ 'security.riskRules.validUntil' | transloco }}</mat-label><input matInput type="date" name="validUntil" required [min]="todayValue" [max]="maxDate" [(ngModel)]="form.validUntil" /></mat-form-field>
            </div>
            @if (preview(); as result) {
              <div class="card preview"><strong>{{ 'security.riskRules.preview' | transloco }}</strong>@for (key of previewCounts; track key) { <p>{{ ('security.riskRules.previewCount.' + key) | transloco }}: {{ result[key] ?? 0 }}</p> }@for (key of blockedCounts; track key) { @if ((result[key] ?? 0) > 0) { <p class="hint">{{ ('security.riskRules.previewCount.' + key) | transloco }}: {{ result[key] }}</p> } }</div>
            }
            <div class="actions"><button matButton type="button" (click)="previewRule()">{{ 'security.riskRules.previewAction' | transloco }}</button><button matButton type="button" (click)="editing.set(false)">{{ 'security.cancel' | transloco }}</button><button matButton="filled" type="submit">{{ 'security.riskRules.create' | transloco }}</button></div>
          </form>
        }
      } @else { <p class="card">{{ 'security.riskRules.noGrant' | transloco }}</p> }
    </section>
  `,
  styles: [`
    .rules-panel { margin-top: 28px; }
    .table-wrap { overflow-x: auto; }
    .table-wrap.card { padding: 0; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 8px 12px; text-align: start; border-bottom: 1px solid var(--border-color, #eee); white-space: nowrap; }
    td.wrap { white-space: normal; min-width: 180px; overflow-wrap: anywhere; }
    .card { padding: 12px 16px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; background: var(--surface-container, rgba(0, 0, 0, .05)); }
    .hint { color: var(--text-secondary, #666); }
    .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin: 12px 0; }
    .rule-form { display: block; }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px 12px; }
    .form-grid mat-form-field { width: 100%; }
    .preview { margin-top: 8px; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `],
})
export class RiskRulesPanelComponent {
  private readonly api = inject(ApiService);
  readonly account = input<SecurityAccount | null>(null);
  readonly servers = input<{ uuid: string; name: string }[]>([]);
  readonly ruleCanRevoke = ruleCanRevoke;
  readonly rules = signal<Rule[]>([]);
  readonly editing = signal(false);
  readonly preview = signal<Preview | null>(null);
  private readonly transloco = inject(TranslocoService);
  readonly message = signal<string | null>(null);
  readonly isError = signal(false);
  readonly distroStates = DISTRO_STATES;
  readonly reasonCodes = REASON_CODES;
  readonly previewCounts = PREVIEW_COUNTS;
  readonly blockedCounts = BLOCKED_COUNTS;
  readonly todayValue = localDate();
  readonly maxDate = localDate(180);
  readonly form = { name: '', agentUUID: '', vulnCode: '', package: '', osId: '', osVersionId: '', maxCvss: null as number | null, reasonCode: 'no_vendor_fix' as string, reason: '', compensatingControl: '', validUntil: localDate(90), distroState: '' as string };
  readonly canList = () => Number(this.account()?.Vulnerabilities) === 1;
  readonly canManage = () => Number(this.account()?.VulnRules) === 1;

  constructor() { effect(() => { const account = this.account(); if (account) void this.load(); }); }

  private endpoint(): string { return `customer-portal/cyber-security/accounts/${encodeURIComponent(this.account()!.CyaUUID)}/risk-rules`; }
  private payload() {
    return {
      ...this.form,
      agentUUID: this.form.agentUUID || null,
      distroState: this.form.distroState || null,
      compensatingControl: this.form.reasonCode === 'compensating_control' ? this.form.compensatingControl.trim() : null,
      maxCvss: this.form.maxCvss === null ? null : Number(this.form.maxCvss),
    };
  }
  private fail(key: string) { this.isError.set(true); this.message.set(this.transloco.translate(key)); }
  private ok(text: string) { this.isError.set(false); this.message.set(text); }
  async load() {
    if (!this.canList()) { this.rules.set([]); return; }
    try { this.rules.set((await this.api.get<ApiEnvelope<{ items: Rule[] }>>(`${this.endpoint()}?status=`)).data?.items ?? []); } catch { this.rules.set([]); this.fail('security.riskRules.loadFailed'); }
  }
  criteria(rule: Rule): string { return [rule.vulnCode, rule.package, rule.osId && `${rule.osId}${rule.osVersionId ? ` ${rule.osVersionId}` : ''}`, rule.maxCvss === null ? null : `CVSS ≤ ${rule.maxCvss}`].filter(Boolean).join(' · ') || '—'; }
  async previewRule() {
    if (!this.canManage()) return;
    this.message.set(null);
    try { this.preview.set((await this.api.post<ApiEnvelope<Preview>>(`${this.endpoint()}/preview`, this.payload())).data ?? null); } catch { this.preview.set(null); this.fail('security.riskRules.previewFailed'); }
  }
  async create() {
    if (!this.canManage()) return;
    this.message.set(null);
    if (this.form.name.trim().length < 3 || this.form.reason.trim().length < 5 || (this.form.reasonCode === 'compensating_control' && this.form.compensatingControl.trim().length < 10)) { this.fail('security.riskRules.invalid'); return; }
    try {
      const response = await this.api.post<ApiEnvelope<Created>>(`${this.endpoint()}`, this.payload());
      this.editing.set(false);
      this.preview.set(null);
      await this.load();
      this.ok(this.transloco.translate('security.riskRules.created', { count: response?.data?.acceptedFindings ?? 0 }));
    } catch { this.fail('security.riskRules.createFailed'); }
  }
  async revoke(rule: Rule) {
    if (!this.canManage() || !ruleCanRevoke(rule)) return;
    if (!window.confirm(this.transloco.translate('security.riskRules.revokeConfirm'))) return;
    this.message.set(null);
    try { await this.api.post(`${this.endpoint()}/${encodeURIComponent(rule.ruleUUID)}/revoke`); await this.load(); this.ok(this.transloco.translate('security.riskRules.revoked')); } catch { this.fail('security.riskRules.revokeFailed'); }
  }
}
