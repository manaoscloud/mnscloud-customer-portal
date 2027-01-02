import { ApiError } from '../../services/api.service';

export type SupportTicketFilterStatus = 'open' | 'resolved' | 'closed';

export type SupportTicketScope = 'mine' | 'company';

export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'pending'
  | 'resolved'
  | 'closed'
  | 'canceled';

export type SupportTicketEventAuthorKind = 'agent' | 'requester' | 'system';

export const MAX_SUPPORT_ATTACHMENT_BYTES = 10 * 1024 * 1024;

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
  priorityName: string | null;
  priorityColor: string | null;
  slaResolutionDeadline: string | null;
  isMine: boolean;
}

export interface SupportTicketFollower {
  portalUserUUID: string;
  name: string;
}

export interface SupportTicketFollowerCandidate {
  portalUserUUID: string;
  name: string;
  isFollower: boolean;
}

export interface SupportTicketAttachment {
  attachmentUUID: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  byCustomer: boolean;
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
  slaResponseDeadline: string | null;
  firstResponseAt: string | null;
  agentName: string | null;
  teamName: string | null;
  canManageFollowers: boolean;
  followers: SupportTicketFollower[];
  attachments: SupportTicketAttachment[];
  events: SupportTicketEvent[];
}

export type RemoveFollowerResult =
  | { left: true; ticketUUID: string }
  | { left: false; detail: SupportTicketDetail };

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
  scope: SupportTicketScope;
  canListAll: boolean;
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
  ['Follower already added', 'support.errors.followerAlreadyAdded'],
  ['Cannot remove ticket owner', 'support.errors.cannotRemoveOwner'],
  ['Follower not found', 'support.errors.followerNotFound'],
  ['Attachment limit reached', 'support.errors.attachmentLimitReached'],
  ['Attachment exceeds maximum size', 'support.errors.attachmentTooLarge'],
  ['Unsupported attachment type', 'support.errors.attachmentInvalidType'],
]);

const KNOWN_SUPPORT_ERROR_CODES: ReadonlyMap<string, string> = new Map([
  ['TICKET_CLOSED', 'support.errors.ticketClosed'],
  ['SUPPORT_TICKET_CLOSED', 'support.errors.ticketClosed'],
  ['REQUEST_KEY_CONFLICT', 'support.errors.requestKeyConflict'],
  ['FOLLOWER_ALREADY_EXISTS', 'support.errors.followerAlreadyAdded'],
  ['FOLLOWER_ALREADY_ADDED', 'support.errors.followerAlreadyAdded'],
  ['CANNOT_REMOVE_OWNER', 'support.errors.cannotRemoveOwner'],
  ['OWNER_CANNOT_LEAVE', 'support.errors.cannotRemoveOwner'],
  ['FOLLOWER_NOT_FOUND', 'support.errors.followerNotFound'],
  ['ATTACHMENT_LIMIT_REACHED', 'support.errors.attachmentLimitReached'],
  ['ATTACHMENT_TOO_LARGE', 'support.errors.attachmentTooLarge'],
  ['UNSUPPORTED_ATTACHMENT_TYPE', 'support.errors.attachmentInvalidType'],
]);

export function toBoolean(value: unknown): boolean {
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
    priorityName: toStringOrNull(raw['priorityName'] ?? raw['PriorityName']),
    priorityColor: toStringOrNull(raw['priorityColor'] ?? raw['PriorityColor']),
    slaResolutionDeadline: toStringOrNull(
      raw['slaResolutionDeadline'] ?? raw['SlaResolutionDeadline'],
    ),
    isMine: toBoolean(raw['isMine'] ?? raw['IsMine']),
  };
}

export function normalizeTicketFollower(raw: Record<string, unknown>): SupportTicketFollower {
  return {
    portalUserUUID: String(raw['portalUserUUID'] ?? raw['PortalUserUUID'] ?? ''),
    name: String(raw['name'] ?? raw['Name'] ?? ''),
  };
}

export function normalizeTicketFollowerCandidate(
  raw: Record<string, unknown>,
): SupportTicketFollowerCandidate {
  return {
    portalUserUUID: String(raw['portalUserUUID'] ?? raw['PortalUserUUID'] ?? ''),
    name: String(raw['name'] ?? raw['Name'] ?? ''),
    isFollower: toBoolean(raw['isFollower'] ?? raw['IsFollower']),
  };
}

export function normalizeTicketAttachment(raw: Record<string, unknown>): SupportTicketAttachment {
  return {
    attachmentUUID: String(raw['attachmentUUID'] ?? raw['AttachmentUUID'] ?? ''),
    fileName: String(raw['fileName'] ?? raw['FileName'] ?? ''),
    contentType: String(raw['contentType'] ?? raw['ContentType'] ?? 'application/octet-stream'),
    sizeBytes: Number(raw['sizeBytes'] ?? raw['SizeBytes'] ?? 0),
    createdAt: String(raw['createdAt'] ?? raw['CreatedAt'] ?? ''),
    byCustomer: toBoolean(raw['byCustomer'] ?? raw['ByCustomer']),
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
  const rawFollowers = Array.isArray(raw['followers'] ?? raw['Followers'])
    ? ((raw['followers'] ?? raw['Followers']) as Record<string, unknown>[])
    : [];
  const rawAttachments = Array.isArray(raw['attachments'] ?? raw['Attachments'])
    ? ((raw['attachments'] ?? raw['Attachments']) as Record<string, unknown>[])
    : [];

  return {
    ...normalizeTicketSummary(raw),
    description: String(raw['description'] ?? raw['Description'] ?? ''),
    closedAt: toStringOrNull(raw['closedAt'] ?? raw['ClosedAt']),
    canReply: toBoolean(raw['canReply'] ?? raw['CanReply']),
    slaResponseDeadline: toStringOrNull(raw['slaResponseDeadline'] ?? raw['SlaResponseDeadline']),
    firstResponseAt: toStringOrNull(raw['firstResponseAt'] ?? raw['FirstResponseAt']),
    agentName: toStringOrNull(raw['agentName'] ?? raw['AgentName']),
    teamName: toStringOrNull(raw['teamName'] ?? raw['TeamName']),
    canManageFollowers: toBoolean(raw['canManageFollowers'] ?? raw['CanManageFollowers']),
    followers: rawFollowers.map(normalizeTicketFollower),
    attachments: rawAttachments.map(normalizeTicketAttachment),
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
  if (error instanceof ApiError && error.code) {
    const mappedByCode = KNOWN_SUPPORT_ERROR_CODES.get(error.code.trim().toUpperCase());
    if (mappedByCode) {
      return mappedByCode;
    }
  }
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
    if (error.status === 413) return 'support.errors.attachmentTooLarge';
    if (error.status === 415) return 'support.errors.attachmentInvalidType';
    if (error.status === 409) return 'support.errors.conflict';
    if (error.status === 404) return 'support.errors.ticketNotFound';
  }
  return fallbackKey;
}

export function isAllowedAttachmentFile(file: Pick<File, 'name' | 'type' | 'size'>): boolean {
  if (file.size <= 0 || file.size > MAX_SUPPORT_ATTACHMENT_BYTES) {
    return false;
  }
  const mime = (file.type ?? '').toLowerCase();
  if (mime.startsWith('image/') || mime === 'application/pdf' || mime.startsWith('text/')) {
    return true;
  }
  return /\.(png|jpe?g|gif|webp|bmp|svg|pdf|txt|csv|log|json|xml)$/i.test(file.name);
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function generateTicketRequestKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `req-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
