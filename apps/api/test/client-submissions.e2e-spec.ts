import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Client review of submissions (e2e)', () => {
  let ctx: TestContext;
  let client: CookieJar;
  let otherClient: CookieJar;
  let jobId: string;
  let submissionId: string;
  let appId: string;
  let reject: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    const otherOrgId = newId();
    await ctx.prisma.organization.createMany({
      data: [
        { id: clientOrgId, type: 'client', name: 'Acme Bank' },
        { id: otherOrgId, type: 'client', name: 'Other Co' },
      ],
    });
    client = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: clientOrgId }),
      'client',
    );
    otherClient = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: otherOrgId }),
      'client',
    );
    const screener = await ctx.createUser({ roleKey: 'screener' });
    jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'client',
        title: 'Backend Engineer',
        description: '<p>Build APIs.</p>',
        minExpMonths: 24,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
      },
    });
    const candidateId = newId();
    await ctx.prisma.candidate.create({
      data: {
        id: candidateId,
        orgId: ctx.platformOrgId,
        source: 'manual',
        fullName: 'Kiran Rao',
        email: 'kiran.rao@example.com',
        phone: '+919812345678',
        currentTitle: 'Senior Engineer',
        experiences: {
          create: { title: 'Senior Engineer', company: 'Paytm', isCurrent: true, position: 0 },
        },
      },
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
        stage: 'submitted',
        aiScore: 81,
        aiBucket: 'strong',
        calls: {
          create: {
            id: newId(),
            orgId: ctx.platformOrgId,
            recruiterId: screener.id,
            outcome: 'interested',
            currentCtcPaise: BigInt(150_000_000),
            expectedCtcPaise: BigInt(200_000_000),
            noticeDays: 30,
          },
        },
        screening: {
          create: {
            orgId: ctx.platformOrgId,
            jobId,
            status: 'scored',
            finalScore: 81,
            summary: 'Strong payments backend experience.',
            breakdown: [{ label: 'Java', weight: 5, mustHave: true, score: 5, evidence: 'secret' }],
          },
        },
      },
    });
    const consentId = newId();
    await ctx.prisma.consent.create({
      data: {
        id: consentId,
        orgId: ctx.platformOrgId,
        candidateId,
        applicationId: appId,
        clientOrgId,
        jobId,
        status: 'accepted',
        noticeVersion: 'share-with-client@1',
        requestedBy: screener.id,
      },
    });
    submissionId = newId();
    await ctx.prisma.submission.create({
      data: {
        id: submissionId,
        orgId: ctx.platformOrgId,
        applicationId: appId,
        clientOrgId,
        jobId,
        candidateId,
        submittedBy: screener.id,
        consentId,
        summary: 'Six years of payments backend work.',
        keyPoints: ['Payments domain', 'Led a team'],
      },
    });
    reject = (
      await ctx.prisma.reasonCode.findFirstOrThrow({ where: { category: 'client_rejection' } })
    ).id.toString();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const decide = (body: object) =>
    client.apply(ctx.http().post(`/client/submissions/${submissionId}/decision`)).send(body);

  it('shows only submitted profiles, masked, with the AI fit summary but no scores', async () => {
    const list = await client
      .apply(ctx.http().get(`/client/jobs/${jobId}/submissions`))
      .expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({
        id: submissionId,
        candidate: expect.objectContaining({
          fullName: 'Kiran Rao',
          currentTitle: 'Senior Engineer',
        }),
        currentCtcPaise: 150_000_000,
        expectedCtcPaise: 200_000_000,
        noticeDays: 30,
        aiFit: { bucket: 'strong', summary: 'Strong payments backend experience.' },
        status: 'pending',
      }),
    ]);
    const json = JSON.stringify(list.body);
    expect(json).not.toMatch(/kiran\.rao@example\.com|9812345678|secret|"score"/);

    const detail = await client
      .apply(ctx.http().get(`/client/submissions/${submissionId}`))
      .expect(200);
    expect(detail.body).toMatchObject({
      contact: null,
      experiences: [{ title: 'Senior Engineer', company: 'Paytm' }],
      can: { decide: ['shortlist', 'reject', 'hold', 'request_info'] },
    });

    // Another client sees nothing of it.
    expect(
      (await otherClient.apply(ctx.http().get(`/client/jobs/${jobId}/submissions`)).expect(200))
        .body,
    ).toEqual([]);
    await otherClient.apply(ctx.http().get(`/client/submissions/${submissionId}`)).expect(404);
  });

  it('holds, shortlists (revealing contact, logged) and rejects with a reason', async () => {
    await decide({ decision: 'reject', version: 1 }).expect(400);
    const held = await decide({ decision: 'hold', version: 1 }).expect(200);
    expect(held.body).toMatchObject({
      status: 'on_hold',
      version: 2,
      can: { decide: ['shortlist', 'reject'] },
    });
    expect(
      (await decide({ decision: 'request_info', feedback: 'Notice?', version: 2 }).expect(409)).body
        .error.code,
    ).toBe('SUBMISSION_INVALID_DECISION');
    await decide({ decision: 'shortlist', version: 1 }).expect(409);

    const shortlisted = await decide({
      decision: 'shortlist',
      feedback: 'Looks good',
      version: 2,
    }).expect(200);
    expect(shortlisted.body).toMatchObject({
      status: 'shortlisted',
      contact: { email: 'kiran.rao@example.com', phone: '+919812345678' },
    });
    expect(await ctx.prisma.application.findUniqueOrThrow({ where: { id: appId } })).toMatchObject({
      stage: 'client_shortlisted',
    });
    expect(
      await ctx.prisma.auditLog.count({
        where: { action: 'candidates.contact.viewed_by_client' },
      }),
    ).toBeGreaterThanOrEqual(1);

    const rejected = await decide({
      decision: 'reject',
      reasonId: reject,
      feedback: 'Went with another',
      version: 3,
    }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'rejected', can: { decide: [] }, contact: null });
    const app = await ctx.prisma.application.findUniqueOrThrow({
      where: { id: appId },
      include: { history: { orderBy: { id: 'desc' }, take: 1 } },
    });
    expect(app).toMatchObject({ status: 'rejected', stage: 'client_shortlisted' });
    expect(app.history[0]).toMatchObject({ toStatus: 'rejected', actorType: 'client' });
  });
});
