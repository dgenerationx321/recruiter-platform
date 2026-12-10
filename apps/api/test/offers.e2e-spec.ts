import { addDays, istToday, newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Offers and joining (e2e)', () => {
  let ctx: TestContext;
  let client: CookieJar;
  let panelist: CookieJar;
  let recruiter: CookieJar;
  let candidate: CookieJar;
  let appId: string;
  let secondAppId: string;
  let submissionId: string;
  let secondSubmissionId: string;
  let pendingSubmissionId: string;
  let reasons: { drop: string; reject: string };
  const today = istToday();

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
    const clientUser = (roleKey: string) =>
      ctx.createUser({ roleKey, userType: 'client', orgId: clientOrgId });
    client = await ctx.signIn(await clientUser('client_admin'), 'client');
    panelist = await ctx.signIn(await clientUser('interviewer'), 'client');
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);

    const job = async (title: string) => {
      const id = newId();
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          clientOrgId,
          source: 'internal',
          title,
          description: '<p>Build APIs.</p>',
          minExpMonths: 24,
          maxExpMonths: 60,
          workMode: 'remote',
          employmentType: 'full_time',
          status: 'live',
          slug: `${title.toLowerCase().replace(/\W+/g, '-')}-${id.slice(-8).toLowerCase()}`,
          publishedAt: new Date(),
          assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
        },
      });
      return id;
    };

    candidate = (
      await ctx.signInCandidate(`farah.${clientOrgId.slice(-6).toLowerCase()}@example.com`)
    ).jar;
    const candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200))
      .body.id as string;
    const otherCandidateId = newId();
    await ctx.prisma.candidate.create({
      data: { id: otherCandidateId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Ravi' },
    });

    const submitted = async (jobId: string, cid: string, stage: string, clientStatus: string) => {
      const aid = newId();
      await ctx.prisma.application.create({
        data: {
          id: aid,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId: cid,
          clientOrgId,
          source: 'sourced',
          stage,
          ownerRecruiterId: recruiterUser.id,
        },
      });
      const consentId = newId();
      await ctx.prisma.consent.create({
        data: {
          id: consentId,
          orgId: ctx.platformOrgId,
          candidateId: cid,
          applicationId: aid,
          clientOrgId,
          jobId,
          status: 'accepted',
          noticeVersion: 'share-with-client@1',
          requestedBy: recruiterUser.id,
        },
      });
      const sid = newId();
      await ctx.prisma.submission.create({
        data: {
          id: sid,
          orgId: ctx.platformOrgId,
          applicationId: aid,
          clientOrgId,
          jobId,
          candidateId: cid,
          submittedBy: recruiterUser.id,
          consentId,
          summary: 'Strong backend engineer with payments experience.',
          keyPoints: ['Payments'],
          clientStatus,
        },
      });
      return { aid, sid };
    };
    const jobId = await job('Backend Engineer');
    const secondJobId = await job('Platform Engineer');
    ({ aid: appId, sid: submissionId } = await submitted(
      jobId,
      candidateId,
      'interview',
      'shortlisted',
    ));
    ({ aid: secondAppId, sid: secondSubmissionId } = await submitted(
      secondJobId,
      candidateId,
      'client_shortlisted',
      'shortlisted',
    ));
    ({ sid: pendingSubmissionId } = await submitted(
      jobId,
      otherCandidateId,
      'submitted',
      'pending',
    ));
    const reason = async (category: string) =>
      (await ctx.prisma.reasonCode.findFirstOrThrow({ where: { category } })).id.toString();
    reasons = { drop: await reason('candidate_drop'), reject: await reason('client_rejection') };
  });

  afterAll(async () => {
    await ctx.close();
  });

  const post = (jar: CookieJar, url: string, body: object) =>
    jar.apply(ctx.http().post(url)).send(body);
  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));
  const mine = async (id: string) =>
    (
      (await get(candidate, '/candidate/applications').expect(200)).body as Record<
        string,
        unknown
      >[]
    ).find((a) => a.id === id) as Record<string, unknown>;

  const offer = {
    offeredCtcLakhs: 24.5,
    offerDate: addDays(today, -10),
    expectedJoiningDate: addDays(today, 30),
  };

  it('lets the client record an offer for a shortlisted profile, once', async () => {
    await post(panelist, `/client/submissions/${submissionId}/offer`, offer).expect(403);
    expect(
      (await post(client, `/client/submissions/${pendingSubmissionId}/offer`, offer).expect(409))
        .body.error.code,
    ).toBe('OFFER_INVALID_CHANGE');
    await post(client, `/client/submissions/${submissionId}/offer`, {
      ...offer,
      expectedJoiningDate: addDays(today, -13),
    }).expect(400);

    const res = await post(client, `/client/submissions/${submissionId}/offer`, offer).expect(201);
    expect(res.body.offer).toMatchObject({
      status: 'made',
      offeredCtcPaise: 245_000_000,
      expectedJoiningDate: addDays(today, 30),
      can: { actions: ['accept', 'decline', 'revoke', 'update'], recordJoining: false },
    });
    expect(res.body.can.makeOffer).toBe(false);
    await post(client, `/client/submissions/${submissionId}/offer`, offer).expect(409);
    expect((await ctx.prisma.application.findUniqueOrThrow({ where: { id: appId } })).stage).toBe(
      'offered',
    );

    const view = await mine(appId);
    expect(view.label).toBe('Offer received');
    expect(view.offer).toMatchObject({
      status: 'made',
      offeredCtcPaise: 245_000_000,
      expectedJoiningDate: addDays(today, 30),
      joinedOn: null,
    });
  });

  it('records acceptance, then joining, which starts the guarantee and the check-ins', async () => {
    let detail = (await get(recruiter, `/internal/applications/${appId}`).expect(200)).body;
    const offerId = detail.offer.id as string;
    // Joining needs an accepted offer.
    await post(recruiter, `/internal/applications/${appId}/joining`, {
      outcome: 'joined',
      joinedOn: today,
    }).expect(409);
    detail = (
      await post(recruiter, `/internal/offers/${offerId}`, {
        action: 'update',
        offeredCtcLakhs: 26,
        version: detail.offer.version,
      }).expect(200)
    ).body;
    expect(detail.offer.offeredCtcPaise).toBe(260_000_000);
    await post(recruiter, `/internal/offers/${offerId}`, { action: 'accept', version: 1 }).expect(
      409,
    );
    detail = (
      await post(recruiter, `/internal/offers/${offerId}`, {
        action: 'accept',
        version: detail.offer.version,
      }).expect(200)
    ).body;
    expect(detail.offer).toMatchObject({
      status: 'accepted',
      can: { actions: ['revoke', 'update'], recordJoining: true },
    });

    const joinedOn = addDays(today, -2);
    detail = (
      await post(recruiter, `/internal/applications/${appId}/joining`, {
        outcome: 'joined',
        joinedOn,
      }).expect(201)
    ).body;
    expect(detail).toMatchObject({ stage: 'joined', status: 'hired' });
    expect(detail.offer.can).toEqual({ actions: [], recordJoining: false });
    expect(detail.joining).toMatchObject({
      status: 'joined',
      joinedOn,
      replacementDays: 90,
      guaranteeEndsOn: addDays(joinedOn, 90),
      can: { exit: true },
    });
    expect(
      detail.joining.followUps.map((f: { day: number; dueOn: string; overdue: boolean }) => [
        f.day,
        f.dueOn,
        f.overdue,
      ]),
    ).toEqual([
      [1, addDays(joinedOn, 1), true],
      [30, addDays(joinedOn, 30), false],
      [60, addDays(joinedOn, 60), false],
      [90, addDays(joinedOn, 90), false],
    ]);
    const view = await mine(appId);
    expect(view.label).toBe('Joined');
    expect((view.offer as Record<string, unknown>).joinedOn).toBe(joinedOn);
  });

  it('lists due check-ins and records each once', async () => {
    const overdue = (await get(recruiter, '/internal/follow-ups?due=overdue').expect(200)).body;
    expect(overdue).toEqual([
      expect.objectContaining({
        day: 1,
        overdue: true,
        applicationId: appId,
        job: expect.objectContaining({ title: 'Backend Engineer', clientName: 'Acme Bank' }),
      }),
    ]);
    const detail = (await get(recruiter, `/internal/applications/${appId}`).expect(200)).body;
    const [day1, day30, , day90] = detail.joining.followUps as { id: string }[];
    const done = await post(recruiter, `/internal/follow-ups/${day1?.id}`, {
      outcome: 'settled',
      note: 'Happy with the team.',
    }).expect(200);
    expect(done.body.joining.followUps[0]).toMatchObject({
      outcome: 'settled',
      note: 'Happy with the team.',
      overdue: false,
      can: { record: false },
    });
    await post(recruiter, `/internal/follow-ups/${day1?.id}`, { outcome: 'settled' }).expect(409);
    await post(recruiter, `/internal/follow-ups/${day90?.id}`, { outcome: 'settled' }).expect(409);
    expect(day30).toBeDefined();
    expect((await get(recruiter, '/internal/follow-ups?due=overdue').expect(200)).body).toEqual([]);
  });

  it('records a leaver inside the guarantee as owing a replacement', async () => {
    const detail = (await get(recruiter, `/internal/applications/${appId}`).expect(200)).body;
    const joiningId = detail.joining.id as string;
    await post(recruiter, `/internal/joinings/${joiningId}/exit`, {
      exitDate: addDays(today, -10),
      reason: 'Moved city',
      version: detail.joining.version,
    }).expect(400);
    const left = await post(recruiter, `/internal/joinings/${joiningId}/exit`, {
      exitDate: today,
      reason: 'Moved city',
      version: detail.joining.version,
    }).expect(200);
    expect(left.body.joining).toMatchObject({
      status: 'exited',
      exitDate: today,
      replacementDue: true,
      can: { exit: false },
    });
    expect(
      left.body.joining.followUps.every((f: { can: { record: boolean } }) => !f.can.record),
    ).toBe(true);
  });

  it('closes the application when the client revokes, and hides it from the candidate', async () => {
    const res = await post(recruiter, `/internal/applications/${secondAppId}/offer`, offer).expect(
      201,
    );
    const offerId = res.body.offer.id as string;
    await post(client, `/client/offers/${offerId}`, { action: 'revoke', version: 1 }).expect(400);
    const revoked = await post(client, `/client/offers/${offerId}`, {
      action: 'revoke',
      reasonId: reasons.drop,
      version: 1,
    }).expect(400);
    expect(revoked.body.error.code).toBe('VALIDATION_FAILED');
    const done = await post(client, `/client/offers/${offerId}`, {
      action: 'revoke',
      reasonId: reasons.reject,
      note: 'Role put on hold',
      version: 1,
    }).expect(200);
    expect(done.body.offer).toMatchObject({
      status: 'revoked',
      reason: expect.objectContaining({ id: reasons.reject }),
      can: { actions: [] },
    });
    expect(
      await ctx.prisma.application.findUniqueOrThrow({ where: { id: secondAppId } }),
    ).toMatchObject({ status: 'rejected', stage: 'offered' });
    const view = await mine(secondAppId);
    // Inside the notice delay the candidate sees no rejection and no withdrawn offer.
    expect(view.offer).toBeNull();
    expect(view.label).toBe('Under review');
    expect(
      (await get(client, `/client/submissions/${secondSubmissionId}`).expect(200)).body.can
        .makeOffer,
    ).toBe(false);

    const events = await ctx.prisma.outboxEvent.groupBy({
      by: ['eventType'],
      where: { aggregateType: { in: ['offer', 'joining'] } },
      _count: { _all: true },
    });
    expect(Object.fromEntries(events.map((e) => [e.eventType, e._count._all]))).toEqual({
      'offer.made': 2,
      'offer.updated': 3,
      'joining.recorded': 1,
      'joining.exited': 1,
    });
  });
});
