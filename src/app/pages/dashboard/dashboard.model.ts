import type { CustomerBoleto } from '../financial/financial-page.component';
import { serverState, type VpsServer } from '../vps/vps.model';

/** Counters of GET /customer-portal/dashboard/summary. */
export type DashboardSummary = {
  activeServices?: number;
  openFinancialItems?: number;
  openTickets?: number;
  customerStatus?: number;
};

/** Contracted resources and power state of the customer's servers. */
export type ServerTotals = {
  total: number;
  running: number;
  vcpus: number;
  memoryGb: number;
  diskGb: number;
};

function positive(value: string | null | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Sums the resources of every server and counts the running ones. */
export function serverTotals(servers: readonly VpsServer[]): ServerTotals {
  return servers.reduce<ServerTotals>(
    (acc, server) => ({
      total: acc.total + 1,
      running: acc.running + (serverState(server) === 'running' ? 1 : 0),
      vcpus: acc.vcpus + positive(server.Vcpus),
      memoryGb: acc.memoryGb + positive(server.MemoryMb) / 1024,
      diskGb: acc.diskGb + positive(server.DiskGb),
    }),
    { total: 0, running: 0, vcpus: 0, memoryGb: 0, diskGb: 0 },
  );
}

const OPEN_CHARGE = new Set(['open', 'overdue']);

/** Calendar day of a due date; a date-only value is local, not UTC. */
export function dueTime(value: string | null | undefined): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  const time = date.getTime();
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

/** Charges still to pay, the earliest due date first. */
export function openCharges(boletos: readonly CustomerBoleto[]): CustomerBoleto[] {
  return boletos
    .filter((boleto) => OPEN_CHARGE.has(boleto.status))
    .sort((a, b) => dueTime(a.dueDate) - dueTime(b.dueDate));
}

/** Total amount and overdue count of the open charges. */
export function chargeTotals(charges: readonly CustomerBoleto[]): {
  amount: number;
  overdue: number;
} {
  return charges.reduce(
    (acc, charge) => ({
      amount: acc.amount + (Number(charge.amount) || 0),
      overdue: acc.overdue + (charge.status === 'overdue' ? 1 : 0),
    }),
    { amount: 0, overdue: 0 },
  );
}
