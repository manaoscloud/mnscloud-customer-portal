import type { CustomerPortalRole } from '../../models/session.model';
import { ApiError } from '../../services/api.service';

export type CustomerPortalIspSubscription = {
  subscriptionUUID: string;
  subscriptionID: number;
  status: string;
  effectiveState: string;
  planName: string;
  downloadKbps: number;
  uploadKbps: number;
  technology: string;
  framedIp: string | null;
  accessUsername: string | null;
  activationDate: string | null;
  cancellationDate: string | null;
  addressStreet: string | null;
  addressNumber: string | null;
  addressDistrict: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressZip: string | null;
  addressMunicipalityCode: string | null;
  dunningBlocked: number;
  trustUnlockActive: number;
  trustUnlockRemaining?: number;
  pendingPlanUUID?: string | null;
  pendingPlanName?: string | null;
  pendingPlanDate?: string | null;
  openInvoices?: number;
  overdueInvoices?: number;
  equipments?: CustomerPortalIspEquipment[];
};

export type CustomerPortalIspInstallationAddress = {
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  municipalityCode?: string | null;
};

export type CustomerPortalIspSubscriptionDetail = CustomerPortalIspSubscription & {
  addressComplement?: string | null;
  installationAddress: CustomerPortalIspInstallationAddress | null;
  contractID: number | string | null;
};

export type CustomerPortalIspPlan = {
  planUUID: string;
  name: string;
  downloadKbps: number;
  uploadKbps: number;
};

export type CustomerPortalIspEquipment = {
  serialNumber: string;
  macAddress: string | null;
  gponSn: string | null;
  state: string;
  productName: string | null;
};

export type CustomerPortalIspCancelResult = {
  subscriptionUUID: string;
  status: string;
  protocol: string;
  cancellationDate: string;
  removalScheduled: boolean;
};

export type CustomerPortalIspChangePlanResult = {
  subscriptionUUID: string;
  pendingPlanUUID: string;
  pendingPlanName: string;
  pendingPlanDate: string;
};

export type CustomerPortalIspActiveSuspension = {
  holdUUID: string;
  protocol: string | null;
  startsAt: string | null;
  endsAt: string | null;
  state: string;
};

export type CustomerPortalIspSuspensionResult = CustomerPortalIspActiveSuspension;

export type CustomerPortalIspSuspensionRequest = {
  days: number;
  startsAt?: string;
};

export type CustomerPortalIspNoticeKind =
  'billing_notice' | 'hold_started' | 'hold_released' | 'suspension_requested';

export type CustomerPortalIspNotice = {
  noticeUUID: string;
  kind: CustomerPortalIspNoticeKind | string;
  protocol: string;
  date: string | null;
  holdReason?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
};

export type CustomerPortalIspSubscriptionStatus = {
  subscriptionUUID: string;
  /** 1 when RADIUS accounting observed the connection; 0 = not measured (metrics below are null). */
  metricsAvailable?: number;
  isOnline: number | null;
  ipAddress: string | null;
  username: string | null;
  sessionStartedAt: string | null;
  monthlyDownloadBytes: number | null;
  monthlyUploadBytes: number | null;
  lastObservedAt?: string | null;
  suspendEnabled?: number | boolean;
  suspendMaxDays?: number;
  suspendAvailable?: number | boolean;
  activeSuspension?: CustomerPortalIspActiveSuspension | null;
  billingBlockFrom?: string | null;
  // Raw PascalCase aliases supported from DB/API payloads
  SuspendEnabled?: number | boolean;
  SuspendMaxDays?: number;
  SuspendAvailable?: number | boolean;
  ActiveSuspension?: Record<string, unknown> | null;
  BillingBlockFrom?: string | null;
};

export type CustomerPortalIspTrustUnlockResult = {
  unlocked: number;
  startsAt: string;
  endsAt: string;
  days: number;
  remainingThisMonth: number;
  reason: string;
};

