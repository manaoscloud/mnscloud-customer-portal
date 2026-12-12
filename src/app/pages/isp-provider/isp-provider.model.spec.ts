import { describe, expect, it } from 'vitest';
import { ApiError } from '../../services/api.service';
import { actions, canRead, canWrite, errorKey, formPayload, formValues, PLAN_FIELDS, type Account } from './isp-provider.model';

const account: Account = { IanUUID: 'account-a', IanName: 'Example provider' };
describe('provider portal contract', () => {
  it('defaults missing, false and malformed capability flags to denied', () => {
    expect(canRead(null, 'summary')).toBe(false);
    expect(canRead(account, 'summary')).toBe(true);
    for (const value of [undefined, null, 0, '1', 'true']) {
      const scoped = { ...account, CanWritePlans: value, CanReadNetwork: value } as Account;
      expect(canWrite(scoped, 'plans')).toBe(false);
      expect(canRead(scoped, 'network')).toBe(false);
    }
    expect(canWrite({ ...account, CanWritePlans: 1 }, 'plans')).toBe(true);
    expect(canWrite({ ...account, CanWritePlans: 1 }, 'subscriptions')).toBe(false);
  });
  it('offers only the supported transitions, with no action for unknown states', () => {
    expect(actions({ IsbStatus: 'pending' })).toEqual(['activate', 'cancel']);
    expect(actions({ IsbStatus: 'active' })).toEqual(['suspend', 'cancel']);
    expect(actions({ IsbStatus: 'suspended' })).toEqual(['resume', 'cancel']);
    expect(actions({ IsbStatus: 'cancelled' })).toEqual([]);
    expect(actions({ IsbStatus: 'unknown' })).toEqual([]);
  });
  it('projects editable plan fields and revision without leaking scope or row internals', () => {
    const row = { IpnName: 'Example', IpnDownloadKbps: 1000, IpnUploadKbps: 1000,
      AuthenticationProfileAapUUID: 'profile-a', IpnMonthlyPrice: '25.50', IpnStatus: 0,
      IpnRevision: 3, InternalNotes: 'not public', TenantUUID: 'ignored' };
    const form = { ...formValues(PLAN_FIELDS, row), TenantUUID: 'ignored', customerUUID: 'ignored' };
    const payload = formPayload(PLAN_FIELDS, form, row.IpnRevision);
    expect(payload).toMatchObject({ name: 'Example', monthlyPrice: 25.5, status: 0, revision: 3 });
    expect(payload['reducedAuthenticationProfileUUID']).toBeNull();
    expect(payload).not.toHaveProperty('TenantUUID');
    expect(payload).not.toHaveProperty('InternalNotes');
    expect(payload).not.toHaveProperty('customerUUID');
  });
  it('maps business errors without displaying raw server diagnostics', () => {
    expect(errorKey(new ApiError('private diagnostic', 404))).toBe('ispProvider.accessChanged');
    expect(errorKey(new ApiError('private diagnostic', 402))).toBe('ispProvider.contractRequired');
    expect(errorKey(new ApiError('private diagnostic', 409, 'ISP_ACCOUNT_IDENTITY_INCOMPLETE'))).toBe('ispProvider.identityRequired');
    expect(errorKey(new ApiError('private diagnostic', 409))).toBe('ispProvider.conflict');
    expect(errorKey(new Error('private diagnostic'))).toBe('ispProvider.error');
  });
});
