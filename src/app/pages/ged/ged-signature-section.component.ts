import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';
import { PendingSignature, sha256Hex, signatureFileName, signerStateKey } from './ged-signature';
import { GedSignatureDialogComponent, GedSignatureDialogResult } from './ged-signature-dialog.component';
import { unwrap } from './ged-upload';

@Component({
  selector: 'mcp-ged-signature-section',
  imports: [DatePipe, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (items().length > 0 || resultKey()) {
      <section class="signatures" [attr.aria-label]="'ged.signatures.title' | transloco">
        <h2>{{ 'ged.signatures.title' | transloco }}</h2>
        @if (resultKey(); as key) { <p class="card result" role="status">{{ key | transloco }}</p> }
        @if (viewError()) { <p class="card" role="alert">{{ 'ged.signatures.viewError' | transloco }}</p> }
        <div class="list">
          @for (item of items(); track item.GsgUUID) {
            <article class="card item">
              <div><strong>{{ item.RdcTitle }}</strong>
                <p class="meta">{{ item.RdtName }}@if (item.GacName) { · {{ item.GacName }} }</p>
                @if (item.GsrMessage) { <p class="meta">{{ item.GsrMessage }}</p> }
                @if (item.GsrDueDate) { <p class="meta">{{ 'ged.signatures.due' | transloco }}: {{ item.GsrDueDate | date: 'shortDate' : 'UTC' }}</p> }
                @if (item.GsgTokenExpiresAt) { <p class="meta">{{ 'ged.signatures.expires' | transloco }}: {{ item.GsgTokenExpiresAt | date: 'short' }}</p> }
                @if (!hashes()[item.GsgUUID]) { <p class="meta">{{ 'ged.signatures.error.notOpened' | transloco }}</p> }
                @for (signer of item.signers ?? []; track $index) {
                  <p class="meta">{{ signer.name }}: {{ signerStateKey(signer.state) | transloco }}</p>
                }</div>
              <div class="actions">
                <button matButton="outlined" type="button" (click)="view(item)" [disabled]="viewing() !== null"><mat-icon>visibility</mat-icon>{{ 'ged.signatures.view' | transloco }}</button>
                <button matButton="filled" type="button" (click)="act(item, 'sign')" [disabled]="!hashes()[item.GsgUUID]"><mat-icon>draw</mat-icon>{{ 'ged.signatures.sign' | transloco }}</button>
                <button matButton type="button" (click)="act(item, 'decline')">{{ 'ged.signatures.decline' | transloco }}</button>
              </div>
            </article>
          }
        </div>
      </section>
    }
  `,
  styles: [`
    .signatures { margin-bottom: 24px; display: grid; gap: 12px; } h2 { margin: 0; font-size: 1.2rem; }
    .list { display: grid; gap: 12px; }
    .item { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 16px; }
    .item > div:first-child { min-width: 0; flex: 1 1 220px; overflow-wrap: anywhere; } .meta { margin: 4px 0 0; opacity: .8; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; } .result { padding: 12px 16px; margin: 0; }
  `],
})
export class GedSignatureSectionComponent {
  private readonly api = inject(ApiService);
  private readonly dialog = inject(MatDialog);
  /** Emitted after a sign or decline so the page can refresh its documents list. */
  readonly changed = output<void>();
  readonly items = signal<PendingSignature[]>([]);
  readonly resultKey = signal<string | null>(null);
  readonly viewError = signal(false);
  readonly viewing = signal<string | null>(null);
  /** SHA-256 of the bytes each signer opened with "Ver documento"; signing needs it. */
  readonly hashes = signal<Record<string, string>>({});
  readonly signerStateKey = signerStateKey;

  constructor() { void this.load(); }

  /** A failure or a 403 hides the section: the list simply stays empty. */
  async load() {
    try {
      const body = unwrap<{ items?: PendingSignature[] }>(await this.api.get('customer-portal/ged/signatures?limit=50&offset=0'));
      this.items.set(body?.items ?? []);
    } catch { this.items.set([]); }
  }
  async view(item: PendingSignature) {
    if (this.viewing()) return;
    this.viewing.set(item.GsgUUID); this.viewError.set(false);
    try {
      const blob = await this.api.getBlob(`customer-portal/ged/signatures/${encodeURIComponent(item.GsgUUID)}/document`);
      const hash = await sha256Hex(blob);
      this.hashes.update((current) => ({ ...current, [item.GsgUUID]: hash }));
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url; link.download = signatureFileName(item.RdcTitle); link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { this.viewError.set(true); }
    finally { this.viewing.set(null); }
  }
  act(item: PendingSignature, action: 'sign' | 'decline') {
    this.dialog.open(GedSignatureDialogComponent, { width: '520px', maxWidth: '95vw', autoFocus: 'dialog', data: { item, action, seenSha256: this.hashes()[item.GsgUUID] ?? null } })
      .afterClosed().subscribe((result?: GedSignatureDialogResult) => {
        if (!result) return;
        this.resultKey.set(result.resultKey);
        void this.load();
        this.changed.emit();
      });
  }
}