export type CustomerPortalIspInvoiceStatus = 'open' | 'overdue' | 'paid' | 'cancelled';

export type CustomerPortalIspInvoicePayment = {
  paymentUUID: string;
  status: string;
  billingType: string | null;
  invoiceUrl: string | null;
  reissueOption: 'available' | 'none';
  paidAt: string | null;
  barcode: string | null;
  digitableLine: string | null;
  pixCopyPaste: string | null;
  pixEncodedImage: string | null;
  boletoUrl: string | null;
};

export type CustomerPortalIspInvoice = {
  invoiceUUID: string;
  invoiceID: string;
  periodStart: string | null;
  periodEnd: string | null;
  issueDate: string | null;
  dueDate: string;
  amount: number;
  subscriptionAmount: number;
  currency: string;
  status: CustomerPortalIspInvoiceStatus | string;
  contractID: number | string | null;
  payment: CustomerPortalIspInvoicePayment | null;
};

export type CustomerPortalIspInvoicePage = {
  items: CustomerPortalIspInvoice[];
  total: number;
  limit: number;
  offset: number;
};

export type CustomerPortalIspDiagnoseOutcome =
  | 'cancelled'
  | 'suspended'
  | 'payment_pending'
  | 'outage'
  | 'offline'
  | 'normal';

export type CustomerPortalIspDiagnose = {
  subscriptionUUID: string;
  subscriptionID: string;
  checkedAt: string;
  outcome: CustomerPortalIspDiagnoseOutcome;
  serviceState: string;
  connection: {
    metricsAvailable: number;
    isOnline: number | null;
    lastObservedAt: string | null;
  };
  payment: {
    blocked: number;
    reduced: number;
    openCharges: number;
    overdueCharges: number;
    oldestDueDate: string | null;
    billingBlockFrom: string | null;
  };
  trustUnlock: {
    active: number;
    endsAt: string | null;
    available: number;
  };
  suspension: {
    active: number;
    kind: 'customer_request' | 'provider' | null;
    startsAt: string | null;
    endsAt: string | null;
    holdUUID?: string | null;
    canEnd: number;
  };
  outage: {
    active: number;
    since: string | null;
    subject: string | null;
    message: string | null;
  };
  canOpenTicket: number;
};

export type CustomerPortalIspUsageGranularity = 'month' | 'day';

export type CustomerPortalIspUsagePoint = {
  period: string;
  downloadBytes: number;
  uploadBytes: number;
};

export type CustomerPortalIspUsage = {
  subscriptionUUID: string;
  subscriptionID: string;
  granularity: CustomerPortalIspUsageGranularity;
  month: string | null;
  metricsAvailable: number;
  estimated: number;
  points: CustomerPortalIspUsagePoint[];
  totalDownloadBytes: number;
  totalUploadBytes: number;
};

export type CustomerPortalIspRequestKind = 'address' | 'contact';

export type CustomerPortalIspRequestStatus = 'pending' | 'approved' | 'rejected';

export type CustomerPortalIspAddressPayload = {
  street: string;
  number: string;
  district: string;
  complement?: string | null;
  city: string;
  state: string;
  zip: string;
};

export type CustomerPortalIspContactPayload = {
  phone?: string | null;
  email?: string | null;
};

export type CustomerPortalIspSubscriptionRequest = {
  requestUUID: string;
  kind: CustomerPortalIspRequestKind | string;
  status: CustomerPortalIspRequestStatus | string;
  protocolCode: string;
  requested:
    | CustomerPortalIspAddressPayload
    | CustomerPortalIspContactPayload
    | Record<string, unknown>
    | null;
  decisionNote: string | null;
  dateCreated: string;
  dateDecided: string | null;
};

export type CustomerPortalIspCreateRequestBody =
  | { kind: 'address'; address: CustomerPortalIspAddressPayload }
  | { kind: 'contact'; contact: CustomerPortalIspContactPayload };

