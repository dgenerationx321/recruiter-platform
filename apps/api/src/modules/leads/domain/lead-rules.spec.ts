import { canEditLead, canMoveLead } from './lead-rules';

describe('lead rules', () => {
  it('lets "own" edit their leads and claim unowned ones', () => {
    expect(canEditLead('all', 'u2', 'u1')).toBe(true);
    expect(canEditLead('own', null, 'u1')).toBe(true);
    expect(canEditLead('own', 'u1', 'u1')).toBe(true);
    expect(canEditLead('own', 'u2', 'u1')).toBe(false);
    expect(canEditLead(undefined, null, 'u1')).toBe(false);
  });

  it('only converting wins a lead, and a won lead stays won', () => {
    expect(canMoveLead('new', 'contacted')).toBe(true);
    expect(canMoveLead('lost', 'contacted')).toBe(true);
    expect(canMoveLead('proposal', 'won')).toBe(false);
    expect(canMoveLead('won', 'lost')).toBe(false);
    expect(canMoveLead('new', 'new')).toBe(false);
  });
});
