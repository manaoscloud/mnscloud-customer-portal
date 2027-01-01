import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService, type PortalLanguage } from '../../core/i18n/portal-i18n.service';
import { type HelpArticle, mapHelpErrorKey } from './help.model';
import { HelpService } from './help.service';

@Component({
  selector: 'mcp-help-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <div class="back-row">
        <a matButton="outlined" routerLink="/internet">
          <mat-icon>arrow_back</mat-icon>
          {{ 'help.backToInternet' | transloco }}
        </a>
      </div>

      @if (loading()) {
        <p role="status">{{ 'help.loading' | transloco }}</p>
      } @else if (errorKey(); as errKey) {
        <div class="card notice" role="alert">
          <mat-icon>info</mat-icon>
          <p>{{ errKey | transloco }}</p>
        </div>
      } @else if (article(); as art) {
        <article class="card help-article" data-testid="help-article">
          <header class="help-article-header">
            <span class="eyebrow">{{ 'help.eyebrow' | transloco }}</span>
            <h1>{{ art.title }}</h1>
          </header>
          <div class="help-article-body" data-testid="help-article-body">{{ art.body }}</div>
        </article>
      }
    </section>
  `,
  styles: `
    .page {
      display: grid;
      gap: 16px;
      max-width: 860px;
    }
    .back-row {
      display: flex;
      align-items: center;
    }
    .card {
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      padding: 20px;
    }
    .notice {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--mat-sys-on-surface-variant);
    }
    .notice p {
      margin: 0;
    }
    .help-article {
      display: grid;
      gap: 16px;
    }
    .help-article-header {
      display: grid;
      gap: 6px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      padding-bottom: 12px;
    }
    .eyebrow {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--mat-sys-primary);
    }
    .help-article-header h1 {
      margin: 0;
      font-size: 24px;
      line-height: 1.3;
    }
    .help-article-body {
      white-space: pre-wrap;
      line-height: 1.65;
      overflow-wrap: anywhere;
      color: var(--mat-sys-on-surface);
    }
  `,
})
export class HelpPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly helpService = inject(HelpService);
  private readonly i18n = inject(PortalI18nService);

  private requestSeq = 0;

  readonly slug = signal<string>('');
  readonly loading = signal<boolean>(true);
  readonly errorKey = signal<string | null>(null);
  readonly article = signal<HelpArticle | null>(null);

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.slug.set((params.get('slug') ?? '').trim());
    });

    effect(() => {
      const currentSlug = this.slug();
      const locale = this.i18n.language();
      if (!currentSlug) {
        this.article.set(null);
        this.errorKey.set('help.notFound');
        this.loading.set(false);
        return;
      }
      void this.loadArticle(currentSlug, locale);
    });
  }

  async loadArticle(slug: string, locale: PortalLanguage): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    this.errorKey.set(null);

    try {
      const result = await this.helpService.getArticle(slug, locale);
      if (seq !== this.requestSeq) return;
      this.article.set(result);
    } catch (error) {
      if (seq !== this.requestSeq) return;
      this.article.set(null);
      this.errorKey.set(mapHelpErrorKey(error));
    } finally {
      if (seq === this.requestSeq) {
        this.loading.set(false);
      }
    }
  }
}
