import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckbox, MatCheckboxModule } from '@angular/material/checkbox';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalRule, PortalTeamService } from '../../services/portal-team.service';
import { KeyWithParams, isOn, ruleGroups, teamErrorKey } from './users';

export type UsersRulesData = { memberUUID: string; name: string };

@Component({
  selector: 'mcp-users-rules-dialog',
  imports: [MatDialogModule, MatButtonModule, MatCheckboxModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'users.permissionsTitle' | transloco: { name: data.name } }}</h2>
    <mat-dialog-content>
      <p class="note">{{ 'users.permissionsHint' | transloco }}</p>
      @if (loading()) { <p>{{ 'users.loading' | transloco }}</p> }
      @else if (groups().length === 0) { <p>{{ 'users.noRules' | transloco }}</p> }
      @for (group of groups(); track group.module) {
        <h3>{{ group.module }}</h3>
        @for (rule of group.rules; track rule.RuleCode) {
          <mat-checkbox [checked]="allowed(rule)" [disabled]="!editable(rule) || saving() === rule.RuleCode" (change)="toggle(rule, $event.checked, $event.source)">{{ rule.Description }}</mat-checkbox>
        }
      }
      @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions><button matButton type="button" mat-dialog-close>{{ 'users.close' | transloco }}</button></mat-dialog-actions>
  `,
  styles: [`mat-dialog-content { min-width: min(480px, 80vw); } h3 { margin: 16px 0 4px; } mat-checkbox { display: block; } .note { margin: 0; color: var(--mat-sys-on-surface-variant, #49454f); } .error { color: var(--mat-sys-error, #b3261e); } mat-dialog-actions { justify-content: flex-end; }`],
})
export class UsersRulesDialogComponent {
  readonly data = inject<UsersRulesData>(MAT_DIALOG_DATA);
  private readonly service = inject(PortalTeamService);
  readonly loading = signal(true);
  readonly saving = signal('');
  readonly error = signal<KeyWithParams | null>(null);
  readonly rules = signal<PortalRule[]>([]);
  readonly groups = computed(() => ruleGroups(this.rules()));
  constructor() { void this.load(); }
  allowed(rule: PortalRule) { return isOn(rule.Allowed); }
  editable(rule: PortalRule) { return isOn(rule.Editable); }
  async load() {
    try { this.rules.set(await this.service.rules(this.data.memberUUID)); }
    catch (error) { this.error.set(teamErrorKey(error)); }
    finally { this.loading.set(false); }
  }
  async toggle(rule: PortalRule, allowed: boolean, box: MatCheckbox) {
    this.saving.set(rule.RuleCode); this.error.set(null);
    try {
      await this.service.setRule(this.data.memberUUID, rule.RuleCode, allowed);
      this.rules.update((all) => all.map((r) => (r.RuleCode === rule.RuleCode ? { ...r, Allowed: allowed ? 1 : 0 } : r)));
    } catch (error) {
      this.error.set(teamErrorKey(error));
      box.checked = this.allowed(rule); // back to the stored value
    } finally { this.saving.set(''); }
  }
}