export type CustomerPortalIspCreateRequestResult = {
  requestUUID: string;
  kind: CustomerPortalIspRequestKind | string;
  status: CustomerPortalIspRequestStatus | string;
  protocolCode: string;
  workOrderUUID: string | null;
  dateCreated: string;
};

export type CustomerPortalIspWorkOrder = {
  workOrderUUID: string;
  kind: string;
  status: string;
  scheduledAt: string | null;
  dateCreated: string;
  dateClosed?: string | null;
};

const KNOWN_ISP_PORTAL_ERRORS: ReadonlyMap<string, string> = new Map([
  ['ISP portal suspension is disabled', 'internet.errors.portalSuspensionDisabled'],
  ['ISP portal suspension is not available', 'internet.errors.portalSuspensionNotAvailable'],
  ['ISP customer suspension window is invalid', 'internet.errors.suspensionWindowInvalid'],
  ['Invalid ISP hold window', 'internet.errors.suspensionWindowInvalid'],
  ['ISP subscription is not active', 'internet.errors.subscriptionNotActive'],
  ['ISP subscription not found', 'internet.errors.subscriptionNotFound'],
  ['Internet subscription not found or not published', 'internet.errors.subscriptionNotFound'],
  ['ISP subscription hold not found', 'internet.errors.suspensionNotFound'],
  ['ISP hold is already closed', 'internet.errors.suspensionAlreadyClosed'],
  ['ISP billing notice period not elapsed', 'internet.errors.billingNoticeNotElapsed'],
  ['ISP subscription has no billing overdue', 'internet.errors.noBillingOverdue'],
  ['Invalid ISP usage period', 'internet.errors.invalidUsagePeriod'],
  ['ISP trust unlock is disabled', 'internet.errors.trustUnlockDisabled'],
  ['ISP trust unlock requires a dunning block', 'internet.errors.trustUnlockRequiresDunning'],
  ['ISP trust unlock is already active', 'internet.errors.trustUnlockAlreadyActive'],
  ['ISP trust unlock limit reached', 'internet.errors.trustUnlockLimitReached'],
  ['ISP trust unlock reason is required', 'internet.errors.trustUnlockReasonRequired'],
  ['Invalid ISP request', 'internet.errors.invalidRequest'],
  ['ISP request already pending', 'internet.errors.requestAlreadyPending'],
  ['ISP request not found', 'internet.errors.requestNotFound'],
  ['Internet portal access is unavailable', 'internet.errors.permissionDenied'],
  ['Customer portal session is unavailable', 'internet.errors.portalUnavailable'],
  ['ISP permission is required', 'internet.errors.permissionDenied'],
]);

export const MAX_SUSPEND_START_AHEAD_DAYS = 30;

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

export function isTruthyFlag(value: number | boolean | null | undefined): boolean {
  return value === 1 || value === true;
}

export function normalizeActiveSuspension(raw: unknown): CustomerPortalIspActiveSuspension | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const holdUUID = readString(rec['holdUUID'], rec['HoldUUID'], rec['uuid'], rec['IshUUID']);
  if (!holdUUID) return null;
  return {
    holdUUID,
    protocol: readString(rec['protocol'], rec['Protocol'], rec['IshProtocol']),
    startsAt: readString(rec['startsAt'], rec['StartsAt'], rec['IshStartsAt']),
    endsAt: readString(rec['endsAt'], rec['EndsAt'], rec['IshEndsAt']),
    state: readString(rec['state'], rec['State'], rec['IshState']) ?? 'active',
  };
}

export function normalizeSuspensionResult(raw: unknown): CustomerPortalIspSuspensionResult | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const holdUUID = readString(rec['holdUUID'], rec['HoldUUID'], rec['uuid'], rec['IshUUID']) ?? '';
  const protocol = readString(rec['protocol'], rec['Protocol'], rec['IshProtocol']);
  if (!holdUUID && !protocol) return null;
  return {
    holdUUID,
    protocol,
    startsAt: readString(rec['startsAt'], rec['StartsAt'], rec['IshStartsAt']),
    endsAt: readString(rec['endsAt'], rec['EndsAt'], rec['IshEndsAt']),
    state: readString(rec['state'], rec['State'], rec['IshState']) ?? 'active',
  };
}

