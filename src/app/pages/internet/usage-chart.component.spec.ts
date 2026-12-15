import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { makeUsageDayPoints, makeUsageMonthPoints } from './internet-usage.fixture';
import { trafficLabel } from './internet.model';
import { UsageChartComponent } from './usage-chart.component';

describe('UsageChartComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        UsageChartComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
        }),
      ],
    }).compileComponents();
  });

  it.each([
    {
      name: 'month granularity (12 bars)',
      granularity: 'month' as const,
      points: makeUsageMonthPoints(),
      expectedGroups: 12,
      expectedFirstPeriod: '2026-01',
    },
    {
      name: 'day granularity (3 bars)',
      granularity: 'day' as const,
      points: makeUsageDayPoints(),
      expectedGroups: 3,
      expectedFirstPeriod: '2026-12-01',
    },
  ])('renders SVG bars and accessible table for $name', ({
    granularity,
    points,
    expectedGroups,
    expectedFirstPeriod,
  }) => {
    const totalDownload = points.reduce((s, p) => s + p.downloadBytes, 0);
    const totalUpload = points.reduce((s, p) => s + p.uploadBytes, 0);

    const fixture = TestBed.createComponent(UsageChartComponent);
    fixture.componentRef.setInput('points', points);
    fixture.componentRef.setInput('granularity', granularity);
    fixture.componentRef.setInput('totalDownloadBytes', totalDownload);
    fixture.componentRef.setInput('totalUploadBytes', totalUpload);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const svg = el.querySelector('svg[role="img"]') as SVGElement;
    expect(svg).toBeTruthy();

    const ariaLabel = svg.getAttribute('aria-label') ?? '';
    expect(ariaLabel).toContain(trafficLabel(totalDownload));
    expect(ariaLabel).toContain(trafficLabel(totalUpload));

    const groups = el.querySelectorAll('g.bar-group');
    expect(groups.length).toBe(expectedGroups);

    const rows = el.querySelectorAll('table.sr-only tbody tr');
    expect(rows.length).toBe(expectedGroups);
    expect(rows[0].textContent).toContain(expectedFirstPeriod);
  });

  it('renders zero-height bars for periods with 0 bytes', () => {
    const points = [
      { period: '2026-01', downloadBytes: 0, uploadBytes: 0 },
      { period: '2026-02', downloadBytes: 1_073_741_824, uploadBytes: 536_870_912 },
    ];
    const fixture = TestBed.createComponent(UsageChartComponent);
    fixture.componentRef.setInput('points', points);
    fixture.componentRef.setInput('granularity', 'month');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const firstGroup = el.querySelectorAll('g.bar-group')[0];
    expect(firstGroup.querySelector('.bar-download')?.getAttribute('height')).toBe('0');
    expect(firstGroup.querySelector('.bar-upload')?.getAttribute('height')).toBe('0');
  });
});
