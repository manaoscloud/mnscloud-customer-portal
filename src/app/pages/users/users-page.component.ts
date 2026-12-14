import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { AuthService } from '../../core/auth/auth.service';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import { PortalMember, PortalTeamService } from '../../services/portal-team.service';
import { UsersConfirmData, UsersConfirmDialogComponent } from './users-confirm-dialog.component';
import { UsersDialogComponent, UsersDialogResult } from './users-dialog.component';
import { UsersRulesDialogComponent } from './users-rules-dialog.component';
import { KeyWithParams, canAddMember, canDeleteMember, canUpdateMember, isActiveMember, isOn, memberDisplay, statusBody, teamErrorKey } from './users';

/** Team members of the customer account: who can sign in to the portal and what each may do. */
@Component({
  selector: 'mcp-users-page',
  imports: [DatePipe, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <span class="eyebrow">{{ 'users.eyebrow' | transloco }}</span>
          <h1>{{ 'users.title' | transloco }}</h1>
          <p>{{ 'users.subtitle' | transloco }}</p>
        </div>
        @if (canAdd()) { <button matButton="filled" type="button" (click)="add()"><mat-icon>person_add</mat-icon>{{ 'users.add' | transloco }}</button> }
      </header>
      @if (notice(); as n) { <p class="card notice" role="status">{{ n.key | transloco: n.params }}</p> }
      @if (error(); as e) { <p class="card error" role="alert">{{ e.key | transloco: e.params }}</p> }
      @if (loading()) { <p class="card">{{ 'users.loading' | transloco }}</p> }
      @else if (members().length === 0) { <p class="card">{{ 'users.empty' | transloco }}</p> }
      @else {
        <div class="table-wrap card">
          <table>
            <thead><tr>
              <th>{{ 'users.name' | transloco }}</th><th>{{ 'users.email' | transloco }}</th><th>{{ 'users.login' | transloco }}</th>
              <th>{{ 'users.role' | transloco }}</th><th>{{ 'users.status' | transloco }}</th><th>{{ 'users.lastLogin' | transloco }}</th>
              <th><span class="sr-only">{{ 'users.actions' | transloco }}</span></th>
            </tr></thead>
            <tbody>
              @for (member of members(); track member.PortalUserUUID) {
                <tr>
                  <td>{{ display(member).name }}</td>
                  <td>{{ display(member).email }}</td>
                  <td>{{ member.Username }}</td>
                  <td><span class="chip">{{ 'role.' + member.Role | transloco }}</span></td>
                  <td>{{ (active(member) ? 'users.active' : 'users.disabled') | transloco }}</td>
                  <td>{{ member.LastLoginAt ? (member.LastLoginAt | date: 'short') : ('users.never' | transloco) }}</td>
                  <td class="actions">
                    @if (canUpdate(member)) {
                      <button matIconButton type="button" [attr.aria-label]="'users.edit' | transloco" [title]="'users.edit' | transloco" (click)="edit(member)"><mat-icon>edit</mat-icon></button>
                      <button matIconButton type="button" [attr.aria-label]="'users.permissions' | transloco" [title]="'users.permissions' | transloco" (click)="rules(member)"><mat-icon>tune</mat-icon></button>
                      <button matIconButton type="button" [attr.aria-label]="'users.resend' | transloco" [title]="'users.resend' | transloco" (click)="resend(member)"><mat-icon>forward_to_inbox</mat-icon></button>
                      <button matIconButton type="button" [attr.aria-label]="(active(member) ? 'users.disable' : 'users.enable') | transloco" [title]="(active(member) ? 'users.disable' : 'users.enable') | transloco" (click)="toggle(member)"><mat-icon>{{ active(member) ? 'person_off' : 'how_to_reg' }}</mat-icon></button>
                    }
                    @if (canDelete(member)) {
                      <button matIconButton type="button" [attr.aria-label]="'users.remove' | transloco" [title]="'users.remove' | transloco" (click)="remove(member)"><mat-icon>delete</mat-icon></button>
                    } @else if (primary(member)) {
                      <span class="meta">{{ 'users.primary' | transloco }}</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: [`
    .page-header { align-items: center; } .page-header button { flex: none; }
    .card { padding: 16px; border: 1px solid var(--mat-sys-outline-variant, #ccc); border-radius: 8px; }
    .table-wrap { overflow: auto; padding: 0; }
    table { border-collapse: collapse; width: 100%; min-width: 780px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid var(--mat-sys-outline-variant, #ccc); text-align: left; }
    .chip { border-radius: 999px; padding: 3px 10px; background: var(--mat-sys-secondary-container, #e8def8); white-space: nowrap; }
    .actions { white-space: nowrap; text-align: right; } .meta { color: var(--mat-sys-on-surface-variant, #49454f); }
    .error { color: var(--mat-sys-error, #b3261e); } .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  `],
})
export class UsersPageComponent {
  private readonly service = inject(PortalTeamService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(PortalI18nService);
  private readonly snackBar = inject(MatSnackBar);
  readonly members = signal<PortalMember[]>([]);
  readonly loading = signal(true);
  readonly error = signal<KeyWithParams | null>(null);
  readonly notice = signal<KeyWithParams | null>(null);
  private readonly callerRole = computed(() => this.auth.user()?.role ?? null);

  constructor() { void this.load(); }

  async load() {
    this.loading.set(true); this.error.set(null);
    try { this.members.set(await this.service.list()); }
    catch (error) { this.error.set(teamErrorKey(error)); }
    finally { this.loading.set(false); }
  }

  active(member: PortalMember) { return isActiveMember(member); }
  canAdd() { return canAddMember(this.callerRole()); }
  canUpdate(member: PortalMember) { return canUpdateMember(member, this.callerRole()); }
  canDelete(member: PortalMember) { return canDeleteMember(member, this.callerRole()); }
  primary(member: PortalMember) { return isOn(member.IsPrimary); }
  display(member: PortalMember) { return memberDisplay(member, this.auth.user()); }

  add() {
    this.dialog.open<UsersDialogComponent, unknown, UsersDialogResult>(UsersDialogComponent, { data: { callerRole: this.callerRole() }, autoFocus: 'dialog' })
      .afterClosed().subscribe((result) => {
        if (!result) return;
        // EmailSent absent (older API) counts as sent: the server decides.
        const sent = result.member.EmailSent === undefined || isOn(result.member.EmailSent);
        if (sent) this.say('users.sent', { email: result.member.Email ?? '' });
        else this.say('users.emailNotSent');
        void this.load();
      });
  }

  edit(member: PortalMember) {
    this.dialog.open<UsersDialogComponent, unknown, UsersDialogResult>(UsersDialogComponent, { data: { callerRole: this.callerRole(), member }, autoFocus: 'dialog' })
      .afterClosed().subscribe((result) => { if (result) { this.say('users.saved'); void this.load(); } });
  }

  rules(member: PortalMember) {
    this.dialog.open(UsersRulesDialogComponent, { data: { memberUUID: member.PortalUserUUID, name: this.display(member).name }, autoFocus: 'dialog' });
  }

  toggle(member: PortalMember) {
    const disabling = this.active(member);
    this.confirm({
      titleKey: disabling ? 'users.confirm.disableTitle' : 'users.confirm.enableTitle', messageKey: disabling ? 'users.confirm.disable' : 'users.confirm.enable',
      params: { name: this.display(member).name }, confirmKey: disabling ? 'users.disable' : 'users.enable',
      action: () => this.service.update(member.PortalUserUUID, statusBody(member, !disabling)),
    }, 'users.saved');
  }

  remove(member: PortalMember) {
    this.confirm({
      titleKey: 'users.confirm.removeTitle', messageKey: 'users.confirm.remove', params: { name: this.display(member).name }, confirmKey: 'users.remove',
      action: () => this.service.remove(member.PortalUserUUID),
    }, 'users.removed');
  }

  resend(member: PortalMember) {
    const { name, email } = this.display(member);
    this.confirm({
      titleKey: 'users.confirm.resendTitle', messageKey: 'users.confirm.resend', params: { name }, confirmKey: 'users.resend',
      action: () => this.service.resend(member.PortalUserUUID),
    }, 'users.resent', { email });
  }

  private confirm(data: UsersConfirmData, doneKey: string, doneParams?: Record<string, string>) {
    this.dialog.open<UsersConfirmDialogComponent, UsersConfirmData, boolean>(UsersConfirmDialogComponent, { data })
      .afterClosed().subscribe((done) => { if (done) { this.say(doneKey, doneParams); void this.load(); } });
  }

  private say(key: string, params?: Record<string, string>) {
    this.notice.set({ key, params });
    this.snackBar.open(this.i18n.t(key, params), this.i18n.t('common.ok'), { duration: 6000 });
  }
}