export function normalizeSubscriptionStatus(
  raw: CustomerPortalIspSubscriptionStatus,
): CustomerPortalIspSubscriptionStatus {
  const enabledRaw = raw.suspendEnabled ?? raw.SuspendEnabled;
  const availableRaw = raw.suspendAvailable ?? raw.SuspendAvailable;
  const maxDaysRaw = raw.suspendMaxDays ?? raw.SuspendMaxDays;
  const activeRaw = raw.activeSuspension ?? raw.ActiveSuspension ?? null;
  const billingBlockFromRaw = raw.billingBlockFrom ?? raw.BillingBlockFrom ?? null;

  const maxDays =
    typeof maxDaysRaw === 'number' && Number.isFinite(maxDaysRaw) && maxDaysRaw >= 1
      ? Math.floor(maxDaysRaw)
      : 120;

  return {
    ...raw,
    suspendEnabled: isTruthyFlag(enabledRaw) ? 1 : 0,
    suspendMaxDays: maxDays,
    suspendAvailable: isTruthyFlag(availableRaw) ? 1 : 0,
    activeSuspension: normalizeActiveSuspension(activeRaw),
    billingBlockFrom: readString(billingBlockFromRaw),
  };
}

export function normalizeNotice(raw: unknown, index = 0): CustomerPortalIspNotice | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const kind = readString(rec['kind'], rec['Kind'], rec['IsnKind']) ?? '';
  const protocol = readString(rec['protocol'], rec['Protocol'], rec['IsnProtocol']) ?? '';
  if (!kind && !protocol) return null;
  const noticeUUID =
    readString(rec['noticeUUID'], rec['NoticeUUID'], rec['uuid'], rec['UUID'], rec['IsnUUID']) ??
    `notice-${index}`;
  return {
    noticeUUID,
    kind,
    protocol,
    date: readString(
      rec['date'],
      rec['Date'],
      rec['sentAt'],
      rec['SentAt'],
      rec['IsnSentAt'],
      rec['dateCreated'],
      rec['DateCreated'],
      rec['IsnDateCreated'],
      rec['createdAt'],
      rec['CreatedAt'],
    ),
    holdReason: readString(
      rec['holdReason'],
      rec['HoldReason'],
      rec['reason'],
      rec['Reason'],
      rec['IshReason'],
    ),
    startsAt: readString(
      rec['startsAt'],
      rec['StartsAt'],
      rec['holdStartsAt'],
      rec['HoldStartsAt'],
      rec['IshStartsAt'],
    ),
    endsAt: readString(
      rec['endsAt'],
      rec['EndsAt'],
      rec['holdEndsAt'],
      rec['HoldEndsAt'],
      rec['IshEndsAt'],
    ),
  };
}

export function canRequestSuspension(
  status: CustomerPortalIspSubscriptionStatus | null | undefined,
): boolean {
  if (!status) return false;
  const enabled = isTruthyFlag(status.suspendEnabled ?? status.SuspendEnabled);
  const available = isTruthyFlag(status.suspendAvailable ?? status.SuspendAvailable);
  const active = normalizeActiveSuspension(status.activeSuspension ?? status.ActiveSuspension);
  return enabled && available && !active;
}

export function suspensionStateKey(state: string | null | undefined): string {
  return state === 'scheduled'
    ? 'internet.suspensionState.scheduled'
    : 'internet.suspensionState.active';
}

export function equipmentStateKey(state: string | null | undefined): string {
  switch (state) {
    case 'reserved':
      return 'internet.equipmentState.reserved';
    case 'allocated':
      return 'internet.equipmentState.allocated';
    case 'installed':
      return 'internet.equipmentState.installed';
    default:
      return 'internet.equipmentState.unknown';
  }
}

