import { bulkDecisionTargets, sharedSkills } from './submissions';

describe('bulkDecisionTargets', () => {
  const items = [
    { id: 'a', status: 'pending' as const },
    { id: 'b', status: 'on_hold' as const },
    { id: 'c', status: 'shortlisted' as const },
    { id: 'd', status: 'rejected' as const },
    { id: 'e', status: 'info_requested' as const },
  ];

  it('shortlists only profiles still open for it', () => {
    expect(bulkDecisionTargets(items, 'shortlist').map((s) => s.id)).toEqual(['a', 'b', 'e']);
  });

  it('holds only pending or info-requested profiles', () => {
    expect(bulkDecisionTargets(items, 'hold').map((s) => s.id)).toEqual(['a', 'e']);
  });

  it('rejects anything not already rejected', () => {
    expect(bulkDecisionTargets(items, 'reject').map((s) => s.id)).toEqual(['a', 'b', 'c', 'e']);
  });
});

describe('sharedSkills', () => {
  it('keeps skills every profile has, ignoring case', () => {
    expect(
      sharedSkills([
        ['Java', 'Spring', 'AWS'],
        ['aws', 'java', 'Kafka'],
        ['JAVA', 'AWS'],
      ]),
    ).toEqual(['Java', 'AWS']);
  });

  it('is empty for fewer than two profiles', () => {
    expect(sharedSkills([['Java']])).toEqual([]);
    expect(sharedSkills([])).toEqual([]);
  });
});
