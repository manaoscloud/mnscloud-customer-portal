import { ApiError } from '../../services/api.service';

export type Row = Record<string, string | number | null>;
export type Account = Row & { IanUUID: string; IanName: string };
export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
export type Section = 'summary' | 'network' | 'plans' | 'subscriptions' | 'usage';
export type Action = 'activate' | 'suspend' | 'resume' | 'cancel';
export type Field = {
  key: string; source?: string; type?: string; required?: boolean; max?: number;
  min?: number; upper?: number; step?: number; options?: readonly string[];
  lookup?: 'profiles' | 'customers' | 'plans';
};
export const SECTIONS: Section[] = ['summary', 'network', 'plans', 'subscriptions', 'usage'];
const READ_FLAGS: Partial<Record<Section, string>> = {
  network: 'CanReadNetwork', plans: 'CanReadPlans', subscriptions: 'CanReadSubscribers', usage: 'CanReadUsage',
};
export const COLUMNS: Record<Section, string[]> = {
  summary: [],
  network: ['Kind', 'Name', 'City', 'Status'],
  plans: ['IpnName', 'IpnTechnology', 'IpnDownloadKbps', 'IpnUploadKbps', 'IpnStatus'],
  subscriptions: ['SubscriberName', 'PlanName', 'IsbStatus', 'EffectiveState'],
  usage: ['UsageMonth', 'ActiveSubscriptions', 'Published', 'Status', 'ObservedAt'],
};
export const IDS: Record<Section, string> = {
  summary: 'IanUUID', network: 'UUID', plans: 'IpnUUID', subscriptions: 'IsbUUID', usage: 'UsageMonth',
};
export const SUMMARY_FIELDS = ['ContractStatus', 'IdentityComplete', 'ActiveSubscriptionsCount',
  'SuspendedSubscriptionsCount', 'PendingSubscriptionsCount', 'TotalSubscriptionsCount',
  'PlansCount', 'PopsCount', 'NasCount', 'OltsCount'];
export const PLAN_FIELDS: Field[] = [
  { key: 'name', source: 'IpnName', required: true, max: 120 },
  { key: 'code', source: 'IpnCode', max: 40 },
  { key: 'technology', source: 'IpnTechnology', options: ['FTTH', 'RADIO', 'CABLE', 'DSL', 'OTHER'] },
  { key: 'downloadKbps', source: 'IpnDownloadKbps', type: 'number', min: 1, upper: 4294967295, required: true },
  { key: 'uploadKbps', source: 'IpnUploadKbps', type: 'number', min: 1, upper: 4294967295, required: true },
  { key: 'authenticationProfileUUID', source: 'AuthenticationProfileAapUUID', lookup: 'profiles', required: true },
  { key: 'reducedAuthenticationProfileUUID', source: 'IpnReducedAuthenticationProfileAapUUID', lookup: 'profiles' },
  { key: 'monthlyPrice', source: 'IpnMonthlyPrice', type: 'number', min: 0, step: 0.01 },
  { key: 'installationFee', source: 'IpnInstallationFee', type: 'number', min: 0, step: 0.01 },
  { key: 'fidelityMonths', source: 'IpnFidelityMonths', type: 'number', min: 0, upper: 65535 },
  { key: 'fidelityPenalty', source: 'IpnFidelityPenalty', type: 'number', min: 0, step: 0.01 },
  { key: 'status', source: 'IpnStatus', type: 'flag' },
];
export const SUBSCRIPTION_FIELDS: Field[] = [
  { key: 'customerUUID', lookup: 'customers', required: true },
  { key: 'planUUID', lookup: 'plans', required: true },
  ...Object.entries({ addressStreet: 160, addressNumber: 40, addressDistrict: 120,
    addressComplement: 255, addressCity: 120, addressState: 80, addressZip: 20,
    addressMunicipalityCode: 7 }).map(([key, max]) => ({ key, max })),
  { key: 'portalEnabled', type: 'flag' },
];
export const ACTION_FIELDS: Record<Action, Field[]> = {
  activate: [{ key: 'activationDate', type: 'date' }], suspend: [], resume: [],
  cancel: [{ key: 'reason', max: 255 }, { key: 'date', type: 'date' }],
};
export const LOOKUP_KEYS = {
  profiles: ['AapUUID', 'AapName'], customers: ['RcuUUID', 'RcuName'], plans: ['IpnUUID', 'IpnName'],
} as const;
export function enabled(value: unknown): boolean { return value === 1 || value === true; }
export function canRead(account: Account | null, section: Section): boolean {
  return !!account && (section === 'summary' || enabled(account[READ_FLAGS[section]!]));
}
export function canWrite(account: Account | null, section: Section): boolean {
  return !!account && enabled(account[section === 'plans' ? 'CanWritePlans' :
    section === 'subscriptions' ? 'CanWriteSubscribers' : '']);
}
export function actions(row: Row): Action[] {
  switch (row['IsbStatus']) {
    case 'pending': return ['activate', 'cancel'];
    case 'active': return ['suspend', 'cancel'];
    case 'suspended': return ['resume', 'cancel'];
    default: return [];
  }
}
export function formValues(fields: Field[], row: Row | null): Row {
  return Object.fromEntries(fields.map(field => [field.key,
    (field.source && row ? row[field.source] : null) ?? (field.type === 'flag' ? (field.key === 'status' ? 1 : 0) : '')]));
}
/** Explicit allowlist: no scope, notes, secrets or unknown row properties enter writes. */
export function formPayload(fields: Field[], form: Row, revision?: unknown): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of fields) {
    const value = form[field.key];
    body[field.key] = value === '' || value == null ? null :
      field.type === 'number' || field.type === 'flag' ? Number(value) : String(value).trim();
  }
  if (revision !== undefined) body['revision'] = Number(revision);
  return body;
}
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403 || error.status === 404) return 'ispProvider.accessChanged';
    if (error.code === 'ISP_ACCOUNT_IDENTITY_INCOMPLETE') return 'ispProvider.identityRequired';
    if (error.status === 402) return 'ispProvider.contractRequired';
    if (error.status === 409) return 'ispProvider.conflict';
    if (error.status === 400) return 'ispProvider.invalid';
  }
  return 'ispProvider.error';
}
