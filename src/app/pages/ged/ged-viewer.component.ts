import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ApiService } from '../../services/api.service';

export type GedViewerData = { documentUUID: string; versionUUID: string; title: string; pageCount: number };

/** Keeps a page number inside 1..count (previews are capped at 20 pages by the API). */
export function clampPage(page: number, count: number): number {
  return Math.min(Math.max(1, Math.trunc(page) || 1), Math.max(1, Math.trunc(count) || 1));
}

@Component({
  selector: 'mcp-ged-viewer',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      @if (error()) { <p role="alert">{{ 'ged.viewer.error' | transloco }}</p> }
      @else if (loading()) { <p role="status">{{ 'ged.viewer.loading' | transloco }}</p> }
      @if (imageUrl(); as url) { <img class="page" [src]="url" [alt]="data.title + ' - ' + page()" /> }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button matButton type="button" (click)="go(page() - 1)" [disabled]="page() <= 1 || loading()">
        <mat-icon>chevron_left</mat-icon>{{ 'ged.previous' | transloco }}
      </button>
      <span class="counter" aria-live="polite">{{ 'ged.viewer.page' | transloco: { page: page(), count: data.pageCount } }}</span>
      <button matButton type="button" (click)="go(page() + 1)" [disabled]="page() >= data.pageCount || loading()">
        {{ 'ged.next' | transloco }}<mat-icon iconPositionEnd>chevron_right</mat-icon>
      </button>
      <button matButton type="button" mat-dialog-close>{{ 'ged.viewer.close' | transloco }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .page { display: block; max-width: 100%; max-height: 70vh; margin: 0 auto; }
    mat-dialog-actions { justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    .counter { opacity: .8; }
  `],
})
export class GedViewerComponent implements OnDestroy {
  readonly data = inject<GedViewerData>(MAT_DIALOG_DATA);
  private readonly api = inject(ApiService);
  readonly page = signal(1);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly imageUrl = signal<string | null>(null);
  private request = 0;

  constructor() { void this.show(1); }

  go(target: number) {
    const page = clampPage(target, this.data.pageCount);
    // Past the first or last page nothing changes: do not download the same page again.
    return page === this.page() ? Promise.resolve() : this.show(page);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') void this.go(this.page() - 1);
    else if (event.key === 'ArrowRight') void this.go(this.page() + 1);
  }

  async show(target: number) {
    const request = ++this.request;
    this.page.set(target); this.loading.set(true); this.error.set(false);
    try {
      const { documentUUID, versionUUID } = this.data;
      const blob = await this.api.getBlob(`customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/versions/${encodeURIComponent(versionUUID)}/previews/${target}`);
      if (request !== this.request) return;
      this.revoke();
      this.imageUrl.set(URL.createObjectURL(blob));
    } catch { if (request === this.request) { this.revoke(); this.error.set(true); } }
    finally { if (request === this.request) this.loading.set(false); }
  }

  private revoke() {
    const url = this.imageUrl();
    if (url) URL.revokeObjectURL(url);
    this.imageUrl.set(null);
  }

  ngOnDestroy() { this.request++; this.revoke(); }
}
