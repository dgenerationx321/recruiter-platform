import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('L1 calls and QC (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let screener: CookieJar;
  let otherScreener: CookieJar;
  let appId: string;
  let sendBack: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    const screenerUser = await ctx.createUser({ roleKey: 'screener' });
    recruiter = await ctx.signIn(recruiterUser);
    screener = await ctx.signIn(screenerUser);
    otherScreener = await ctx.signIn(await ctx.createUser({ roleKey: 'screener' }));
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme' },
    });
    const jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>Build APIs.</p>',
        minExpMonths: 24,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: {
          create: [
            { userId: recruiterUser.id, role: 'recruiter' },
            { userId: screenerUser.id, role: 'screener' },
          ],
        },
      },
    });
    const candidateId = newId();
    await ctx.prisma.candidate.create({
      data: { id: candidateId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Meera Iyer' },
    });
    appId = newId();
    await ctx.prisma.application.create({
      data: {
        id: appId,
        orgId: ctx.platformOrgId,
        jobId,
        candidateId,
        clientOrgId,
        source: 'sourced',
        stage: 'shortlisted',
      },
    });
    sendBack = (
      await ctx.prisma.reasonCode.findFirstOrThrow({ where: { category: 'qc_send_back' } })
    ).id.toString();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const post = (jar: CookieJar, path: string, body: object = {}) =>
    jar.apply(ctx.http().post(`/internal/applications/${appId}${path}`)).send(body);

  it('logs calls, and completes L1 only with the facts confirmed', async () => {
    const noAnswer = await post(recruiter, '/calls', { outcome: 'no_answer' }).expect(201);
    expect(noAnswer.body).toMatchObject({
      stage: 'shortlisted',
      calls: [{ outcome: 'no_answer' }],
    });
    expect(noAnswer.body.can).toMatchObject({ logCall: true, requestQc: false, decideQc: false });

    const incomplete = await post(recruiter, '/calls', {
      outcome: 'interested',
      completeL1: true,
    }).expect(400);
    expect(
      (incomplete.body.error.details.issues as { path: string }[]).map((i) => i.path).sort(),
    ).toEqual(['communicationRating', 'currentCtcLakhs', 'expectedCtcLakhs', 'noticeDays']);

    const done = await post(recruiter, '/calls', {
      outcome: 'interested',
      currentCtcLakhs: 12.5,
      expectedCtcLakhs: 18,
      noticeDays: 30,
      communicationRating: 4,
      reasonForChange: 'Wants product work',
      completeL1: true,
    }).expect(201);
    expect(done.body).toMatchObject({ stage: 'l1_done', can: { requestQc: true } });
    expect(done.body.calls[0]).toMatchObject({
      outcome: 'interested',
      currentCtcPaise: 125_000_000,
      expectedCtcPaise: 180_000_000,
      recruiter: { fullName: 'Test recruiter' },
    });
  });

  it('sends to QC once, and the job screener sends it back with a reason', async () => {
    const sent = await post(recruiter, '/qc', { note: 'Strong on APIs' }).expect(201);
    expect(sent.body).toMatchObject({
      qc: { status: 'pending', note: 'Strong on APIs' },
      can: { requestQc: false },
    });
    expect((await post(recruiter, '/qc').expect(409)).body.error.code).toBe('QC_ALREADY_PENDING');
    // Recruiters are not screeners.
    await post(recruiter, '/qc/decision', { decision: 'pass', checklist: {} }).expect(403);

    const queue = await screener.apply(ctx.http().get('/internal/qc-queue')).expect(200);
    expect(queue.body).toEqual([
      expect.objectContaining({
        applicationId: appId,
        candidate: expect.objectContaining({ fullName: 'Meera Iyer' }),
      }),
    ]);
    expect(
      (await otherScreener.apply(ctx.http().get('/internal/qc-queue')).expect(200)).body,
    ).toEqual([]);
    await post(otherScreener, '/qc/decision', {
      decision: 'send_back',
      reasonId: sendBack,
      comment: 'Not on this job, testing',
      checklist: {},
    }).expect(404);

    await post(screener, '/qc/decision', { decision: 'send_back', checklist: {} }).expect(400);
    const back = await post(screener, '/qc/decision', {
      decision: 'send_back',
      reasonId: sendBack,
      comment: 'Confirm the notice period in writing',
      checklist: { fit: true },
    }).expect(200);
    expect(back.body).toMatchObject({
      stage: 'l1_done',
      qc: {
        status: 'sent_back',
        comment: 'Confirm the notice period in writing',
        reason: { id: sendBack },
      },
      can: { requestQc: true },
    });
    expect(back.body.history.at(-1)).toMatchObject({
      toStage: 'l1_done',
      note: expect.stringMatching(/^Sent back by QC/),
    });
  });

  it('passes only with every check ticked, moving to QC passed', async () => {
    await post(recruiter, '/qc').expect(201);
    await post(screener, '/qc/decision', { decision: 'pass', checklist: { fit: true } }).expect(
      400,
    );
    const passed = await post(screener, '/qc/decision', {
      decision: 'pass',
      checklist: { fit: true, communication: true, ctc: true, notice: true, resume: true },
    }).expect(200);
    expect(passed.body).toMatchObject({
      stage: 'qc_passed',
      qc: { status: 'passed', screener: { fullName: 'Test screener' } },
    });
    expect(
      (await post(screener, '/qc/decision', { decision: 'pass', checklist: {} }).expect(400)).body
        .error,
    ).toBeDefined();
    expect(
      await ctx.prisma.auditLog.count({
        where: { entityId: appId, action: { startsWith: 'applications.qc.' } },
      }),
    ).toBe(4);
  });
});
