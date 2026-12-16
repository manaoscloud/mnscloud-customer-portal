import { canDecide, holdLabel, isDue } from './ged-retention';

describe('GED retention helpers', () => {
  it('recognizes due, no-policy and waiting dates', () => {
    expect(isDue('2026-12-15', new Date('2026-12-15T12:00:00Z'))).toBe(true);
    expect(isDue('9999-12-31')).toBe(false);
    expect(isDue(null)).toBe(false);
  });
  it('prioritizes the customer hold for display', () => {
    expect(holdLabel({ RdcCustomerHold: 1, RdcLegalHold: 1 })).toBe('customer');
    expect(holdLabel({ RdcCustomerHold: 0, RdcLegalHold: 1 })).toBe('reseller');
  });
  it('does not allow the requester to decide', () => {
    expect(canDecide({ CanDecideDisposal: 1, RdcDisposalRequestedByRegCustomerUserRcsUUID: 'u1' }, 'u1')).toBe(false);
    expect(canDecide({ CanDecideDisposal: 1, RdcDisposalRequestedByRegCustomerUserRcsUUID: 'u1' }, 'u2')).toBe(true);
  });
});
