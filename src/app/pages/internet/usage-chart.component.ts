import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { PortalI18nService } from '../../core/i18n/portal-i18n.service';
import {
  type CustomerPortalIspUsageGranularity,
  type CustomerPortalIspUsagePoint,
  trafficLabel,
} from './internet.model';

type ChartBar = {
  period: string;
  label: string;
  showLabel: boolean;
  downloadBytes: number;
  uploadBytes: number;
  downloadLabel: string;
  uploadLabel: string;
  xDownload: number;
  yDownload: number;
  hDownload: number;
  xUpload: number;
  yUpload: number;
  hUpload: number;
  barWidth: number;
};

const SVG_WIDTH = 640;
const SVG_HEIGHT = 220;
const PAD_LEFT = 56;
const PAD_RIGHT = 12;
const PAD_TOP = 16;
const PAD_BOTTOM = 34;
const PLOT_WIDTH = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

@Component({
  selector: 'mcp-usage-chart',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="usage-chart-wrap">
      <div class="usage-chart-legend" aria-hidden="true">
        <span class="legend-item">
          <span class="legend-swatch download"></span>
          {{ 'internet.usage.download' | transloco }}
        </span>
        <span class="legend-item">
          <span class="legend-swatch upload"></span>
          {{ 'internet.usage.upload' | transloco }}
        </span>
      </div>

      <svg
        class="usage-chart-svg"
        [attr.viewBox]="'0 0 ' + svgWidth + ' ' + svgHeight"
        role="img"
        [attr.aria-label]="ariaLabel()"
      >
        @for (tick of yTicks(); track tick.y) {
          <line
            class="grid-line"
            [attr.x1]="padLeft"
            [attr.x2]="svgWidth - padRight"
            [attr.y1]="tick.y"
            [attr.y2]="tick.y"
          />
          <text class="axis-label y-label" [attr.x]="padLeft - 6" [attr.y]="tick.y + 4">
            {{ tick.label }}
          </text>
        }

        @for (bar of bars(); track bar.period) {
          <g class="bar-group">
            <rect
              class="bar-download"
              [attr.x]="bar.xDownload"
              [attr.y]="bar.yDownload"
              [attr.width]="bar.barWidth"
              [attr.height]="bar.hDownload"
              rx="2"
            >
              <title>{{ bar.period }} — ↓ {{ bar.downloadLabel }}</title>
            </rect>
            <rect
              class="bar-upload"
              [attr.x]="bar.xUpload"
              [attr.y]="bar.yUpload"
              [attr.width]="bar.barWidth"
              [attr.height]="bar.hUpload"
              rx="2"
            >
              <title>{{ bar.period }} — ↑ {{ bar.uploadLabel }}</title>
            </rect>
            @if (bar.showLabel) {
              <text
                class="axis-label x-label"
                [attr.x]="bar.xDownload + bar.barWidth"
                [attr.y]="svgHeight - 10"
              >
                {{ bar.label }}
              </text>
            }
          </g>
        }
      </svg>

      <table class="sr-only">
        <caption>{{ 'internet.usage.tableCaption' | transloco }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ 'internet.usage.periodColumn' | transloco }}</th>
            <th scope="col">{{ 'internet.usage.download' | transloco }}</th>
            <th scope="col">{{ 'internet.usage.upload' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (bar of bars(); track bar.period) {
            <tr>
              <td>{{ bar.period }}</td>
              <td>{{ bar.downloadLabel }}</td>
              <td>{{ bar.uploadLabel }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    .usage-chart-wrap {
      display: grid;
      gap: 8px;
    }
    .usage-chart-legend {
      display: flex;
      gap: 16px;
      align-items: center;
      font-size: 12px;
      color: var(--muted);
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .legend-swatch {
      width: 10px;
      height: 10px;
      border-radius: 2px;
      display: inline-block;
    }
    .legend-swatch.download,
    .bar-download {
      background: var(--mat-sys-primary, #2563eb);
      fill: var(--mat-sys-primary, #2563eb);
    }
    .legend-swatch.upload,
    .bar-upload {
      background: var(--mat-sys-tertiary, #0d9488);
      fill: var(--mat-sys-tertiary, #0d9488);
    }
    .usage-chart-svg {
      width: 100%;
      height: auto;
      display: block;
      overflow: visible;
    }
    .grid-line {
      stroke: var(--mat-sys-outline-variant, #e2e8f0);
      stroke-width: 1;
    }
    .axis-label {
      font-size: 10px;
      fill: var(--muted, #64748b);
    }
    .y-label {
      text-anchor: end;
    }
    .x-label {
      text-anchor: middle;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  `,
})
export class UsageChartComponent {
  private readonly i18n = inject(PortalI18nService);

  readonly points = input.required<CustomerPortalIspUsagePoint[]>();
  readonly granularity = input.required<CustomerPortalIspUsageGranularity>();
  readonly totalDownloadBytes = input<number>(0);
  readonly totalUploadBytes = input<number>(0);

  readonly svgWidth = SVG_WIDTH;
  readonly svgHeight = SVG_HEIGHT;
  readonly padLeft = PAD_LEFT;
  readonly padRight = PAD_RIGHT;

  readonly maxBytes = computed(() => {
    const pts = this.points() ?? [];
    let max = 0;
    for (const p of pts) {
      if (p.downloadBytes > max) max = p.downloadBytes;
      if (p.uploadBytes > max) max = p.uploadBytes;
    }
    return max;
  });

  readonly yTicks = computed(() => {
    const max = this.maxBytes();
    return [
      { y: PAD_TOP, label: trafficLabel(max) },
      { y: PAD_TOP + PLOT_HEIGHT / 2, label: trafficLabel(max / 2) },
      { y: PAD_TOP + PLOT_HEIGHT, label: trafficLabel(0) },
    ];
  });

  readonly bars = computed<ChartBar[]>(() => {
    const pts = this.points() ?? [];
    const gran = this.granularity();
    const n = pts.length;
    if (n === 0) return [];

    const max = Math.max(1, this.maxBytes());
    const slotW = PLOT_WIDTH / n;
    const groupPad = Math.max(2, slotW * 0.14);
    const barGap = Math.min(3, slotW * 0.08);
    const barWidth = Math.max(2, (slotW - groupPad * 2 - barGap) / 2);

    return pts.map((p, i) => {
      const hDownload = this.barHeight(p.downloadBytes, max);
      const hUpload = this.barHeight(p.uploadBytes, max);
      const xDownload = PAD_LEFT + i * slotW + groupPad;
      const xUpload = xDownload + barWidth + barGap;
      const label =
        gran === 'month' ? `${p.period.slice(5, 7)}/${p.period.slice(2, 4)}` : p.period.slice(8, 10);
      const showLabel =
        gran === 'month' || n <= 15 || i === 0 || i === n - 1 || Number(label) % 5 === 0;

      return {
        period: p.period,
        label,
        showLabel,
        downloadBytes: p.downloadBytes,
        uploadBytes: p.uploadBytes,
        downloadLabel: trafficLabel(p.downloadBytes),
        uploadLabel: trafficLabel(p.uploadBytes),
        xDownload,
        yDownload: PAD_TOP + (PLOT_HEIGHT - hDownload),
        hDownload,
        xUpload,
        yUpload: PAD_TOP + (PLOT_HEIGHT - hUpload),
        hUpload,
        barWidth,
      };
    });
  });

  readonly ariaLabel = computed(() =>
    this.i18n.t('internet.usage.chartAriaLabel', {
      download: trafficLabel(this.totalDownloadBytes()),
      upload: trafficLabel(this.totalUploadBytes()),
    }),
  );

  private barHeight(bytes: number, max: number): number {
    if (!bytes || bytes <= 0) return 0;
    return Math.max(2, (bytes / max) * PLOT_HEIGHT);
  }
}
