import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalMember, PortalTeamService } from '../../services/portal-team.service';
import { KeyWithParams, createBody, isActiveMember, roleOptions, teamErrorKey, updateBody, validMemberForm } from './users';

export type UsersDialogData = { callerRole: string | null; member?: PortalMember };
/** What the dialog closes with: the saved member (create returns EmailSent) or nothing when cancelled. */
export type UsersDialogResult = { member: PortalMember; created: boolean };

@Component({
  selector: 'mcp-users-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ (data.member ? 'users.editTitle' : 'users.addTitle') | transloco }}</h2>
    <mat-dialog-content>
      <form class="form" id="users-member-form" (ngSubmit)="save()">
        @if (!data.member) { <p class="note">{{ 'users.generatedNote' | transloco }}</p> }
        <mat-form-field><mat-label>{{ 'users.name' | transloco }}</mat-label>
          <input matInput name="name" [(ngModel)]="name" maxlength="150" required [disabled]="busy()" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.email' | transloco }}</mat-label>
          <input matInput type="email" name="email" [(ngModel)]="email" maxlength="254" required [disabled]="busy()" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.role' | transloco }}</mat-label>
          <mat-select name="role" [(ngModel)]="role" [disabled]="busy()">
            @for (option of roles; track option) { <mat-option [value]="option">{{ 'role.' + option | transloco }}</mat-option> }
          </mat-select></mat-form-field>
        @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" mat-dialog-close [disabled]="busy()">{{ 'users.cancel' | transloco }}</button>
      <button matButton="filled" type="submit" form="users-member-form" [disabled]="busy() || !valid()">{{ 'users.save' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.form { display: grid; gap: 8px; min-width: min(420px, 80vw); } .note { margin: 0; color: var(--mat-sys-on-surface-variant, #49454f); } .error { color: var(--mat-sys-error, #b3261e); margin: 0; } mat-dialog-actions { justify-content: flex-end; gap: 8px; }`],
})
export class UsersDialogComponent {
  readonly data = inject<UsersDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<UsersDialogComponent, UsersDialogResult>>(MatDialogRef);
  private readonly service = inject(PortalTeamService);
  readonly busy = signal(false);
  readonly error = signal<KeyWithParams | null>(null);
  readonly roles = roleOptions(this.data.callerRole, this.data.member?.Role);
  name = this.data.member?.Name ?? '';
  email = this.data.member?.Email ?? '';
  role = this.data.member?.Role ?? 'CUSTOMER_USER';
  // Generated once per dialog so a retry after a lost response stays idempotent.
  private readonly uuid = crypto.randomUUID().replaceAll('-', '').toUpperCase();

  valid() { return validMemberForm({ name: this.name, email: this.email, role: this.role }); }

  async save() {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true); this.error.set(null);
    const form = { name: this.name, email: this.email, role: this.role };
    try {
      const member = this.data.member;
      const saved = member
        ? await this.service.update(member.PortalUserUUID, updateBody(form, isActiveMember(member)))
        : await this.service.create(createBody(form, this.uuid));
      this.ref.close({ member: saved, created: !member });
    } catch (error) { this.error.set(teamErrorKey(error)); }
    finally { this.busy.set(false); }
  }
}
