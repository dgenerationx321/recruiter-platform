import { checkMasterShape, slugFor } from './master-rules';

describe('checkMasterShape', () => {
  it('accepts plain types without extra fields', () => {
    expect(checkMasterShape('skills', {})).toBeNull();
  });

  it('rejects location or reason fields on other types', () => {
    expect(checkMasterShape('skills', { kind: 'city' })?.path).toBe('kind');
    expect(checkMasterShape('industries', { category: 'job_closure' })?.path).toBe('category');
  });

  it('requires a category for reason codes', () => {
    expect(checkMasterShape('reason-codes', {})?.path).toBe('category');
    expect(checkMasterShape('reason-codes', { category: 'candidate_drop' })).toBeNull();
  });

  it('models locations as a state → city tree', () => {
    expect(checkMasterShape('locations', {})?.path).toBe('kind');
    expect(checkMasterShape('locations', { kind: 'state', stateCode: '27' })).toBeNull();
    expect(checkMasterShape('locations', { kind: 'state', parentId: '1' })?.path).toBe('parentId');
    expect(checkMasterShape('locations', { kind: 'city' })?.path).toBe('parentId');
    expect(checkMasterShape('locations', { kind: 'city', parentId: '1' })).toBeNull();
    expect(
      checkMasterShape('locations', { kind: 'city', parentId: '1', stateCode: '27' })?.path,
    ).toBe('stateCode');
  });
});

describe('slugFor', () => {
  it('qualifies cities with their state so names can repeat across states', () => {
    expect(slugFor('Aurangabad', 'Bihar')).toBe('aurangabad-bihar');
    expect(slugFor('Aurangabad', 'Maharashtra')).toBe('aurangabad-maharashtra');
    expect(slugFor('Maharashtra')).toBe('maharashtra');
  });
});
