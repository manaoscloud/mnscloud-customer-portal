import { ApiError } from '../../services/api.service';

export type SupportTicketFilterStatus = 'open' | 'resolved' | 'closed';

export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'pending'
  | 'resolved'
  | 'closed'
  | 'canceled';

export type SupportTicketEventAuthorKind = 'agent' | 'requester' | 'system';

export interface SupportTicketType {
  typeUUID: string;
  name: string;
  isDefault: boolean;
}

export interface SupportTicketSummary {
  ticketUUID: string;
  ticketID: string;
  subject: string;
  status: SupportTicketStatus;
  typeName: string;
  moduleCode: string | null;
  subscriptionUUID: string | null;
  subscriptionID: string | number | null;
  openedAt: string;
  lastActivityAt: string;
  awaitingCustomer: boolean;
}

export interface SupportTicketEvent {
  eventUUID: string;
  type: string;
  authorKind: SupportTicketEventAuthorKind;
  message: string | null;
  statusFrom: string | null;
  statusTo: string | null;
  createdAt: string;
}

export interface SupportTicketDetail extends SupportTicketSummary {
  description: string;
  closedAt: string | null;
  canReply: boolean;
  events: SupportTicketEvent[];
}

export interface SupportTicketConversationMessage {
  conversationUUID: string;
  messageUUID: string;
  direction: string;
  authorKind: string;
  authorName: string | null;
  body: string | null;
  media: string | null;
  mediaPending: boolean;
  attachmentReference: string | null;
  pendingAttachmentReference: string | null;
  mediaImportState: string | null;
  mediaImportNextAt: string | null;
  createdAt: string;
}

export interface SupportTicketConversationMessagePage {
  items: SupportTicketConversationMessage[];
  nextBefore: string | null;
  limit: number;
}

