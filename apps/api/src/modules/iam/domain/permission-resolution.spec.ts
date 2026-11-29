import { allows, resolvePermissions } from './permission-resolution';

describe('resolvePermissions', () => {
  it('keeps the widest scope when roles overlap', () => {
    const map = resolvePermissions([
      { code: 'jobs.job.read', scope: 'own' },
      { code: 'jobs.job.read', scope: 'team' },
      { code: 'jobs.job.approve', scope: 'team' },
      { code: 'jobs.job.read', scope: 'own' },
    ]);
    expect(map).toEqual({ 'jobs.job.read': 'team', 'jobs.job.approve': 'team' });
  });

  it('ignores unknown codes and scopes instead of trusting them', () => {
    expect(
      resolvePermissions([
        { code: 'jobs.job.nuke', scope: 'all' },
        { code: 'jobs.job.read', scope: 'galaxy' },
      ]),
    ).toEqual({});
  });
});

describe('allows', () => {
  const map = resolvePermissions([{ code: 'iam.user.manage', scope: 'org' }]);

  it('checks the code', () => {
    expect(allows(map, 'iam.user.manage')).toBe(true);
    expect(allows(map, 'iam.role.manage')).toBe(false);
  });

  it('checks the minimum scope', () => {
    expect(allows(map, 'iam.user.manage', 'own')).toBe(true);
    expect(allows(map, 'iam.user.manage', 'org')).toBe(true);
    expect(allows(map, 'iam.user.manage', 'all')).toBe(false);
  });
});
