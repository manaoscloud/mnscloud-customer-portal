import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { RouterLink } from '@angular/router';
import {
  GRANT_FLAGS, GrantDraft, GrantFlag, accessVisibility, customerUsers, findGrant, fullAccessUsers, grantBody, grantDraft, matrixCellKey, matrixFolders, setGrantFlag,
} from './ged-access';
import { GedAccount, GedDossier, GedPortalGrant, GedPortalUser, GedReviewItem, gedErrorKey } from './ged-manage';
import { GedManageService } from './ged-manage.service';
import { GedReviewDialogComponent } from './ged-review-dialog.component';

type Tab = 'permissions' | 'approvals';

/** "Permissões" (who sees and acts on which folder) and "Aprovações" (review queue) of a customer-mode account. */
@Component({
  selector: 'mcp-ged-access-panel',
  imports: [DatePipe, RouterLink, MatButtonModule, MatCheckboxModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible().permissions || visible().approvals) {
      <section class="panel" [attr.aria-label]="'ged.access.title' | transloco">
        <div class="tabs" role="tablist">
          @if (visible().permissions) {
            <button matButton type="button" role="tab" [class.on]="tab() === 'permissions'" [attr.aria-selected]="tab() === 'permissions'" (click)="tab.set('permissions')">
              <mat-icon>lock_person</mat-icon>{{ 'ged.access.permissions' | transloco }}</button>
          }
          @if (visible().approvals) {
            <button matButton type="button" role="tab" [class.on]="tab() === 'approvals'" [attr.aria-selected]="tab() === 'approvals'" (click)="tab.set('approvals')">
              <mat-icon>fact_check</mat-icon>{{ 'ged.access.approvals' | transloco }}@if (queue().length) { ({{ queue().length }}) }</button>
          }
        </div>
        @if (error(); as e) { <p class="card error" role="alert">{{ e.key | transloco: e.params }}</p> }

        @if (tab() === 'permissions' && visible().permissions) {
          <p class="meta">{{ 'ged.access.hint' | transloco }}</p>
          @if (admins().length) {
            <p class="meta"><mat-icon inline>verified_user</mat-icon> {{ 'ged.access.fullAccess' | transloco }}: {{ adminNames() }}</p>
          }
          @if (users().length === 0) { <p class="card">{{ 'ged.access.noUsers' | transloco }} <a routerLink="/users">{{ 'ged.access.manageUsers' | transloco }}</a></p> }
          @else if (folders().length === 0) { <p class="card">{{ 'ged.access.noFolders' | transloco }}</p> }
          @for (user of users(); track user.PortalUserUUID) {
            <article class="card user">
              <h3>{{ user.Name }} <small>{{ user.Email }}</small></h3>
              <div class="scroll"><table>
                <thead><tr><th scope="col">{{ 'ged.access.folder' | transloco }}</th>
                  @for (flag of flags; track flag) { <th scope="col">{{ ('ged.access.' + flag) | transloco }}</th> }</tr></thead>
                <tbody>
                  @for (folder of folders(); track folder.DossierUUID) {
                    <tr><th scope="row">{{ folder.Name }}</th>
                      @for (flag of flags; track flag) {
                        <td><mat-checkbox [checked]="cell(folder, user)[flag]" [disabled]="saving() === key(folder, user)"
                          [attr.aria-label]="folder.Name + ' - ' + user.Name + ' - ' + (('ged.access.' + flag) | transloco)"
                          (change)="change(folder, user, flag, $event.checked)" /></td>
                      }
                    </tr>
                  }
                </tbody></table></div>
            </article>
          }
        }

        @if (tab() === 'approvals' && visible().approvals) {
          @if (queue().length === 0) { <p class="card">{{ 'ged.review.empty' | transloco }}</p> }
          @for (item of queue(); track item.DocumentUUID) {
            <article class="card row">
              <div><strong>{{ item.Title }}</strong>
                <p class="meta">{{ item.DossierName }} · {{ item.TypeName }} · {{ item.UploaderName }} · {{ item.DateUpdated | date: 'short' }}</p></div>
              <button matButton="filled" type="button" (click)="decide(item)"><mat-icon>rate_review</mat-icon>{{ 'ged.review.decide' | transloco }}</button>
            </article>
          }
        }
      </section>
    }
  `,
  styles: [`
    .panel { display: grid; gap: 12px; margin: 16px 0 24px; }
    .tabs { display: flex; flex-wrap: wrap; gap: 8px; border-bottom: 1px solid var(--mat-sys-outline-variant, #ccc); }
    .on { background: var(--mat-sys-secondary-container, #e8def8); }
    .card { padding: 12px 16px; border: 1px solid var(--mat-sys-outline-variant, #ccc); border-radius: 8px; }
    .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .row > div { min-width: 0; flex: 1 1 220px; overflow-wrap: anywhere; }
    .meta { margin: 4px 0; opacity: .8; } h3 { margin: 0 0 8px; font-size: 1rem; } h3 small { opacity: .7; font-weight: normal; }
    .scroll { overflow-x: auto; } table { border-collapse: collapse; width: 100%; }
    th, td { padding: 4px 8px; text-align: left; border-bottom: 1px solid var(--mat-sys-outline-variant, #ccc); } td { white-space: nowrap; }
    .error { color: var(--mat-sys-error, #b3261e); }
  `],
})
export class GedAccessPanelComponent {
  private readonly manage = inject(GedManageService);
  private readonly dialog = inject(MatDialog);
  readonly account = input.required<GedAccount>();
  /** A review changed the documents: the page reloads its list. */
  readonly changed = output<void>();
  readonly folders = signal<GedDossier[]>([]);
  readonly allUsers = signal<GedPortalUser[]>([]);
  readonly grants = signal<GedPortalGrant[]>([]);
  readonly queue = signal<GedReviewItem[]>([]);
  readonly tab = signal<Tab>('permissions');
  readonly saving = signal('');
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  readonly flags = GRANT_FLAGS;
  readonly visible = computed(() => accessVisibility(this.account()));
  readonly users = computed(() => customerUsers(this.allUsers()));
  readonly admins = computed(() => fullAccessUsers(this.allUsers()));
  readonly adminNames = computed(() => this.admins().map((u) => u.Name).join(', '));
  readonly key = (folder: GedDossier, user: GedPortalUser) => matrixCellKey(folder.DossierUUID, user.PortalUserUUID);

  constructor() {
    effect(() => {
      const visible = this.visible();
      if (!visible.permissions && visible.approvals) this.tab.set('approvals');
      void this.load(this.account().AccountUUID);
    });
  }

  cell(folder: GedDossier, user: GedPortalUser): GrantDraft {
    return grantDraft(findGrant(this.grants(), folder.DossierUUID, user.PortalUserUUID));
  }

  async load(accountUUID = this.account().AccountUUID) {
    this.error.set(null);
    const visible = this.visible();
    try {
      if (visible.permissions) {
        const [folders, users, grants] = await Promise.all([this.manage.dossiers(accountUUID), this.manage.portalUsers(accountUUID), this.manage.grants(accountUUID)]);
        this.folders.set(matrixFolders(folders)); this.allUsers.set(users); this.grants.set(grants);
      }
      if (visible.approvals) this.queue.set(await this.manage.reviewQueue(accountUUID));
    } catch (e) { this.error.set(gedErrorKey(e)); }
  }

  async change(folder: GedDossier, user: GedPortalUser, flag: GrantFlag, value: boolean) {
    const grant = findGrant(this.grants(), folder.DossierUUID, user.PortalUserUUID);
    const draft = setGrantFlag(this.cell(folder, user), flag, value);
    this.saving.set(this.key(folder, user)); this.error.set(null);
    try {
      await this.manage.saveGrant(folder.DossierUUID, user.PortalUserUUID, grantBody(draft, grant));
    } catch (e) { this.error.set(gedErrorKey(e)); }
    finally {
      // Always reload: a revision conflict shows what the other person saved, a success shows the stored flags.
      try { this.grants.set(await this.manage.grants(this.account().AccountUUID)); } catch (e) { this.error.set(gedErrorKey(e)); }
      this.saving.set('');
    }
  }

  decide(item: GedReviewItem) {
    this.dialog.open(GedReviewDialogComponent, { data: { item }, width: '560px', maxWidth: '95vw', autoFocus: 'dialog' }).afterClosed().subscribe(async (done) => {
      // A decision or a conflict (409) both leave the queue stale: reload it.
      if (done === true) this.changed.emit();
      if (done === true || done === undefined) await this.reloadQueue();
    });
  }
  private async reloadQueue() {
    try { this.queue.set(await this.manage.reviewQueue(this.account().AccountUUID)); } catch (e) { this.error.set(gedErrorKey(e)); }
  }
}
