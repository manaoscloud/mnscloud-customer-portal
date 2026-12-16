import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { GedAccount, gedErrorKey, isOn } from './ged-manage';
import { canDecide, GedRetention, holdLabel, isDue, RetentionFilter } from './ged-retention';
import { GedManageService } from './ged-manage.service';
import { GedRetentionActionDialogComponent, GedRetentionAction } from './ged-retention-action-dialog.component';

@Component({
  selector: 'mcp-ged-retention-section',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="section" [attr.aria-label]="'ged.retention.title' | transloco"><div class="toolbar"><h2>{{ 'ged.retention.title' | transloco }}</h2>
    <mat-select class="filter" [value]="filter()" (valueChange)="setFilter($event)"><mat-option value="all">{{ 'ged.retention.filter.all' | transloco }}</mat-option><mat-option value="due">{{ 'ged.retention.filter.due' | transloco }}</mat-option><mat-option value="hold">{{ 'ged.retention.filter.hold' | transloco }}</mat-option><mat-option value="requested">{{ 'ged.retention.filter.requested' | transloco }}</mat-option></mat-select></div>
    @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> } @if (loading()) { <p role="status">{{ 'ged.loading' | transloco }}</p> } @else if (!items().length) { <p class="card">{{ 'ged.retention.empty' | transloco }}</p> }
    @for (item of items(); track item.RdcUUID) { <article class="card row"><div class="details"><h3>{{ item.RdcTitle }}</h3><p class="meta">{{ item.RdtName || ('ged.retention.noType' | transloco) }} · {{ item.RdtRetentionBasis || ('ged.retention.noBasis' | transloco) }}</p><p class="meta">{{ 'ged.retention.until' | transloco }}: {{ item.RdcRetentionUntil ? (item.RdcRetentionUntil | date:'shortDate':'UTC') : ('ged.retention.noPolicy' | transloco) }}</p>
      @if (holdLabel(item); as hold) { <span class="chip" [class.reseller]="hold === 'reseller'"><mat-icon inline>lock</mat-icon>{{ ('ged.retention.hold.' + hold) | transloco }}{{ item.RdcCustomerHoldAt || item.RdcLegalHoldAt ? ' · ' + ((item.RdcCustomerHoldAt || item.RdcLegalHoldAt) | date:'shortDate':'UTC') : '' }}</span> }
      @if (item.RdcCustomerHold && item.RdcCustomerHoldReason) { <p class="meta">{{ item.RdcCustomerHoldReason }}</p> }
      @if (item.RdcDisposalState) { <p class="meta"><span class="chip"><mat-icon inline>delete_outline</mat-icon>{{ ('ged.retention.disposal.' + item.RdcDisposalState) | transloco }} · {{ item.RdcDisposalReason || '' }}</span></p> }</div>
      <div class="actions">@if (isOn(item.CanHold)) { <button matButton="outlined" type="button" (click)="hold(item)" [matTooltip]="item.RdcLegalHold ? ('ged.retention.disabled.resellerHold' | transloco) : ''" [disabled]="!!item.RdcLegalHold || busy()">{{ item.RdcCustomerHold ? ('ged.retention.removeHold' | transloco) : ('ged.retention.applyHold' | transloco) }}</button> }
        @if (isOn(item.CanRequestDisposal)) { <button matButton="outlined" type="button" (click)="act(item, 'request')" [disabled]="busy() || !isDue(item.RdcRetentionUntil)" [matTooltip]="!isDue(item.RdcRetentionUntil) ? ('ged.retention.disabled.notDue' | transloco) : ''">{{ 'ged.retention.request' | transloco }}</button> }
        @if (canDecide(item, currentUserUUID())) { <button matButton="filled" type="button" (click)="act(item, 'approve')" [disabled]="busy()">{{ 'ged.retention.approve' | transloco }}</button><button matButton="outlined" type="button" (click)="act(item, 'reject')" [disabled]="busy()">{{ 'ged.retention.reject' | transloco }}</button> }</div></article> }
    <nav class="pagination"><button matButton type="button" (click)="page(-1)" [disabled]="offset() === 0 || loading()">{{ 'ged.previous' | transloco }}</button><button matButton type="button" (click)="page(1)" [disabled]="offset() + limit >= total() || loading()">{{ 'ged.next' | transloco }}</button></nav>
  </section>`,
  styles: [`.section { display: grid; gap: 12px; } .toolbar, .pagination, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .toolbar { justify-content: space-between; } h2,h3 { margin: 0; } .filter { width: 180px; } .row { display:flex; justify-content:space-between; gap:16px; padding:16px; } .details { flex:1; min-width:220px; } .meta { opacity:.8; margin:4px 0; } .chip { display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:12px; background:var(--mat-sys-tertiary-container); } .chip.reseller { background:var(--mat-sys-secondary-container); } .error { color:var(--mat-sys-error); } .pagination { justify-content:flex-end; }`],
})
export class GedRetentionSectionComponent {
  readonly account = input.required<GedAccount>(); private readonly manage = inject(GedManageService); private readonly dialog = inject(MatDialog);
  readonly items = signal<GedRetention[]>([]); readonly total = signal(0); readonly offset = signal(0); readonly loading = signal(false); readonly error = signal<{key:string;params?:Record<string,string>}|null>(null); readonly filter = signal<RetentionFilter>('all'); readonly limit = 20; readonly busy = signal(false);
  readonly isOn = isOn; readonly isDue = isDue; readonly holdLabel = holdLabel; readonly canDecide = canDecide;
  currentUserUUID = () => { try { return JSON.parse(localStorage.getItem('mnscloud_customer_portal_user') ?? '{}')?.uuid ?? null; } catch { return null; } };
  constructor() { void this.load(); }
  async load() { this.loading.set(true); this.error.set(null); try { const page = await this.manage.retention(this.account().AccountUUID, this.filter(), this.limit, this.offset()); this.items.set(page.items); this.total.set(page.total); } catch (e) { this.error.set(gedErrorKey(e)); } finally { this.loading.set(false); } }
  setFilter(value: string) { this.filter.set(value as RetentionFilter); this.offset.set(0); void this.load(); }
  page(direction: number) { this.offset.update(v => Math.max(0, v + direction * this.limit)); void this.load(); }
  async hold(item: GedRetention) { await this.act(item, 'hold'); }
  async act(item: GedRetention, action: GedRetentionAction) { const ref = this.dialog.open(GedRetentionActionDialogComponent, { data: { item, action }, autoFocus: 'dialog' }); ref.afterClosed().subscribe(value => { if (value) void this.load(); }); }
}