export interface SupportTicketListPage {
  items: SupportTicketSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateSupportTicketPayload {
  subject: string;
  description: string;
  typeUUID?: string;
  subscriptionUUID?: string;
  requestKey?: string;
}

export const KNOWN_SUPPORT_PORTAL_ERRORS: ReadonlyMap<string, string> = new Map([
  ['Support portal access is unavailable', 'support.errors.permissionDenied'],
  ['Support ticket not found', 'support.errors.ticketNotFound'],
  ['Internet subscription not found or not published', 'support.errors.subscriptionNotFound'],
  ['Support ticket is closed', 'support.errors.ticketClosed'],
  ['Support ticket request key conflict', 'support.errors.requestKeyConflict'],
  ['Too many support tickets', 'support.errors.tooManyTickets'],
]);

function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

function toStringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function normalizeTicketConversationMessage(
  raw: Record<string, unknown>,
): SupportTicketConversationMessage {
  return {
    conversationUUID: String(raw['conversationUUID'] ?? raw['ConversationUUID'] ?? ''),
    messageUUID: String(raw['messageUUID'] ?? raw['MessageUUID'] ?? ''),
    direction: String(raw['direction'] ?? raw['Direction'] ?? ''),
    authorKind: String(raw['authorKind'] ?? raw['AuthorKind'] ?? ''),
    authorName: toStringOrNull(raw['authorName'] ?? raw['AuthorName']),
    body: toStringOrNull(raw['body'] ?? raw['Body']),
    media: toStringOrNull(raw['media'] ?? raw['Media']),
    mediaPending: toBoolean(raw['mediaPending'] ?? raw['MediaPending']),
    attachmentReference: toStringOrNull(raw['attachmentReference'] ?? raw['AttachmentReference']),
    pendingAttachmentReference: toStringOrNull(
      raw['pendingAttachmentReference'] ?? raw['PendingAttachmentReference'],
    ),
    mediaImportState: toStringOrNull(raw['mediaImportState'] ?? raw['MediaImportState']),
    mediaImportNextAt: toStringOrNull(raw['mediaImportNextAt'] ?? raw['MediaImportNextAt']),
    createdAt: String(raw['createdAt'] ?? raw['CreatedAt'] ?? ''),
  };
}

export function normalizeTicketType(raw: Record<string, unknown>): SupportTicketType {
  return {
    typeUUID: String(raw['typeUUID'] ?? raw['TypeUUID'] ?? ''),
    name: String(raw['name'] ?? raw['Name'] ?? ''),
    isDefault: toBoolean(raw['isDefault'] ?? raw['IsDefault']),
  };
}

export function normalizeTicketSummary(raw: Record<string, unknown>): SupportTicketSummary {
  const subscriptionID = raw['subscriptionID'] ?? raw['SubscriptionID'] ?? null;
  return {
    ticketUUID: String(raw['ticketUUID'] ?? raw['TicketUUID'] ?? ''),
    ticketID: String(raw['ticketID'] ?? raw['TicketID'] ?? ''),
    subject: String(raw['subject'] ?? raw['Subject'] ?? ''),
    status: (raw['status'] ?? raw['Status'] ?? 'open') as SupportTicketStatus,
    typeName: String(raw['typeName'] ?? raw['TypeName'] ?? ''),
    moduleCode: toStringOrNull(raw['moduleCode'] ?? raw['ModuleCode']),
    subscriptionUUID: toStringOrNull(raw['subscriptionUUID'] ?? raw['SubscriptionUUID']),
    subscriptionID:
      typeof subscriptionID === 'number' || typeof subscriptionID === 'string'
        ? subscriptionID
        : null,
    openedAt: String(raw['openedAt'] ?? raw['OpenedAt'] ?? ''),
    lastActivityAt: String(raw['lastActivityAt'] ?? raw['LastActivityAt'] ?? ''),
    awaitingCustomer: toBoolean(raw['awaitingCustomer'] ?? raw['AwaitingCustomer']),
  };
}

export function normalizeTicketEvent(raw: Record<string, unknown>): SupportTicketEvent {
  return {
    eventUUID: String(raw['eventUUID'] ?? raw['EventUUID'] ?? ''),
    type: String(raw['type'] ?? raw['Type'] ?? 'reply'),
    authorKind: (raw['authorKind'] ?? raw['AuthorKind'] ?? 'system') as SupportTicketEventAuthorKind,
    message: toStringOrNull(raw['message'] ?? raw['Message']),
    statusFrom: toStringOrNull(raw['statusFrom'] ?? raw['StatusFrom']),
    statusTo: toStringOrNull(raw['statusTo'] ?? raw['StatusTo']),
    createdAt: String(raw['createdAt'] ?? raw['CreatedAt'] ?? ''),
  };
}

export function normalizeTicketDetail(raw: Record<string, unknown>): SupportTicketDetail {
  const rawEvents = Array.isArray(raw['events'] ?? raw['Events'])
    ? ((raw['events'] ?? raw['Events']) as Record<string, unknown>[])
    : [];
  return {
    ...normalizeTicketSummary(raw),
    description: String(raw['description'] ?? raw['Description'] ?? ''),
    closedAt: toStringOrNull(raw['closedAt'] ?? raw['ClosedAt']),
    canReply: toBoolean(raw['canReply'] ?? raw['CanReply']),
    events: rawEvents.map(normalizeTicketEvent),
  };
}

export function ticketStatusKey(status: SupportTicketStatus | string | null | undefined): string {
  switch (status) {
    case 'open':
      return 'support.status.open';
    case 'in_progress':
      return 'support.status.inProgress';
    case 'pending':
      return 'support.status.pending';
    case 'resolved':
      return 'support.status.resolved';
    case 'closed':
      return 'support.status.closed';
    case 'canceled':
      return 'support.status.canceled';
    default:
      return 'support.status.open';
  }
}

export function ticketStatusBadgeClass(status: SupportTicketStatus | string | null | undefined): string {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'resolved':
    case 'in_progress':
      return 'info';
    case 'closed':
    case 'canceled':
      return 'muted';
    default:
      return 'success';
  }
}

export function eventAuthorKey(authorKind: SupportTicketEventAuthorKind | string): string {
  switch (authorKind) {
    case 'agent':
      return 'support.detail.authorAgent';
    case 'requester':
      return 'support.detail.authorRequester';
    default:
      return 'support.detail.authorSystem';
  }
}

export function isPermissionDeniedError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

export function mapSupportPortalErrorKey(error: unknown, fallbackKey: string): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const trimmed = message.trim();
  if (trimmed) {
    const mapped = KNOWN_SUPPORT_PORTAL_ERRORS.get(trimmed);
    if (mapped) {
      return mapped;
    }
  }
  if (error instanceof ApiError) {
    if (error.status === 403) return 'support.errors.permissionDenied';
    if (error.status === 429) return 'support.errors.tooManyTickets';
    if (error.status === 409) return 'support.errors.conflict';
    if (error.status === 404) return 'support.errors.ticketNotFound';
  }
  return fallbackKey;
}

export function generateTicketRequestKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `req-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