export function noticeKindKey(kind: string | null | undefined): string {
  switch (kind) {
    case 'billing_notice':
      return 'internet.noticeKind.billing_notice';
    case 'hold_started':
      return 'internet.noticeKind.hold_started';
    case 'hold_released':
      return 'internet.noticeKind.hold_released';
    case 'suspension_requested':
      return 'internet.noticeKind.suspension_requested';
    default:
      return 'internet.noticeKind.unknown';
  }
}

export function invoiceStatusKey(status: string | null | undefined): string {
  switch (status) {
    case 'open':
      return 'internet.invoiceStatus.open';
    case 'overdue':
      return 'internet.invoiceStatus.overdue';
    case 'paid':
      return 'internet.invoiceStatus.paid';
    case 'cancelled':
      return 'internet.invoiceStatus.cancelled';
    default:
      return 'internet.invoiceStatus.unknown';
  }
}

export function mapIspPortalErrorKey(error: unknown, fallbackKey: string): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const trimmed = message.trim();
  if (trimmed) {
    const mapped = KNOWN_ISP_PORTAL_ERRORS.get(trimmed);
    if (mapped) {
      return mapped;
    }
  }
  if (error instanceof ApiError && error.status === 403) {
    return 'internet.errors.permissionDenied';
  }
  if (error instanceof ApiError && error.status === 409) {
    return 'internet.errors.requestAlreadyPending';
  }
  return fallbackKey;
}

