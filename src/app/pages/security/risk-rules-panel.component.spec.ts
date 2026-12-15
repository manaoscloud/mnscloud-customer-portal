import { DISTRO_STATES, REASON_CODES, localDate, ruleCanRevoke } from './risk-rules-panel.component';

describe('Risk rules panel helpers', () => {
  it('offers exactly the distribution states of the API, any first', () => {
    expect([...DISTRO_STATES]).toEqual(['', 'affected', 'fix_deferred', 'will_not_fix', 'end_of_life', 'under_investigation']);
    expect([...REASON_CODES]).toEqual(['no_vendor_fix', 'compensating_control', 'not_exploitable', 'risk_accepted']);
  });

  it('builds local dates as YYYY-MM-DD', () => {
    expect(localDate(90)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(localDate(180) > localDate(90)).toBe(true);
  });

  it('revokes only when the row says so', () => {
    expect(ruleCanRevoke({ canRevoke: 1 })).toBe(true);
    expect(ruleCanRevoke({ canRevoke: true })).toBe(true);
    expect(ruleCanRevoke({ canRevoke: 0 })).toBe(false);
  });
});
