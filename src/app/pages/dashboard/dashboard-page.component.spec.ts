import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../../public/i18n/en-US.json';
import { ApiService } from '../../services/api.service';
import type { CustomerBoleto } from '../financial/financial-page.component';
import type { VpsServer } from '../vps/vps.model';
import { DashboardPageComponent } from './dashboard-page.component';
import { chargeTotals, openCharges, serverTotals } from './dashboard.model';

const SERVER = {
  HviUUID: 'vps-1',
  HviName: 'WEB01',
  HviStatus: 'running',
  Provisioned: 1,
  PowerHeld: 0,
  PlanName: 'BASIC',
  PublicIpv4: null,
  PublicIpv6: null,
  PrivateIpv4: '10.0.0.4',
  Username: 'debian',
  Vcpus: '2',
  MemoryMb: '1536',
  DiskGb: '40',
  GraphicalConsole: 1,
  CanPower: 1,
  CanConsole: 1,
  CanSnapshots: 1,
  CanNetwork: 1,
  CanFirewall: 0,
  DateCreated: null,
} as VpsServer;

function boleto(uuid: string, status: string, dueDate: string, amount: number): CustomerBoleto {
  return { uuid, id: uuid, title: `Charge ${uuid}`, amount, status, dueDate } as CustomerBoleto;
}

describe('dashboard model', () => {
  it('sums resources and counts running servers', () => {
    expect(serverTotals([SERVER, { ...SERVER, HviStatus: 'stopped', Vcpus: null }])).toEqual({
      total: 2,
      running: 1,
      vcpus: 2,
      memoryGb: 3,
      diskGb: 80,
    });
  });

  it('keeps open charges by due date and totals them', () => {
    const charges = openCharges([
      boleto('a', 'paid', '2026-01-01', 10),
      boleto('b', 'open', '2026-03-10', 20),
      boleto('c', 'overdue', '2026-02-01', 5.5),
      boleto('d', 'canceled', '2026-01-02', 1),
    ]);
    expect(charges.map((c) => c.uuid)).toEqual(['c', 'b']);
    expect(chargeTotals(charges)).toEqual({ amount: 25.5, overdue: 1 });
  });
});

describe('DashboardPageComponent', () => {
  let apiGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn((path: string) => {
      if (path === 'customer-portal/dashboard/summary') {
        return Promise.resolve({
          data: { summary: { activeServices: 4, openFinancialItems: 1, openTickets: 0 } },
        });
      }
      if (path === 'customer-portal/vps/instances') {
        return Promise.resolve({ data: { items: [SERVER] } });
      }
      if (path === 'customer-portal/navigation') return Promise.resolve({ data: { items: [] } });
      return Promise.reject(new Error('forbidden'));
    });
    TestBed.configureTestingModule({
      imports: [
        DashboardPageComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'en-US': en },
          translocoConfig: { availableLangs: ['en-US'], defaultLang: 'en-US' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRouter([]), { provide: ApiService, useValue: { get: apiGet } }],
    });
  });

  it('shows counters, the servers panel and hides a section that failed', async () => {
    const fixture = TestBed.createComponent(DashboardPageComponent);
    await fixture.componentInstance.load();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Active services');
    expect(text).toContain('1 of 1 running');
    expect(text).toContain('WEB01');
    expect(text).toContain('10.0.0.4');
    expect(text).not.toContain('Upcoming charges');
    expect(text).toContain('Quick access');
  });
});
