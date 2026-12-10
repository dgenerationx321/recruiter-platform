import { decideWorkflow } from './stage-machine';
import { canMakeOffer, canRecordJoining, dbDate, isoDay, offerActions } from './offer-rules';

describe('offer rules', () => {
  it('an offer follows a client shortlist, once', () => {
    const base = { status: 'active', clientStatus: 'shortlisted', hasOffer: false } as const;
    expect(canMakeOffer({ ...base, stage: 'interview' })).toBe(true);
    expect(canMakeOffer({ ...base, stage: 'client_shortlisted' })).toBe(true);
    expect(canMakeOffer({ ...base, stage: 'submitted' })).toBe(false);
    expect(canMakeOffer({ ...base, stage: 'interview', hasOffer: true })).toBe(false);
    expect(canMakeOffer({ ...base, stage: 'interview', clientStatus: 'on_hold' })).toBe(false);
    expect(canMakeOffer({ ...base, stage: 'interview', status: 'on_hold' })).toBe(false);
  });

  it('moves to Offered from a shortlist or interview, and Joined makes a hire', () => {
    expect(decideWorkflow({ stage: 'interview', status: 'active' }, 'offered').ok).toBe(true);
    expect(decideWorkflow({ stage: 'qc_passed', status: 'active' }, 'offered').ok).toBe(false);
    const joined = decideWorkflow({ stage: 'offered', status: 'active' }, 'joined');
    expect(joined).toEqual({ ok: true, next: { stage: 'joined', status: 'hired' } });
  });

  it('offer actions follow its status; joining needs an accepted offer', () => {
    expect(offerActions('made', true)).toEqual(['accept', 'decline', 'revoke', 'update']);
    expect(offerActions('accepted', true)).toEqual(['revoke', 'update']);
    expect(offerActions('declined', true)).toEqual([]);
    expect(offerActions('made', false)).toEqual([]);
    expect(
      canRecordJoining({ offerStatus: 'accepted', appStatus: 'active', hasJoining: false }),
    ).toBe(true);
    expect(canRecordJoining({ offerStatus: 'made', appStatus: 'active', hasJoining: false })).toBe(
      false,
    );
    expect(
      canRecordJoining({ offerStatus: 'accepted', appStatus: 'active', hasJoining: true }),
    ).toBe(false);
  });

  it('round-trips DATE columns', () => {
    expect(isoDay(dbDate('2026-12-20'))).toBe('2026-12-20');
  });
});
