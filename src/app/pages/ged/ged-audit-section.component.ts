import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { GedAccount, gedErrorKey } from './ged-manage';
import { GedAudit, GedAuditVerify } from './ged-retention';
import { GedManageService } from './ged-manage.service';

@Component({
  selector: 'mcp-ged-audit-section', imports: [DatePipe, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslocoPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="section" [attr.aria-label]="'ged.audit.title' | transloco"><div class="toolbar"><h2>{{ 'ged.audit.title' | transloco }}</h2><button matButton="outlined" type="button" (click)="verify()" [disabled]="loading()">{{ 'ged.audit.verify' | transloco }}</button></div>
    <div class="filters"><mat-form-field><mat-label>{{ 'ged.audit.action' | transloco }}</mat-label><input matInput [(ngModel)]="action" (change)="loadFirst()" /></mat-form-field><mat-form-field><mat-label>{{ 'ged.audit.document' | transloco }}</mat-label><input matInput [(ngModel)]="documentUUID" (change)="loadFirst()" /></mat-form-field><mat-form-field><mat-label>{{ 'ged.audit.from' | transloco }}</mat-label><input matInput type="date" [(ngModel)]="from" (change)="loadFirst()" /></mat-form-field><mat-form-field><mat-label>{{ 'ged.audit.to' | transloco }}</mat-label><input matInput type="date" [(ngModel)]="to" (change)="loadFirst()" /></mat-form-field></div>
    @if (verification(); as result) { <p class="card" role="status">{{ (result.Valid ? 'ged.audit.valid' : 'ged.audit.invalid') | transloco }} · {{ 'ged.audit.checked' | transloco }}: {{ result.CheckedAccountEvents }}@if (result.FirstBrokenAt) { · {{ result.FirstBrokenAt | date:'short' }} }</p> }
    @if (error(); as e) { <p class="error" role="alert">{{ e.key | transloco: e.params }}</p> } @if (loading()) { <p role="status">{{ 'ged.loading' | transloco }}</p> } @else if (!items().length) { <p class="card">{{ 'ged.audit.empty' | transloco }}</p> }
    @for (item of items(); track item.RdaUUID) { <article class="card row"><div><strong>{{ item.RdaAction }}</strong><p class="meta">{{ item.RdaDateCreated | date:'short' }} · {{ ('ged.audit.actor.' + actorKey(item.RdaActorKind)) | transloco }} · {{ item.ActorDisplay }}</p><p class="meta">{{ item.RdcTitle || ('ged.audit.accountEvent' | transloco) }}{{ item.RdvVersion ? ' · ' + item.RdvVersion : '' }}</p></div></article> }
    <nav class="pagination"><button matButton type="button" (click)="page(-1)" [disabled]="offset() === 0 || loading()">{{ 'ged.previous' | transloco }}</button><button matButton type="button" (click)="page(1)" [disabled]="offset() + limit >= total() || loading()">{{ 'ged.next' | transloco }}</button></nav>
  </section>`,
  styles: [`.section{display:grid;gap:12px}.toolbar,.filters,.pagination{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.toolbar{justify-content:space-between}.filters mat-form-field{flex:1 1 160px}.row{padding:16px}.meta{opacity:.8;margin:4px 0}.error{color:var(--mat-sys-error)}.pagination{justify-content:flex-end}`],
})
export class GedAuditSectionComponent {
  readonly account = input.required<GedAccount>(); private readonly manage = inject(GedManageService);
  readonly items = signal<GedAudit[]>([]); readonly total = signal(0); readonly offset = signal(0); readonly loading = signal(false); readonly error = signal<{key:string;params?:Record<string,string>}|null>(null); readonly verification = signal<GedAuditVerify|null>(null); readonly limit = 20;
  action=''; documentUUID=''; from=''; to=''; constructor() { void this.load(); }
  actorKey(kind: string): string { const value = (kind ?? '').toLowerCase(); return value === 'portal' ? 'member' : value === 'staff' ? 'staff' : 'system'; }
  async load() { this.loading.set(true); this.error.set(null); try { const page = await this.manage.audit(this.account().AccountUUID, { action:this.action, documentUUID:this.documentUUID, from:this.from, to:this.to }, this.limit, this.offset()); this.items.set(page.items); this.total.set(page.total); } catch(e) { this.error.set(gedErrorKey(e)); } finally { this.loading.set(false); } }
  loadFirst() { this.offset.set(0); void this.load(); }
  page(direction:number) { this.offset.update(v=>Math.max(0,v+direction*this.limit)); void this.load(); }
  async verify() { try { this.verification.set(await this.manage.verifyAudit(this.account().AccountUUID)); } catch(e) { this.error.set(gedErrorKey(e)); } }
}
