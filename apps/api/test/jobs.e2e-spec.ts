import { newId } from '@recruit/contracts';
import { CookieJar } from './support/cookie-jar';
import { TestContext, type TestUser } from './support/test-context';

const JD =
  '<h1>About the role</h1><p>Build and run payment APIs in Java and Spring Boot for a fintech ' +
  'platform used across India.</p><script>alert(1)</script>';

describe('Jobs (e2e)', () => {
  let ctx: TestContext;
  let clientId: string;
  let otherClientId: string;
  let java: string;
  let spring: string;
  let pune: string;
  let bengaluru: string;
  let filledReason: string;
  let cancelledReason: string;

  let admin: CookieJar;
  let kam: CookieJar;
  let lead: CookieJar;
  let recruiterUser: TestUser;
  let recruiter: CookieJar;
  let screenerUser: TestUser;
  let screener: CookieJar;
  let outsider: CookieJar;
  let hiringManagerUser: TestUser;
  let hiringManager: CookieJar;
  let clientAdmin: CookieJar;
  let otherClient: CookieJar;

  async function createClient(name: string, accountManagerId: string | null) {
    const id = newId();
    await ctx.prisma.organization.create({
      data: { id, type: 'client', name, accountManagerId },
    });
    return id;
  }

  async function clientUser(orgId: string, roleKey: string) {
    const user = await ctx.createUser({ roleKey, userType: 'client', orgId });
    return { user, jar: await ctx.signIn(user, 'client') };
  }

  beforeAll(async () => {
    ctx = await TestContext.create();
    const master = async (model: 'skill' | 'location', slug: string) =>
      (
        await (ctx.prisma[model] as typeof ctx.prisma.skill).findFirstOrThrow({ where: { slug } })
      ).id.toString();
    java = await master('skill', 'java');
    spring = await master('skill', 'spring-boot');
    pune = await master('location', 'pune-maharashtra');
    bengaluru = await master('location', 'bengaluru-karnataka');
    const reason = async (slug: string) =>
      (
        await ctx.prisma.reasonCode.findFirstOrThrow({ where: { category: 'job_closure', slug } })
      ).id.toString();
    filledReason = await reason('filled-by-us');
    cancelledReason = await reason('position-cancelled');

    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const kamUser = await ctx.createUser({ roleKey: 'account_manager' });
    kam = await ctx.signIn(kamUser);
    const leadUser = await ctx.createUser({ roleKey: 'team_lead' });
    lead = await ctx.signIn(leadUser);
    recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    screenerUser = await ctx.createUser({ roleKey: 'screener' });
    screener = await ctx.signIn(screenerUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    await ctx.prisma.team.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        name: 'Fintech pod',
        leadUserId: leadUser.id,
        members: { create: [{ userId: recruiterUser.id }, { userId: screenerUser.id }] },
      },
    });

    clientId = await createClient('Acme Payments', kamUser.id);
    otherClientId = await createClient('Globex', null);
    ({ user: hiringManagerUser, jar: hiringManager } = await clientUser(
      clientId,
      'hiring_manager',
    ));
    ({ jar: clientAdmin } = await clientUser(clientId, 'client_admin'));
    ({ jar: otherClient } = await clientUser(otherClientId, 'client_admin'));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const requisition = (overrides: Record<string, unknown> = {}) => ({
    title: 'Senior Java Developer',
    description: JD,
    minExpMonths: 48,
    maxExpMonths: 96,
    minCtcPaise: 18_00_000_00,
    maxCtcPaise: 28_00_000_00,
    openings: 2,
    workMode: 'hybrid',
    skills: [
      { skillId: java, isMustHave: true, weight: 5 },
      { skillId: spring, weight: 3 },
    ],
    locationIds: [pune, bengaluru],
    questions: [
      {
        prompt: 'Can you join within 30 days?',
        type: 'yes_no',
        isKnockout: true,
        expectedAnswer: 'yes',
      },
      {
        prompt: 'Preferred office?',
        type: 'choice',
        options: ['Pune', 'Bengaluru'],
        isKnockout: true,
        expectedAnswer: ['Pune', 'Bengaluru'],
      },
    ],
    ...overrides,
  });

  const post = (jar: CookieJar, path: string, body: Record<string, unknown> = {}) =>
    jar.apply(ctx.http().post(path)).send(body);
  const get = (jar: CookieJar, path: string, query: Record<string, string> = {}) =>
    jar.apply(ctx.http().get(path)).query(query);

  async function clientDraft(overrides: Record<string, unknown> = {}) {
    const res = await post(hiringManager, '/client/jobs', requisition(overrides)).expect(201);
    return res.body as { id: string; version: number };
  }

  async function pendingJob() {
    const job = await clientDraft();
    const res = await post(hiringManager, `/client/jobs/${job.id}/submit`, {
      version: job.version,
    }).expect(200);
    return res.body as { id: string; version: number };
  }

  async function liveJob() {
    const job = await pendingJob();
    const res = await post(kam, `/internal/jobs/${job.id}/approve`, {
      version: job.version,
    }).expect(200);
    return res.body as { id: string; version: number };
  }

  const events = (jobId: string) =>
    ctx.prisma.outboxEvent
      .findMany({ where: { aggregateId: jobId }, orderBy: { id: 'asc' } })
      .then((rows) => rows.map((row) => row.eventType));

  describe('client requisitions (FR-CLI-03)', () => {
    it('creates a draft with cleaned description, skills, locations and questions', async () => {
      const res = await post(hiringManager, '/client/jobs', requisition()).expect(201);
      expect(res.body).toMatchObject({
        status: 'draft',
        source: 'client',
        client: { id: clientId, name: 'Acme Payments' },
        visibility: 'public',
        openings: 2,
        minCtcPaise: 18_00_000_00,
        skills: [
          { id: java, name: 'Java', isMustHave: true, weight: 5 },
          { id: spring, name: 'Spring Boot', isMustHave: false, weight: 3 },
        ],
        locations: [
          { id: pune, name: 'Pune', hint: 'Maharashtra' },
          { id: bengaluru, name: 'Bengaluru', hint: 'Karnataka' },
        ],
        can: { edit: true, actions: ['submit', 'close'], assign: false, clone: true },
        history: [{ action: 'create', toStatus: 'draft', actorType: 'client' }],
      });
      expect(res.body.slug).toMatch(/^senior-java-developer-[0-9a-z]{6}$/);
      expect(res.body.description).toBe(
        '<h2>About the role</h2><p>Build and run payment APIs in Java and Spring Boot for a ' +
          'fintech platform used across India.</p>',
      );
      expect(res.body.questions[1]).toMatchObject({
        type: 'choice',
        options: ['Pune', 'Bengaluru'],
        expectedAnswer: ['Pune', 'Bengaluru'],
      });
      // Internal-only fields never reach the client.
      expect(res.body).not.toHaveProperty('priority');
      expect(res.body).not.toHaveProperty('assignees');
      expect(await events(res.body.id)).toEqual(['job.updated']);
      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'jobs.job.created', entityId: res.body.id },
      });
      expect(audit?.orgId).toBe(clientId);
    });

    it('explains invalid requests field by field', async () => {
      const unknownSkill = await post(
        hiringManager,
        '/client/jobs',
        requisition({ skills: [{ skillId: '999999' }] }),
      ).expect(422);
      expect(unknownSkill.body.error).toMatchObject({
        code: 'JOB_INVALID_FIELD',
        details: { field: 'skills' },
      });

      const past = await post(
        hiringManager,
        '/client/jobs',
        requisition({ closesAt: '2020-01-01T00:00:00.000Z' }),
      ).expect(422);
      expect(past.body.error.details.field).toBe('closesAt');

      const hidden = await post(
        hiringManager,
        '/client/jobs',
        requisition({ visibility: 'internal' }),
      ).expect(400);
      expect(hidden.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('lets the requester edit a draft, then locks it once submitted', async () => {
      const job = await clientDraft();
      const edited = await hiringManager
        .apply(ctx.http().patch(`/client/jobs/${job.id}`))
        .send({ version: job.version, title: 'Lead Java Developer', locationIds: [pune] })
        .expect(200);
      expect(edited.body).toMatchObject({ title: 'Lead Java Developer', version: 2 });
      expect(edited.body.slug).toMatch(/^lead-java-developer-/);
      expect(edited.body.locations).toEqual([{ id: pune, name: 'Pune', hint: 'Maharashtra' }]);

      const submitted = await post(hiringManager, `/client/jobs/${job.id}/submit`, {
        version: 2,
      }).expect(200);
      expect(submitted.body).toMatchObject({ status: 'pending_approval', can: { edit: false } });
      expect(await events(job.id)).toEqual([
        'job.updated',
        'job.updated',
        'job.status_changed',
        'job.submitted_for_approval',
      ]);

      const locked = await hiringManager
        .apply(ctx.http().patch(`/client/jobs/${job.id}`))
        .send({ version: 3, title: 'Too late' })
        .expect(409);
      expect(locked.body.error.code).toBe('JOB_NOT_EDITABLE');
    });

    it('rejects a stale version', async () => {
      const job = await clientDraft();
      await hiringManager
        .apply(ctx.http().patch(`/client/jobs/${job.id}`))
        .send({ version: job.version, openings: 3 })
        .expect(200);
      const stale = await hiringManager
        .apply(ctx.http().patch(`/client/jobs/${job.id}`))
        .send({ version: job.version, openings: 4 })
        .expect(409);
      expect(stale.body.error.code).toBe('CONFLICT');
    });

    it('keeps each client to its own jobs', async () => {
      const job = await clientDraft();
      await get(otherClient, `/client/jobs/${job.id}`).expect(404);
      const list = await get(otherClient, '/client/jobs').expect(200);
      expect(list.body.items).toEqual([]);
      const own = await get(clientAdmin, '/client/jobs').expect(200);
      expect(own.body.items.map((item: { id: string }) => item.id)).toContain(job.id);
    });

    it('keeps internal users out of the client routes and vice versa', async () => {
      await get(kam, '/client/jobs').expect(403);
      await get(clientAdmin, '/internal/jobs').expect(403);
    });
  });

  describe('approval queue (FR-REC-03)', () => {
    it("shows a client's pending job to its account manager, not to unrelated recruiters", async () => {
      const job = await pendingJob();
      const queue = await get(kam, '/internal/jobs', { status: 'pending_approval' }).expect(200);
      expect(queue.body.items.map((item: { id: string }) => item.id)).toContain(job.id);
      const item = queue.body.items.find((i: { id: string }) => i.id === job.id);
      expect(item).toMatchObject({ priority: 'normal', assignees: [] });

      await get(outsider, `/internal/jobs/${job.id}`).expect(404);
      const theirs = await get(outsider, '/internal/jobs').expect(200);
      expect(theirs.body.items.map((i: { id: string }) => i.id)).not.toContain(job.id);
    });

    it('approves and publishes, recording who approved', async () => {
      const job = await pendingJob();
      await post(recruiter, `/internal/jobs/${job.id}/approve`, { version: job.version }).expect(
        403,
      );
      const res = await post(kam, `/internal/jobs/${job.id}/approve`, {
        version: job.version,
      }).expect(200);
      expect(res.body).toMatchObject({
        status: 'live',
        approvedBy: { fullName: 'Test account_manager' },
      });
      expect(res.body.publishedAt).not.toBeNull();
      expect((await events(job.id)).slice(-2)).toEqual(['job.status_changed', 'job.published']);

      const clientView = await get(hiringManager, `/client/jobs/${job.id}`).expect(200);
      expect(clientView.body.status).toBe('live');
    });

    it('sends a job back with a note, and the client resubmits it', async () => {
      const job = await pendingJob();
      await post(kam, `/internal/jobs/${job.id}/request-changes`, { version: job.version }).expect(
        400,
      );
      const sentBack = await post(kam, `/internal/jobs/${job.id}/request-changes`, {
        version: job.version,
        note: 'Please add the CTC range for the senior band.',
      }).expect(200);
      expect(sentBack.body.status).toBe('changes_requested');

      const seen = await get(hiringManager, `/client/jobs/${job.id}`).expect(200);
      expect(seen.body).toMatchObject({
        status: 'changes_requested',
        can: { edit: true, actions: ['submit', 'close'] },
      });
      expect(seen.body.history.at(-1)).toMatchObject({
        action: 'request_changes',
        note: 'Please add the CTC range for the senior band.',
        actorType: 'internal',
      });

      const fixed = await hiringManager
        .apply(ctx.http().patch(`/client/jobs/${job.id}`))
        .send({ version: seen.body.version, maxCtcPaise: 32_00_000_00 })
        .expect(200);
      const resubmitted = await post(hiringManager, `/client/jobs/${job.id}/submit`, {
        version: fixed.body.version,
      }).expect(200);
      expect(resubmitted.body.status).toBe('pending_approval');
    });

    it('lets a team lead publish their own internal job in one step', async () => {
      const created = await post(
        lead,
        '/internal/jobs',
        requisition({
          clientOrgId: otherClientId,
          priority: 'urgent',
          slaHours: 48,
          visibility: 'confidential',
        }),
      ).expect(201);
      expect(created.body).toMatchObject({
        source: 'internal',
        priority: 'urgent',
        slaHours: 48,
        can: { actions: ['submit', 'close'] },
      });

      const published = await post(lead, `/internal/jobs/${created.body.id}/publish`, {
        version: created.body.version,
      }).expect(200);
      expect(published.body.status).toBe('live');
      expect(published.body.history.map((h: { action: string }) => h.action)).toEqual([
        'create',
        'submit',
        'approve',
      ]);
    });

    it('lets recruiters pick any open client for a new job', async () => {
      await ctx.prisma.organization.create({
        data: { id: newId(), type: 'client', name: 'Acme Archived', status: 'archived' },
      });
      const res = await get(recruiter, '/internal/jobs/clients', { q: 'Acme' }).expect(200);
      expect(res.body).toEqual([{ id: clientId, name: 'Acme Payments' }]);
      await get(screener, '/internal/jobs/clients').expect(403);
    });

    it('refuses to skip approval', async () => {
      const job = await clientDraft();
      const res = await post(kam, `/internal/jobs/${job.id}/approve`, {
        version: job.version,
      }).expect(409);
      expect(res.body.error.code).toBe('JOB_INVALID_TRANSITION');
    });
  });

  describe('assignments and workload (FR-REC-04)', () => {
    it('assigns a recruiter and a screener, who then see the job', async () => {
      const job = await liveJob();
      const wrongRole = await kam
        .apply(ctx.http().put(`/internal/jobs/${job.id}/assignments`))
        .send({
          version: job.version,
          assignments: [{ userId: screenerUser.id, role: 'recruiter' }],
        })
        .expect(422);
      expect(wrongRole.body.error.code).toBe('JOB_INVALID_FIELD');

      const res = await kam
        .apply(ctx.http().put(`/internal/jobs/${job.id}/assignments`))
        .send({
          version: job.version,
          assignments: [
            { userId: recruiterUser.id, role: 'recruiter' },
            { userId: screenerUser.id, role: 'screener' },
          ],
        })
        .expect(200);
      expect(res.body.assignees.map((a: { role: string }) => a.role)).toEqual([
        'recruiter',
        'screener',
      ]);

      const mine = await get(recruiter, '/internal/jobs', { assigned: 'me' }).expect(200);
      expect(mine.body.items.map((i: { id: string }) => i.id)).toEqual([job.id]);
      const detail = await get(recruiter, `/internal/jobs/${job.id}`).expect(200);
      // Recruiters work the job but cannot change it.
      expect(detail.body.can).toEqual({ edit: false, actions: [], assign: false, clone: true });
      await recruiter
        .apply(ctx.http().put(`/internal/jobs/${job.id}/assignments`))
        .send({ version: res.body.version, assignments: [] })
        .expect(403);
    });

    it("shows a team lead the team's workload and jobs", async () => {
      const workload = await get(lead, '/internal/jobs/workload').expect(200);
      const row = workload.body.find(
        (w: { user: { id: string } }) => w.user.id === recruiterUser.id,
      );
      expect(row).toMatchObject({ recruiter: 1, live: 1, onHold: 0, openings: 2 });
      expect(
        workload.body.find((w: { user: { id: string } }) => w.user.id === screenerUser.id),
      ).toMatchObject({ screener: 1 });

      const jobs = await get(lead, '/internal/jobs', { assigned: 'me' }).expect(200);
      expect(jobs.body.items).toEqual([]);
      const team = await get(lead, '/internal/jobs', { status: 'live' }).expect(200);
      expect(team.body.items.length).toBeGreaterThanOrEqual(2);
    });
    it('offers people who can take each role, limited to the team for leads', async () => {
      const ids = (body: { user: { id: string } }[]) => body.map((option) => option.user.id);
      const recruiters = await get(kam, '/internal/jobs/assignees', { role: 'recruiter' }).expect(
        200,
      );
      expect(ids(recruiters.body)).toEqual(expect.arrayContaining([recruiterUser.id]));
      expect(ids(recruiters.body)).not.toContain(screenerUser.id);

      const teamScreeners = await get(lead, '/internal/jobs/assignees', {
        role: 'screener',
      }).expect(200);
      expect(ids(teamScreeners.body)).toContain(screenerUser.id);
      const teamRecruiters = await get(lead, '/internal/jobs/assignees', {
        role: 'recruiter',
        q: 'recruiter',
      }).expect(200);
      // The outsider recruiter is not in the lead's team.
      expect(ids(teamRecruiters.body)).toEqual([recruiterUser.id]);

      await get(recruiter, '/internal/jobs/assignees', { role: 'recruiter' }).expect(403);
    });
  });

  describe('hold, close and clone (FR-CLI-05)', () => {
    it('lets a client admin pause, resume and close a live job as filled', async () => {
      const job = await liveJob();
      await post(hiringManager, `/client/jobs/${job.id}/pause`, { version: job.version }).expect(
        403,
      );
      const paused = await post(clientAdmin, `/client/jobs/${job.id}/pause`, {
        version: job.version,
        note: 'Hiring freeze until April',
      }).expect(200);
      expect(paused.body.status).toBe('on_hold');
      const resumed = await post(clientAdmin, `/client/jobs/${job.id}/resume`, {
        version: paused.body.version,
      }).expect(200);

      await post(clientAdmin, `/client/jobs/${job.id}/close`, {
        version: resumed.body.version,
        outcome: 'filled',
        reasonCodeId: '1',
      }).expect(422);
      const closed = await post(clientAdmin, `/client/jobs/${job.id}/close`, {
        version: resumed.body.version,
        outcome: 'filled',
        reasonCodeId: filledReason,
      }).expect(200);
      expect(closed.body).toMatchObject({
        status: 'closed',
        closeReason: { id: filledReason, name: 'Filled by us' },
        can: { edit: false, actions: [] },
      });
      const internal = await get(admin, `/internal/jobs/${job.id}`).expect(200);
      expect(internal.body.status).toBe('filled');

      const reopen = await post(clientAdmin, `/client/jobs/${job.id}/resume`, {
        version: closed.body.version,
      }).expect(409);
      expect(reopen.body.error.code).toBe('JOB_INVALID_TRANSITION');

      const filter = await get(clientAdmin, '/client/jobs', { status: 'closed' }).expect(200);
      expect(filter.body.items.map((i: { id: string }) => i.id)).toContain(job.id);
    });

    it('lets the requester withdraw before approval but not mark it filled', async () => {
      const job = await pendingJob();
      const filled = await post(hiringManager, `/client/jobs/${job.id}/close`, {
        version: job.version,
        outcome: 'filled',
        reasonCodeId: filledReason,
      }).expect(409);
      expect(filled.body.error.code).toBe('JOB_INVALID_TRANSITION');
      const withdrawn = await post(hiringManager, `/client/jobs/${job.id}/close`, {
        version: job.version,
        outcome: 'cancelled',
        reasonCodeId: cancelledReason,
      }).expect(200);
      expect(withdrawn.body.status).toBe('closed');
    });

    it('clones a closed job into a new draft', async () => {
      const job = await pendingJob();
      await post(hiringManager, `/client/jobs/${job.id}/close`, {
        version: job.version,
        outcome: 'cancelled',
        reasonCodeId: cancelledReason,
      }).expect(200);
      const clone = await post(hiringManager, `/client/jobs/${job.id}/clone`).expect(201);
      expect(clone.body).toMatchObject({
        status: 'draft',
        clonedFromId: job.id,
        createdBy: { id: hiringManagerUser.id },
        title: 'Senior Java Developer',
      });
      expect(clone.body.id).not.toBe(job.id);
      expect(clone.body.skills).toHaveLength(2);
      expect(clone.body.questions).toHaveLength(2);
    });
  });
});
