import { ApiError } from '../../services/api.service';
import type { PortalMember, PortalRule, TeamCreateBody, TeamRole, TeamUpdateBody } from '../../services/portal-team.service';

export const isOn = (value: unknown): boolean => value === true || Number(value) === 1;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isActiveMember = (member: Pick<PortalMember, 'Status'>): boolean => isOn(member.Status);
export const isOwner = (member: Pick<PortalMember, 'Role'>): boolean => member.Role === 'CUSTOMER_OWNER';

/** Actions show only where the API says the caller may edit; the primary owner is never editable here. */
export const canEditMember = (member: Pick<PortalMember, 'IsPrimary' | 'CanEdit'>): boolean => !isOn(member.IsPrimary) && isOn(member.CanEdit);

export type MemberAction = 'create' | 'update' | 'delete';

/**
 * The customer-portal session currently exposes the caller's role, but not its rule list.
 * Owner/admin are the roles that can manage customer users; the API remains authoritative.
 */
export function hasMemberRule(callerRole: string | null | undefined, action: MemberAction): boolean {
  if (callerRole !== 'CUSTOMER_OWNER' && callerRole !== 'CUSTOMER_ADMIN') return false;
  return action === 'create' || action === 'update' || action === 'delete';
}

export const canAddMember = (callerRole: string | null | undefined): boolean => hasMemberRule(callerRole, 'create');
export const canUpdateMember = (member: Pick<PortalMember, 'IsPrimary' | 'CanEdit'>, callerRole: string | null | undefined): boolean =>
  hasMemberRule(callerRole, 'update') && canEditMember(member);
export const canDeleteMember = (member: Pick<PortalMember, 'IsPrimary' | 'CanEdit'>, callerRole: string | null | undefined): boolean =>
  hasMemberRule(callerRole, 'delete') && canEditMember(member);

/** Roles the caller can assign: only the owner appoints administrators (the server enforces it too). */
export function roleOptions(callerRole: string | null | undefined, current?: string): TeamRole[] {
  return callerRole === 'CUSTOMER_OWNER' || current === 'CUSTOMER_ADMIN' ? ['CUSTOMER_USER', 'CUSTOMER_ADMIN'] : ['CUSTOMER_USER'];
}

export type SessionContact = { name?: string | null; email?: string | null; username?: string | null };

/** Name and e-mail of a row; the primary owner has none of its own, so the session contact fills in. */
export function memberDisplay(member: Pick<PortalMember, 'Name' | 'Email' | 'Username' | 'IsPrimary'>, session?: SessionContact | null): { name: string; email: string } {
  const own = isOn(member.IsPrimary) ? session : null;
  return {
    name: member.Name?.trim() || own?.name?.trim() || member.Username,
    email: member.Email?.trim() || own?.email?.trim() || '',
  };
}

export type MemberForm = { name: string; email: string; role: string };
export const validMemberForm = (form: MemberForm): boolean => form.name.trim().length > 0 && form.name.trim().length <= 150 && EMAIL_PATTERN.test(form.email.trim()) && form.email.trim().length <= 254;

export function createBody(form: MemberForm, uuid: string): TeamCreateBody {
  return { uuid, name: form.name.trim(), email: form.email.trim(), role: form.role === 'CUSTOMER_ADMIN' ? 'CUSTOMER_ADMIN' : 'CUSTOMER_USER' };
}
export function updateBody(form: MemberForm, status: boolean): TeamUpdateBody {
  return { name: form.name.trim(), email: form.email.trim(), role: form.role, status: status ? 1 : 0 };
}
/** Body of enable/disable: the other fields are kept as listed. */
export function statusBody(member: PortalMember, active: boolean): TeamUpdateBody {
  return { name: member.Name?.trim() ?? '', email: member.Email?.trim() ?? '', role: member.Role, status: active ? 1 : 0 };
}

export type RuleGroup = { module: string; rules: PortalRule[] };
/** Rules grouped by module, keeping the order they came in. */
export function ruleGroups(rules: PortalRule[]): RuleGroup[] {
  const groups = new Map<string, PortalRule[]>();
  for (const rule of rules) groups.set(rule.Module, [...(groups.get(rule.Module) ?? []), rule]);
  return [...groups].map(([module, list]) => ({ module, rules: list }));
}

export type KeyWithParams = { key: string; params?: Record<string, string> };

/** Translation key of a failed team request: the error code decides first, then the HTTP status. */
export function teamErrorKey(error: unknown): KeyWithParams {
  if (!(error instanceof ApiError)) return { key: 'users.error.generic' };
  switch (error.code) {
    case 'PORTAL_TEAM_LIMIT': return { key: 'users.error.limit' };
    case 'PORTAL_DUPLICATE': return { key: 'users.error.duplicate' };
    case 'CUSTOMER_PORTAL_EMAIL_FAILED': return { key: 'users.error.email' };
    case 'VALIDATION_FAILED': return { key: 'users.error.validation' };
    case 'NOT_FOUND': return { key: 'users.error.notFound' };
  }
  switch (error.status) {
    case 400: case 422: return { key: 'users.error.validation' };
    case 404: return { key: 'users.error.notFound' };
    case 409: return { key: 'users.error.duplicate' };
    case 429: return { key: 'users.error.rate' };
    case 502: return { key: 'users.error.email' };
    default: return { key: 'users.error.generic' };
  }
}
