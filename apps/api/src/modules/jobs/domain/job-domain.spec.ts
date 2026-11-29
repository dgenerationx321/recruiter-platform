import type { JobStatus } from '@recruit/contracts';
import { jobSlug, sanitizeDescription } from './job-content';
import { canEdit, jobInScope, type JobRights, mayTake, permissionsFor } from './job-policy';
import { canTransition, nextStatus } from './job-state-machine';

describe('job state machine', () => {
  it.each([
    ['draft', 'submit', 'pending_approval'],
    ['changes_requested', 'submit', 'pending_approval'],
    ['pending_approval', 'approve', 'live'],
    ['pending_approval', 'request_changes', 'changes_requested'],
    ['live', 'pause', 'on_hold'],
    ['on_hold', 'resume', 'live'],
  ] as const)('%s --%s--> %s', (from, action, to) => {
    expect(nextStatus(from, action)).toBe(to);
  });

  it('closes as filled only after going live', () => {
    expect(nextStatus('live', 'close', 'filled')).toBe('filled');
    expect(nextStatus('on_hold', 'close', 'filled')).toBe('filled');
    expect(() => nextStatus('draft', 'close', 'filled')).toThrow(/cannot be closed/);
  });

  it('cancels from any open status but never reopens a closed job', () => {
    for (const from of [
      'draft',
      'pending_approval',
      'changes_requested',
      'live',
      'on_hold',
    ] as const) {
      expect(nextStatus(from, 'close', 'cancelled')).toBe('cancelled');
    }
    for (const from of ['filled', 'cancelled'] as const) {
      expect(canTransition(from, 'close')).toBe(false);
      expect(canTransition(from, 'resume')).toBe(false);
    }
  });

  it('rejects skipping approval', () => {
    expect(() => nextStatus('draft', 'approve')).toThrow(
      expect.objectContaining({ code: 'JOB_INVALID_TRANSITION' }),
    );
    expect(() => nextStatus('live', 'submit')).toThrow();
  });
});

describe('job policy', () => {
  const me = 'U1';
  const rights = (overrides: Partial<JobRights>): JobRights => ({
    kind: 'internal',
    userId: me,
    create: false,
    update: false,
    approve: false,
    assign: false,
    ...overrides,
  });
  const job = (status: JobStatus, createdBy: string | null = me) => ({ status, createdBy });

  it('lets a client requester edit only before approval or when changes are requested', () => {
    const client = rights({ kind: 'client', create: true });
    expect(canEdit(job('draft'), client)).toBe(true);
    expect(canEdit(job('changes_requested'), client)).toBe(true);
    expect(canEdit(job('pending_approval'), client)).toBe(false);
    expect(canEdit(job('live'), client)).toBe(false);
    expect(canEdit(job('draft', 'U2'), client)).toBe(false);
  });

  it('lets a client admin edit drafts of colleagues but not live jobs', () => {
    const admin = rights({ kind: 'client', create: true, update: true });
    expect(canEdit(job('draft', 'U2'), admin)).toBe(true);
    expect(canEdit(job('live', 'U2'), admin)).toBe(false);
  });

  it('lets our editors enrich a live job but nobody edit a closed one', () => {
    const editor = rights({ update: true });
    expect(canEdit(job('live', 'U2'), editor)).toBe(true);
    expect(canEdit(job('filled', 'U2'), editor)).toBe(false);
  });

  it('keeps approval internal', () => {
    expect(
      mayTake(job('pending_approval'), rights({ kind: 'client', approve: true }), 'approve'),
    ).toBe(false);
    expect(mayTake(job('pending_approval'), rights({ approve: true }), 'approve')).toBe(true);
  });

  it('lets a requester withdraw before approval, not after', () => {
    const requester = rights({ kind: 'client', create: true });
    expect(mayTake(job('pending_approval'), requester, 'close')).toBe(true);
    expect(mayTake(job('live'), requester, 'close')).toBe(false);
  });

  it('lists the actions a team lead can take on a live job', () => {
    const lead = rights({ create: true, update: true, approve: true, assign: true });
    expect(permissionsFor(job('live', 'U2'), lead)).toEqual({
      edit: true,
      actions: ['pause', 'close'],
      assign: true,
      clone: true,
    });
  });
});

describe('job scope', () => {
  const job = { clientOrgId: 'C1', createdBy: 'U1', assigneeIds: ['U2'] };

  it('matches people by creator, assignment or managed client', () => {
    expect(jobInScope({ kind: 'people', userIds: ['U1'], clientIds: [] }, job)).toBe(true);
    expect(jobInScope({ kind: 'people', userIds: ['U2'], clientIds: [] }, job)).toBe(true);
    expect(jobInScope({ kind: 'people', userIds: ['U9'], clientIds: ['C1'] }, job)).toBe(true);
    expect(jobInScope({ kind: 'people', userIds: ['U9'], clientIds: ['C2'] }, job)).toBe(false);
  });

  it('keeps clients to their own jobs', () => {
    expect(jobInScope({ kind: 'client', clientOrgId: 'C1' }, job)).toBe(true);
    expect(jobInScope({ kind: 'client', clientOrgId: 'C2' }, job)).toBe(false);
    expect(jobInScope(null, job)).toBe(false);
  });
});

describe('job content', () => {
  it('keeps formatting and drops scripts, styles and event handlers', () => {
    const html = sanitizeDescription(
      '<h1>About</h1><p onclick="x()" style="color:red">Build <strong>APIs</strong></p>' +
        '<script>alert(1)</script><img src=x onerror=alert(1)><p> </p>' +
        '<a href="javascript:alert(1)">bad</a><a href="https://acme.in">site</a>',
    );
    expect(html).toBe(
      '<h2>About</h2><p>Build <strong>APIs</strong></p>' +
        '<a target="_blank" rel="noopener noreferrer nofollow">bad</a>' +
        '<a href="https://acme.in" target="_blank" rel="noopener noreferrer nofollow">site</a>',
    );
  });

  it('builds a readable, unique slug', () => {
    expect(jobSlug('Senior C++ Developer (Pune)', '01JD3V8Y7Q0000000000K2M9QX')).toBe(
      'senior-c-plus-plus-developer-pune-k2m9qx',
    );
    expect(jobSlug('!!!', '01JD3V8Y7Q0000000000K2M9QX')).toBe('job-k2m9qx');
  });
});
