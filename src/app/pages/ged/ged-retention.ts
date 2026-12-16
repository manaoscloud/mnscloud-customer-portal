export type RetentionFilter = 'all' | 'due' | 'hold' | 'requested';
export type GedRetention = {
  RdcUUID: string; RdcTitle: string; RdtName?: string | null; RdtRetentionBasis?: string | null; RdtRetentionMonths?: number | null;
  RdcRetentionUntil?: string | null; RdcCustomerHold?: number | boolean; RdcCustomerHoldReason?: string | null; RdcCustomerHoldAt?: string | null;
  RdcCustomerHoldByRegCustomerUserRcsUUID?: string | null; RdcLegalHold?: number | boolean; RdcLegalHoldAt?: string | null;
  RdcDisposalState?: string | null; RdcDisposalReason?: string | null; RdcDisposalRequestedAt?: string | null;
  RdcDisposalRequestedByRegCustomerUserRcsUUID?: string | null; CanHold?: number | boolean; CanRequestDisposal?: number | boolean;
  CanDecideDisposal?: number | boolean; RdcRevision?: number | string;
};
export type GedRetentionPage = { items: GedRetention[]; total: number };
export type GedAudit = { RdaUUID: string; RdaDateCreated: string; RdaAction: string; RdaActorKind: string; ActorDisplay: string; RdcUUID?: string | null; RdcTitle?: string | null; RdvVersion?: string | null; RdaActorIp?: string | null; RdaDetailJson?: Record<string, unknown> | null };
export type GedAuditPage = { items: GedAudit[]; total: number };
export type GedAuditVerify = { Valid: boolean; CheckedAccountEvents: number; FirstBrokenAt: string | null };

export const isDue = (until: string | null | undefined, today = new Date()): boolean => {
  if (!until || until.startsWith('9999-12-31')) return false;
  return new Date(`${until.slice(0, 10)}T00:00:00Z`) <= new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
};
export const holdLabel = (item: Pick<GedRetention, 'RdcCustomerHold' | 'RdcLegalHold'>): 'customer' | 'reseller' | null =>
  item.RdcCustomerHold ? 'customer' : item.RdcLegalHold ? 'reseller' : null;
export const canDecide = (item: Pick<GedRetention, 'CanDecideDisposal' | 'RdcDisposalRequestedByRegCustomerUserRcsUUID'>, currentUserUUID?: string | null): boolean =>
  !!item.CanDecideDisposal && !!currentUserUUID && item.RdcDisposalRequestedByRegCustomerUserRcsUUID !== currentUserUUID;
