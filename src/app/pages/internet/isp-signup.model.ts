import { ApiError } from '../../services/api.service';
import { mapIspPortalErrorKey } from './internet.model';

export type IspSignupMode = 'portal' | 'public';

export type IspSignupCoverageStatus = 'covered' | 'manual';

export type IspSignupPlan = {
  planUUID: string;
  name: string;
  technology: string | null;
  downloadKbps: number;
  uploadKbps: number;
  monthlyPrice: number;
  installationFee: number;
  fidelityMonths: number;
  currency: string;
};

export type IspSignupAddress = {
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
  zip: string;
};

export type IspSignupCoverageResult = {
  coverage: IspSignupCoverageStatus;
};

export type IspSignupContract = {
  revision: number;
  body: string;
  hash: string;
  title: string | null;
};

export type PortalIspSignupRequest = {
  planUUID: string;
  address: IspSignupAddress;
  acceptanceHash: string;
};

export type PublicIspSignupCustomer = {
  name: string;
  document: string;
  email: string;
  phone: string;
};

export type PublicIspSignupRequest = {
  customer: PublicIspSignupCustomer;
  planUUID: string;
  address: IspSignupAddress;
  acceptanceHash: string;
  website: string;
};

export type PublicIspSignupResult = {
  state: string;
};

export type IspSignupResult = {
  subscriptionUUID: string | null;
  subscriptionID: number | null;
  status: string;
  workOrderUUID: string | null;
  coverage: IspSignupCoverageStatus;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

function readNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

export function normalizeSignupPlan(raw: unknown): IspSignupPlan | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const planUUID = readString(rec['planUUID'], rec['uuid'], rec['IpnUUID']);
  const name = readString(rec['name'], rec['IpnName']);
  if (!planUUID || !name) return null;
  return {
    planUUID,
    name,
    technology: readString(rec['technology'], rec['IpnTechnology']),
    downloadKbps: readNumber(rec['downloadKbps'], rec['IpnDownloadKbps']) ?? 0,
    uploadKbps: readNumber(rec['uploadKbps'], rec['IpnUploadKbps']) ?? 0,
    monthlyPrice: readNumber(rec['monthlyPrice'], rec['IpnMonthlyPrice']) ?? 0,
    installationFee: readNumber(rec['installationFee'], rec['IpnInstallationFee']) ?? 0,
    fidelityMonths: readNumber(rec['fidelityMonths'], rec['IpnFidelityMonths']) ?? 0,
    currency: readString(rec['currency'], rec['IpnCurrency']) ?? 'BRL',
  };
}

export function normalizeSignupCoverage(raw: unknown): IspSignupCoverageResult {
  const rec = asRecord(raw);
  const value = readString(rec?.['coverage'], rec?.['status'], rec?.['result']);
  return {
    coverage: value?.toLowerCase() === 'covered' ? 'covered' : 'manual',
  };
}

export function normalizeSignupContract(raw: unknown): IspSignupContract | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const body = readString(rec['body'], rec['CttBody'], rec['content'], rec['text']);
  const hash = readString(rec['hash'], rec['bodyHash'], rec['sha256'], rec['CttBodyHash']);
  if (!body || !hash) return null;
  return {
    revision: readNumber(rec['revision'], rec['CttRevision'], rec['version']) ?? 1,
    body,
    hash,
    title: readString(rec['templateName'], rec['title'], rec['name'], rec['CttName']),
  };
}

export function normalizeSignupResult(raw: unknown): IspSignupResult {
  const rec = asRecord(raw);
  const sub = asRecord(rec?.['subscription']);
  const wo = asRecord(rec?.['workOrder']);
  const cov = readString(rec?.['coverage'], rec?.['IpsCoverage']);
  return {
    subscriptionUUID: readString(
      rec?.['subscriptionUUID'],
      rec?.['IsbUUID'],
      sub?.['subscriptionUUID'],
      sub?.['uuid'],
      sub?.['IsbUUID'],
    ),
    subscriptionID: readNumber(
      rec?.['subscriptionID'],
      rec?.['IsbID'],
      sub?.['subscriptionID'],
      sub?.['id'],
      sub?.['IsbID'],
    ),
    status:
      readString(rec?.['status'], rec?.['IsbStatus'], sub?.['status'], sub?.['IsbStatus']) ??
      'pending',
    workOrderUUID: readString(
      rec?.['workOrderUUID'],
      rec?.['WorUUID'],
      wo?.['workOrderUUID'],
      wo?.['uuid'],
      wo?.['WorUUID'],
    ),
    coverage: cov?.toLowerCase() === 'covered' ? 'covered' : 'manual',
  };
}

export function normalizeDocumentDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 14);
}

export function isValidCpfOrCnpj(raw: string): boolean {
  const digits = normalizeDocumentDigits(raw);
  if (digits.length !== 11 && digits.length !== 14) return false;
  return !/^(\d)\1+$/.test(digits);
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 15);
}

export function isValidPhone(raw: string): boolean {
  const digits = normalizePhoneDigits(raw);
  return digits.length >= 10 && digits.length <= 15;
}

export function formatSignupPrice(amount: number, currency = 'BRL'): string {
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function mapIspSignupErrorKey(error: unknown, fallbackKey: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'ISP_SIGNUP_UNAVAILABLE':
        return 'internet.signup.errors.unavailable';
      case 'ISP_PLAN_NOT_FOUND':
        return 'internet.signup.errors.planNotFound';
      case 'ISP_CONTRACT_HASH_MISMATCH':
        return 'internet.signup.errors.contractChanged';
      case 'IDEMPOTENCY_CONFLICT':
        return 'internet.signup.errors.conflict';
      case 'ISP_PORTAL_NOT_FOUND':
        return 'internet.signup.errors.notFound';
      case 'ISP_SIGNUP_FORBIDDEN':
        return 'internet.errors.permissionDenied';
      case 'RATE_LIMIT_EXCEEDED':
        return 'internet.signup.errors.rateLimited';
    }
    if (error.status === 429) {
      return 'internet.signup.errors.rateLimited';
    }
    if (error.status === 409) {
      return 'internet.signup.errors.conflict';
    }
    if (error.status === 404) {
      return 'internet.signup.errors.notFound';
    }
  }
  return mapIspPortalErrorKey(error, fallbackKey);
}