export function formatLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function parseLocalDateInput(value: string): Date | null {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isSuspensionStartDateValid(
  startDate: string,
  todayDate: string,
  maxAheadDays = MAX_SUSPEND_START_AHEAD_DAYS,
): boolean {
  const trimmed = startDate.trim();
  if (!trimmed) return true;
  const chosen = parseLocalDateInput(trimmed);
  const today = parseLocalDateInput(todayDate);
  if (!chosen || !today) return false;
  const maxDate = addLocalDays(today, maxAheadDays);
  return chosen.getTime() >= today.getTime() && chosen.getTime() <= maxDate.getTime();
}

export function parsePortalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const sqlDateTime = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(trimmed);
  const parsed = sqlDateTime ? new Date(`${sqlDateTime[1]}T${sqlDateTime[2]}Z`) : new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function buildSuspensionRequestBody(
  days: number,
  startDate: string,
  todayDate: string,
): CustomerPortalIspSuspensionRequest | null {
  const trimmed = startDate.trim();
  if (!trimmed) {
    return { days };
  }
  const chosen = parseLocalDateInput(trimmed);
  const today = parseLocalDateInput(todayDate);
  if (!chosen || !today) {
    return null;
  }
  const maxDate = addLocalDays(today, MAX_SUSPEND_START_AHEAD_DAYS);
  if (chosen.getTime() < today.getTime() || chosen.getTime() > maxDate.getTime()) {
    return null;
  }
  if (chosen.getTime() === today.getTime()) {
    return { days };
  }
  return { startsAt: chosen.toISOString(), days };
}

export function speedLabel(kbps: number | null | undefined): string {
  if (!kbps || kbps <= 0) return '0 Mbps';
  if (kbps >= 1000000) return `${(kbps / 1000000).toFixed(1)} Gbps`;
  return `${Math.round(kbps / 1000)} Mbps`;
}

export function trafficLabel(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 GB';
  const gib = bytes / (1024 * 1024 * 1024);
  return `${gib.toFixed(1)} GB`;
}

export function canManageSubscriptionRequests(
  role: CustomerPortalRole | null | undefined,
): boolean {
  return role === 'CUSTOMER_OWNER' || role === 'CUSTOMER_ADMIN';
}

export function requestKindKey(kind: string | null | undefined): string {
  switch (kind) {
    case 'address':
      return 'internet.requestKind.address';
    case 'contact':
      return 'internet.requestKind.contact';
    default:
      return 'internet.requestKind.unknown';
  }
}

export function requestStatusKey(status: string | null | undefined): string {
  switch (status) {
    case 'pending':
      return 'internet.requestStatus.pending';
    case 'approved':
      return 'internet.requestStatus.approved';
    case 'rejected':
      return 'internet.requestStatus.rejected';
    default:
      return 'internet.requestStatus.unknown';
  }
}

const KNOWN_WORK_ORDER_KINDS: ReadonlyMap<string, string> = new Map([
  ['INSTALLATION', 'internet.workOrderKind.INSTALLATION'],
  ['REPAIR', 'internet.workOrderKind.REPAIR'],
  ['REMOVAL', 'internet.workOrderKind.REMOVAL'],
  ['ADDRESS_CHANGE', 'internet.workOrderKind.ADDRESS_CHANGE'],
  ['MAINTENANCE', 'internet.workOrderKind.MAINTENANCE'],
  ['INSPECTION', 'internet.workOrderKind.INSPECTION'],
  ['UPGRADE', 'internet.workOrderKind.UPGRADE'],
  ['OTHER', 'internet.workOrderKind.OTHER'],
]);

export function workOrderKindKey(kind: string | null | undefined): string {
  const normalized = typeof kind === 'string' ? kind.trim().toUpperCase() : '';
  return KNOWN_WORK_ORDER_KINDS.get(normalized) ?? 'internet.workOrderKind.unknown';
}

const KNOWN_WORK_ORDER_STATUSES: ReadonlyMap<string, string> = new Map([
  ['OPEN', 'internet.workOrderStatus.open'],
  ['PENDING', 'internet.workOrderStatus.pending'],
  ['SCHEDULED', 'internet.workOrderStatus.scheduled'],
  ['IN_PROGRESS', 'internet.workOrderStatus.inProgress'],
  ['COMPLETED', 'internet.workOrderStatus.completed'],
  ['DONE', 'internet.workOrderStatus.completed'],
  ['CLOSED', 'internet.workOrderStatus.closed'],
  ['CANCELLED', 'internet.workOrderStatus.cancelled'],
  ['CANCELED', 'internet.workOrderStatus.cancelled'],
]);

export function workOrderStatusKey(status: string | null | undefined): string {
  const normalized = typeof status === 'string' ? status.trim().toUpperCase() : '';
  return KNOWN_WORK_ORDER_STATUSES.get(normalized) ?? 'internet.workOrderStatus.unknown';
}

export function normalizeZipDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 8);
}

