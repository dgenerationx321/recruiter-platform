import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const DAY = 86_400_000;

describe('Reports and dashboards (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let manager: CookieJar;
  let recruiter: CookieJar;
  let client: CookieJar;
  let recruiterId: string;
  let quietJobId: string;
  let busyJobId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const managerUser = await ctx.createUser({ roleKey: 'account_manager' });
    manager = await ctx.signIn(managerUser);
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiterId = recruiterUser.id;
    recruiter = await ctx.signIn(recruiterUser);

    const quietClient = newId();
    const busyClient = newId();
    await ctx.prisma.organization.createMany({
      data: [
        { id: quietClient, type: 'client', name: 'Quiet Co', accountManagerId: managerUser.id },
        { id: busyClient, type: 'client', name: 'Busy Bank' },
      ],
    });
    client = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: busyClient }),
      'client',
    );

    const job = async (title: string, clientOrgId: string, daysLive: number) => {
      const id = newId();
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          clientOrgId,
          source: 'internal',
          title,
          description: '<p>Work.</p>',
          minExpMonths: 12,
          maxExpMonths: 60,
          workMode: 'remote',
          employmentType: 'full_time',
          status: 'live',
          slug: `${title.toLowerCase().replace(/\W+/g, '-')}-${id.slice(-8).toLowerCase()}`,
          publishedAt: new Date(Date.now() - daysLive * DAY),
          assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
        },
      });
      return id;
    };
    quietJobId = await job('Quiet Role', quietClient, 3);
    busyJobId = await job('Busy Role', busyClient, 20);

    const app = async (stage: string, status = 'active') => {
      const candidateId = newId();
      await ctx.prisma.candidate.create({
        data: {
          id: candidateId,
          orgId: ctx.platformOrgId,
          source: 'manual',
          fullName: `C ${stage}`,
        },
      });
      const id = newId();
      await ctx.prisma.application.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          jobId: busyJobId,
          candidateId,
          clientOrgId: busyClient,
          source: 'sourced',
          stage,
          status,
          ownerRecruiterId: recruiterUser.id,
          createdBy: recruiterUser.id,
        },
      });
      return { id, candidateId };
    };
    await app('new');
    await app('new');
    const submitted = await app('submitted');
    const interviewing = await app('interview');
    const hired = await app('joined', 'hired');
    const declined = await app('offered', 'withdrawn');

    await ctx.prisma.screeningCall.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        applicationId: submitted.id,
        recruiterId: recruiterUser.id,
        outcome: 'interested',
      },
    });
    const consent = async (a: { id: string; candidateId: string }) => {
      const id = newId();
      await ctx.prisma.consent.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          candidateId: a.candidateId,
          applicationId: a.id,
          clientOrgId: busyClient,
          jobId: busyJobId,
          status: 'accepted',
          noticeVersion: 'share-with-client@1',
          requestedBy: recruiterUser.id,
        },
      });
      return id;
    };
    for (const [a, status, daysAgo] of [
      [submitted, 'pending', 3],
      [interviewing, 'shortlisted', 10],
      [hired, 'shortlisted', 15],
    ] as const) {
      await ctx.prisma.submission.create({
        data: {
          id: newId(),
          orgId: ctx.platformOrgId,
          applicationId: a.id,
          clientOrgId: busyClient,
          jobId: busyJobId,
          candidateId: a.candidateId,
          submittedBy: recruiterUser.id,
          consentId: await consent(a),
          summary: 'Fits well.',
          keyPoints: ['Fit'],
          clientStatus: status,
          createdAt: new Date(Date.now() - daysAgo * DAY),
        },
      });
    }
    await ctx.prisma.interview.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        applicationId: interviewing.id,
        jobId: busyJobId,
        candidateId: interviewing.candidateId,
        clientOrgId: busyClient,
        roundNo: 1,
        title: 'Technical',
        mode: 'video',
        status: 'scheduled',
        scheduledStart: new Date(Date.now() + 2 * DAY),
        scheduledEnd: new Date(Date.now() + 2 * DAY + 3_600_000),
        createdBy: recruiterUser.id,
        createdByType: 'internal',
      },
    });
    const dropReason = await ctx.prisma.reasonCode.findFirstOrThrow({
      where: { category: 'candidate_drop', name: 'Accepted another offer' },
    });
    const offer = async (a: { id: string; candidateId: string }, status: string) => {
      const id = newId();
      await ctx.prisma.offer.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          applicationId: a.id,
          jobId: busyJobId,
          candidateId: a.candidateId,
          clientOrgId: busyClient,
          offeredCtcPaise: BigInt(200_000_000),
          offerDate: new Date(Date.now() - 5 * DAY),
          status,
          ...(status === 'declined' ? { reasonCodeId: dropReason.id } : {}),
          createdBy: recruiterUser.id,
          createdByType: 'internal',
        },
      });
      return id;
    };
    const hiredOffer = await offer(hired, 'accepted');
    await offer(declined, 'declined');
    await ctx.prisma.joining.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        applicationId: hired.id,
        offerId: hiredOffer,
        jobId: busyJobId,
        candidateId: hired.candidateId,
        clientOrgId: busyClient,
        status: 'joined',
        joinedOn: new Date(Date.now() - 2 * DAY),
        replacementDays: 90,
        createdBy: recruiterUser.id,
      },
    });
    await ctx.prisma.task.createMany({
      data: [
        {
          id: newId(),
          orgId: ctx.platformOrgId,
          title: 'Overdue call',
          dueAt: new Date(Date.now() - 3_600_000),
          assigneeId: recruiterUser.id,
        },
      ],
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));

  it('keeps reports to people who may read them', async () => {
    await get(recruiter, '/internal/reports/funnel').expect(403);
  });

  it('builds the funnel from the furthest stage each application reached', async () => {
    const res = await get(admin, '/internal/reports/funnel').expect(200);
    const count = (stage: string) =>
      res.body.steps.find((s: { stage: string }) => s.stage === stage).count as number;
    expect(res.body.total).toBe(6);
    expect(count('submitted')).toBe(4);
    expect(count('interview')).toBe(3);
    expect(count('offered')).toBe(2);
    expect(count('joined')).toBe(1);
    expect(res.body.steps.find((s: { stage: string }) => s.stage === 'joined').dropOffPct).toBe(50);
    // One job only.
    expect(
      (await get(admin, `/internal/reports/funnel?jobId=${quietJobId}`).expect(200)).body.total,
    ).toBe(0);
  });

  it('counts what each recruiter did', async () => {
    const res = await get(admin, '/internal/reports/productivity').expect(200);
    expect(res.body.rows).toEqual([
      expect.objectContaining({
        recruiter: expect.objectContaining({ id: recruiterId }),
        calls: 1,
        added: 6,
        submitted: 3,
        interviews: 1,
        offers: 2,
        hires: 1,
      }),
    ]);
  });

  it('lists SLA breaches, scoped to the account manager’s clients', async () => {
    const all = await get(admin, '/internal/reports/sla').expect(200);
    expect(all.body.noFirstSubmission).toEqual([
      expect.objectContaining({ jobId: quietJobId, clientName: 'Quiet Co', hoursOver: 24 }),
    ]);
    expect(all.body.clientDecisionsPending).toEqual([
      expect.objectContaining({ jobId: busyJobId, clientName: 'Busy Bank', hoursWaiting: 72 }),
    ]);
    const mine = await get(manager, '/internal/reports/sla').expect(200);
    expect(mine.body.noFirstSubmission).toHaveLength(1);
    expect(mine.body.clientDecisionsPending).toEqual([]);
    await get(manager, `/internal/reports/funnel?jobId=${busyJobId}`).expect(404);
  });

  it('reports offers, joinings and why candidates dropped', async () => {
    const res = await get(admin, '/internal/reports/offers').expect(200);
    expect(res.body).toMatchObject({
      made: 2,
      accepted: 1,
      declined: 1,
      joined: 1,
      noShows: 0,
      acceptancePct: 50,
      joiningPct: 100,
      dropReasons: [{ reason: 'Accepted another offer', count: 1 }],
    });
  });

  it('ages open jobs and counts those without submissions', async () => {
    const res = await get(admin, '/internal/reports/job-ageing').expect(200);
    expect(res.body).toMatchObject({ open: 2, withoutSubmissions: 1 });
    expect(res.body.buckets.map((b: { count: number }) => b.count)).toEqual([1, 0, 1, 0, 0]);
  });

  it('gives the recruiter their home and the client theirs', async () => {
    const home = await get(recruiter, '/internal/dashboard').expect(200);
    expect(home.body).toMatchObject({
      tasks: { overdue: 1 },
      interviewsThisWeek: 1,
      qcWaiting: null,
    });
    expect(home.body.myJobs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: quietJobId, slaBreached: true, submitted: 0 }),
        expect.objectContaining({ id: busyJobId, slaBreached: false, submitted: 3, active: 4 }),
      ]),
    );
    const theirs = await get(client, '/client/dashboard').expect(200);
    expect(theirs.body).toMatchObject({
      openJobs: 1,
      awaitingReview: 1,
      interviewsThisWeek: 1,
      hires: 1,
      funnel: [
        { label: 'Submitted', count: 3 },
        { label: 'Shortlisted', count: 2 },
        { label: 'Interviewed', count: 0 },
        { label: 'Offered', count: 2 },
        { label: 'Joined', count: 1 },
      ],
    });
  });
});
