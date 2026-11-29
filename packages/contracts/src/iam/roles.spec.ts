import { CandidateLoginSettingsSchema } from '../auth/auth';
import { PERMISSION_CODES, PERMISSIONS, widestScope } from './permissions';
import { SYSTEM_ROLES } from './roles';

describe('permission catalogue', () => {
  it('uses module.resource.action codes', () => {
    for (const code of PERMISSION_CODES) {
      expect(code).toMatch(/^[a-z]+\.[a-z]+\.[a-z_]+$/);
      expect(PERMISSIONS[code].length).toBeGreaterThan(0);
    }
  });

  it('picks the wider scope', () => {
    expect(widestScope('own', 'team')).toBe('team');
    expect(widestScope('all', 'org')).toBe('all');
    expect(widestScope('org', 'org')).toBe('org');
  });
});

describe('system roles (PRD §3.3)', () => {
  const role = (key: string) => {
    const found = SYSTEM_ROLES.find((r) => r.key === key);
    if (!found) throw new Error(`missing role ${key}`);
    return found;
  };

  it('defines the 11 roles from the matrix with unique keys', () => {
    const keys = SYSTEM_ROLES.map((r) => r.key);
    expect(new Set(keys).size).toBe(11);
  });

  it('only grants known permissions', () => {
    for (const r of SYSTEM_ROLES) {
      for (const code of Object.keys(r.grants)) expect(PERMISSION_CODES).toContain(code);
    }
  });

  it('keeps client roles inside their org', () => {
    for (const r of SYSTEM_ROLES.filter((x) => x.userType === 'client')) {
      for (const scope of Object.values(r.grants)) expect(['own', 'org']).toContain(scope);
    }
  });

  it('matches key cells of the matrix', () => {
    expect(role('recruiter').grants['jobs.job.approve']).toBeUndefined();
    expect(role('recruiter').grants['submissions.submission.create']).toBeUndefined(); // via screener
    expect(role('screener').grants['submissions.submission.create']).toBe('own');
    expect(role('team_lead').grants['jobs.job.approve']).toBe('team');
    expect(role('client_admin').grants['submissions.submission.decide']).toBe('org');
    expect(role('interviewer').grants['interviews.feedback.create']).toBe('own');
    expect(role('bd').grants['leads.lead.manage']).toBe('own');
    expect(role('finance').grants['billing.invoice.manage']).toBe('all');
    expect(role('super_admin').grants['iam.user.manage']).toBe('all');
    expect(role('super_admin').grants['candidates.self.manage']).toBeUndefined();
  });
});

describe('CandidateLoginSettingsSchema', () => {
  it('allows either channel to be switched off', () => {
    expect(CandidateLoginSettingsSchema.safeParse({ smsOtp: false, emailOtp: true }).success).toBe(
      true,
    );
    expect(CandidateLoginSettingsSchema.safeParse({ smsOtp: true, emailOtp: false }).success).toBe(
      true,
    );
  });

  it('refuses to switch every method off', () => {
    expect(CandidateLoginSettingsSchema.safeParse({ smsOtp: false, emailOtp: false }).success).toBe(
      false,
    );
  });
});