export function formatZipMask(raw: string): string {
  const digits = normalizeZipDigits(raw);
  if (digits.length <= 5) {
    return digits;
  }
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function isValidZip(raw: string): boolean {
  return normalizeZipDigits(raw).length === 8;
}

export function isValidStateCode(raw: string): boolean {
  return /^[A-Za-z]{2}$/.test(raw.trim());
}

export function isValidEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function formatRequestedSummary(
  kind: string,
  requested: Record<string, unknown> | null | undefined,
): string {
  if (!requested) return '';
  if (kind === 'address') {
    const street = readString(requested['street']);
    const number = readString(requested['number']);
    const complement = readString(requested['complement']);
    const district = readString(requested['district']);
    const city = readString(requested['city']);
    const state = readString(requested['state']);
    const zip = readString(requested['zip']);
    const head = [street, number].filter(Boolean).join(', ');
    const comp = complement ? ` (${complement})` : '';
    const locality = [district, [city, state].filter(Boolean).join('/')].filter(Boolean).join(' - ');
    const tail = zip ? formatZipMask(zip) : '';
    return [`${head}${comp}`.trim(), locality, tail].filter(Boolean).join(', ');
  }
  if (kind === 'contact') {
    const phone = readString(requested['phone']);
    const email = readString(requested['email']);
    return [phone, email].filter(Boolean).join(' · ');
  }
  return '';
}

export const SPEED_TEST_PING_COUNT = 5;
export const SPEED_TEST_DOWNLOAD_BYTES = 10 * 1024 * 1024;
export const SPEED_TEST_UPLOAD_BYTES = 8 * 1024 * 1024;
export const SPEED_TEST_PHASE_TIMEOUT_MS = 30_000;
export const SPEED_TEST_HISTORY_LIMIT = 20;

export type SpeedTestPhase =
  | 'idle'
  | 'ping'
  | 'download'
  | 'upload'
  | 'saving'
  | 'done'
  | 'cancelled'
  | 'error';

export type CustomerPortalIspSpeedTestResult = {
  speedTestUUID: string;
  latencyMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
  downloadBytes: number;
  uploadBytes: number;
  durationMs: number;
  planDownloadKbps: number | null;
  planUploadKbps: number | null;
  userAgent: string | null;
  dateCreated: string;
};

export type CustomerPortalIspSpeedTestHistory = {
  items: CustomerPortalIspSpeedTestResult[];
  downloadKbps: number | null;
  uploadKbps: number | null;
};

export type CustomerPortalIspCreateSpeedTestBody = {
  latencyMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
  downloadBytes: number;
  uploadBytes: number;
  durationMs: number;
  userAgent?: string;
};

export type CustomerPortalIspSpeedTestUploadResult = {
  bytesReceived: number;
  durationMs: number;
};

export class SpeedTestTimeoutError extends Error {
  constructor() {
    super('Speed test timed out');
    this.name = 'SpeedTestTimeoutError';
  }
}

function readNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

export function normalizeSpeedTestResult(
  raw: unknown,
  index = 0,
): CustomerPortalIspSpeedTestResult | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const speedTestUUID =
    readString(
      rec['speedTestUUID'],
      rec['SpeedTestUUID'],
      rec['uuid'],
      rec['UUID'],
      rec['IstUUID'],
    ) ?? `speed-test-${index}`;
  const latencyMs = readNumber(rec['latencyMs'], rec['LatencyMs'], rec['IstLatencyMs']) ?? 0;
  const jitterMs = readNumber(rec['jitterMs'], rec['JitterMs'], rec['IstJitterMs']) ?? 0;
  const downloadMbps =
    readNumber(rec['downloadMbps'], rec['DownloadMbps'], rec['IstDownloadMbps']) ?? 0;
  const uploadMbps = readNumber(rec['uploadMbps'], rec['UploadMbps'], rec['IstUploadMbps']) ?? 0;
  const downloadBytes =
    readNumber(rec['downloadBytes'], rec['DownloadBytes'], rec['IstDownloadBytes']) ?? 0;
  const uploadBytes =
    readNumber(rec['uploadBytes'], rec['UploadBytes'], rec['IstUploadBytes']) ?? 0;
  const durationMs = readNumber(rec['durationMs'], rec['DurationMs'], rec['IstDurationMs']) ?? 0;
  const planDownloadKbps = readNumber(
    rec['planDownloadKbps'],
    rec['PlanDownloadKbps'],
    rec['IstPlanDownloadKbps'],
    rec['downloadKbps'],
    rec['DownloadKbps'],
  );
  const planUploadKbps = readNumber(
    rec['planUploadKbps'],
    rec['PlanUploadKbps'],
    rec['IstPlanUploadKbps'],
    rec['uploadKbps'],
    rec['UploadKbps'],
  );
  const userAgent = readString(rec['userAgent'], rec['UserAgent'], rec['IstUserAgent']);
  const dateCreated =
    readString(rec['dateCreated'], rec['DateCreated'], rec['IstDateCreated'], rec['createdAt']) ??
    '';

  return {
    speedTestUUID,
    latencyMs,
    jitterMs,
    downloadMbps,
    uploadMbps,
    downloadBytes,
    uploadBytes,
    durationMs,
    planDownloadKbps,
    planUploadKbps,
    userAgent,
    dateCreated,
  };
}

