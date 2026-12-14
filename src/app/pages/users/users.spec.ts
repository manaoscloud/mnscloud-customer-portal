import { describe, expect, it } from 'vitest';
import { ApiError } from '../../services/api.service';
import type { PortalMember, PortalRule } from '../../services/portal-team.service';
import {
  canEditMember, createBody, isActiveMember, memberDisplay, roleOptions, ruleGroups, statusBody, teamErrorKey, updateBody, validMemberForm,
} from './users';

const member = (over: Partial<PortalMember> = {}): PortalMember => ({
  PortalUserUUID: 'U', Username: 'ana.silva', Name: 'Ana', Email: 'ana@example.test', Role: 'CUSTOMER_USER', Status: 1, IsPrimary: 0, CanEdit: 1, ...over,
});
const rule = (RuleCode: string, Module: string, over: Partial<PortalRule> = {}): PortalRule => ({ RuleCode, Module, Description: RuleCode, Allowed: 0, Editable: 1, ...over });

describe('team member rows', () => {
  it('reads 0/1 and boolean flags', () => {
    expect(isActiveMember({ Status: 1 })).toBe(true);
    expect(isActiveMember({ Status: true })).toBe(true);
    expect(isActiveMember({ Status: 0 })).toBe(false);
  });
  it('edits only rows the API allows and never the primary owner', () => {
    expect(canEditMember({ IsPrimary: 0, CanEdit: 1 })).toBe(true);
    expect(canEditMember({ IsPrimary: 0, CanEdit: 0 })).toBe(false);
    expect(canEditMember({ IsPrimary: 1, CanEdit: 1 })).toBe(false);
  });
  it('falls back to the session contact (primary only) or the login', () => {
    const primary = member({ Name: null, Email: null, IsPrimary: 1, Role: 'CUSTOMER_OWNER' });
    expect(memberDisplay(primary, { name: 'Acme', email: 'a@acme.test' })).toEqual({ name: 'Acme', email: 'a@acme.test' });
    expect(memberDisplay(primary, null)).toEqual({ name: 'ana.silva', email: '' });
    expect(memberDisplay(member({ Name: null, Email: null }), { name: 'Acme', email: 'a@acme.test' })).toEqual({ name: 'ana.silva', email: '' });
    expect(memberDisplay(member(), { name: 'Acme' })).toEqual({ name: 'Ana', email: 'ana@example.test' });
  });
});

describe('role options and payloads', () => {
  it('offers the admin role only to the owner', () => {
    expect(roleOptions('CUSTOMER_OWNER')).toEqual(['CUSTOMER_USER', 'CUSTOMER_ADMIN']);
    expect(roleOptions('CUSTOMER_ADMIN')).toEqual(['CUSTOMER_USER']);
    expect(roleOptions(null)).toEqual(['CUSTOMER_USER']);
    expect(roleOptions('CUSTOMER_ADMIN', 'CUSTOMER_ADMIN')).toEqual(['CUSTOMER_USER', 'CUSTOMER_ADMIN']);
  });
  it('validates name and e-mail', () => {
    expect(validMemberForm({ name: ' Ana ', email: 'ana@example.test', role: 'CUSTOMER_USER' })).toBe(true);
    expect(validMemberForm({ name: ' ', email: 'ana@example.test', role: 'CUSTOMER_USER' })).toBe(false);
    expect(validMemberForm({ name: 'Ana', email: 'ana@', role: 'CUSTOMER_USER' })).toBe(false);
  });
  it('builds create and update bodies without any password', () => {
    expect(createBody({ name: ' Ana ', email: ' ana@example.test ', role: 'CUSTOMER_ADMIN' }, 'ABC')).toEqual({ uuid: 'ABC', name: 'Ana', email: 'ana@example.test', role: 'CUSTOMER_ADMIN' });
    expect(createBody({ name: 'Ana', email: 'a@b.co', role: 'CUSTOMER_OWNER' }, 'ABC').role).toBe('CUSTOMER_USER');
    expect(updateBody({ name: 'Ana', email: 'a@b.co', role: 'CUSTOMER_USER' }, false)).toEqual({ name: 'Ana', email: 'a@b.co', role: 'CUSTOMER_USER', status: 0 });
    expect(statusBody(member(), false)).toEqual({ name: 'Ana', email: 'ana@example.test', role: 'CUSTOMER_USER', status: 0 });
    expect(JSON.stringify(createBody({ name: 'Ana', email: 'a@b.co', role: 'CUSTOMER_USER' }, 'ABC'))).not.toMatch(/password/i);
  });
});

describe('rule grouping', () => {
  it('groups by module keeping module and rule order', () => {
    const rules = [rule('a', 'GED'), rule('b', 'Users'), rule('c', 'GED', { Editable: 0 })];
    expect(ruleGroups(rules).map((g) => [g.module, g.rules.map((r) => r.RuleCode)])).toEqual([['GED', ['a', 'c']], ['Users', ['b']]]);
    expect(ruleGroups([])).toEqual([]);
  });
});

describe('error keys', () => {
  const err = (status: number, code?: string) => new ApiError('x', status, code);
  it('maps codes first, then statuses', () => {
    expect(teamErrorKey(err(409, 'PORTAL_TEAM_LIMIT')).key).toBe('users.error.limit');
    expect(teamErrorKey(err(409, 'PORTAL_DUPLICATE')).key).toBe('users.error.duplicate');
    expect(teamErrorKey(err(502, 'CUSTOMER_PORTAL_EMAIL_FAILED')).key).toBe('users.error.email');
    expect(teamErrorKey(err(400, 'VALIDATION_FAILED')).key).toBe('users.error.validation');
    expect(teamErrorKey(err(404)).key).toBe('users.error.notFound');
    expect(teamErrorKey(err(429)).key).toBe('users.error.rate');
    expect(teamErrorKey(err(500)).key).toBe('users.error.generic');
    expect(teamErrorKey(new Error('offline')).key).toBe('users.error.generic');
  });
});