export function calculatePingMetrics(samplesMs: readonly number[]): {
  latencyMs: number;
  jitterMs: number;
} {
  const valid = samplesMs.filter((v) => Number.isFinite(v) && v >= 0);
  if (valid.length === 0) {
    return { latencyMs: 0, jitterMs: 0 };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  let jitter = 0;
  if (valid.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < valid.length; i++) {
      diffSum += Math.abs(valid[i] - valid[i - 1]);
    }
    jitter = diffSum / (valid.length - 1);
  }

  return {
    latencyMs: Math.round(median * 10) / 10,
    jitterMs: Math.round(jitter * 10) / 10,
  };
}

export function calculateMbps(bytes: number, durationMs: number): number {
  if (!Number.isFinite(bytes) || !Number.isFinite(durationMs) || bytes <= 0 || durationMs <= 0) {
    return 0;
  }
  const mbps = (bytes * 8) / (durationMs * 1000);
  return Math.round(mbps * 100) / 100;
}

export function formatSpeedMbps(mbps: number | null | undefined): string {
  if (typeof mbps !== 'number' || !Number.isFinite(mbps) || mbps <= 0) {
    return '0 Mbps';
  }
  return `${mbps.toFixed(1)} Mbps`;
}

export function formatSpeedTestBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return '0 MB';
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function formatSpeedTestDuration(durationMs: number | null | undefined): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '0.0 s';
  }
  return `${(durationMs / 1000).toFixed(1)} s`;
}

export function speedComparisonPercent(
  measuredMbps: number,
  planKbps: number | null | undefined,
): number | null {
  if (
    typeof measuredMbps !== 'number' ||
    !Number.isFinite(measuredMbps) ||
    typeof planKbps !== 'number' ||
    !Number.isFinite(planKbps) ||
    planKbps <= 0
  ) {
    return null;
  }
  const planMbps = planKbps / 1000;
  return Math.round((measuredMbps / planMbps) * 100);
}

export function buildSpeedTestUploadBlob(sizeBytes: number): Blob {
  const chunkSize = 64 * 1024;
  const seed = new Uint8Array(Math.min(chunkSize, sizeBytes));
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(seed);
  } else {
    for (let i = 0; i < seed.length; i++) {
      seed[i] = (i * 31 + 17) & 0xff;
    }
  }
  const parts: BlobPart[] = [];
  let remaining = sizeBytes;
  while (remaining > 0) {
    if (remaining >= seed.length) {
      parts.push(seed);
      remaining -= seed.length;
    } else {
      parts.push(seed.subarray(0, remaining));
      remaining = 0;
    }
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export function mapSpeedTestErrorKey(error: unknown): string {
  if (error instanceof SpeedTestTimeoutError) {
    return 'internet.speedTest.errors.timeout';
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'internet.speedTest.errors.timeout';
  }
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'internet.errors.permissionDenied';
    }
    if (error.status === 408) {
      return 'internet.speedTest.errors.timeout';
    }
    if (error.status === 413) {
      return 'internet.speedTest.errors.payloadTooLarge';
    }
    if (error.status === 429) {
      return 'internet.speedTest.errors.quotaExceeded';
    }
    if (error.status === 409) {
      return 'internet.speedTest.errors.concurrentTest';
    }
    const combined = `${error.code ?? ''} ${error.message}`.toLowerCase();
    if (/quota|rate.?limit|too many|60\s*s|24\s*h/.test(combined)) {
      return 'internet.speedTest.errors.quotaExceeded';
    }
    if (/concurrent|in.?progress|already running|simult/.test(combined)) {
      return 'internet.speedTest.errors.concurrentTest';
    }
    if (/timeout|timed out/.test(combined)) {
      return 'internet.speedTest.errors.timeout';
    }
  }
  return 'internet.speedTest.errors.failed';
}
