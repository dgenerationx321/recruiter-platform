import { type MyApplication, newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Consent and submission (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let screener: CookieJar;
  let candidate: CookieJar;
  let recruiterId: string;
  let clientOrgId: string;
  let candidateId: string;
  let appId: string;
  let secondAppId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    const screenerUser = await ctx.createUser({ roleKey: 'screener' });
    recruiterId = recruiterUser.id;
    recruiter = await ctx.signIn(recruiterUser);
    screener = await ctx.signIn(screenerUser);
    clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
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
          visibility: 'confidential',
          slug: `${title.toLowerCase().replace(/\W+/g, '-')}-${id.slice(-8).toLowerCase()}`,
          publishedAt: new Date(),
          assignments: {
            create: [
              { userId: recruiterUser.id, role: 'recruiter' },
              { userId: screenerUser.id, role: 'screener' },
            ],
          },
        },
      });
      return id;
    };
    const jobId = await job('Backend Engineer');
    const secondJobId = await job('Platform Engineer');

    candidate = (await ctx.signInCandidate('kiran.submit@example.com')).jar;
    candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200)).body
      .id as string;
    appId = newId();
    secondAppId = newId();
    for (const [id, jid] of [
      [appId, jobId],
      [secondAppId, secondJobId],
    ] as const) {
      await ctx.prisma.application.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          jobId: jid,
          candidateId,
          clientOrgId,
          source: 'sourced',
          stage: 'qc_passed',
          ownerRecruiterId: recruiterUser.id,
        },
      });
    }
  });

  afterAll(async () => {
    await ctx.close();
  });

  const detail = (jar: CookieJar, id = appId) =>
    jar.apply(ctx.http().get(`/internal/applications/${id}`)).expect(200);
  const submit = (jar: CookieJar, id = appId) =>
    jar.apply(ctx.http().post(`/internal/applications/${id}/submit`)).send({
      summary: 'Six years of Java payments work, led a team of four, strong on APIs.',
      keyPoints: ['Payments domain', 'Led a team of four'],
    });

  it('asks the candidate first, naming the real client', async () => {
    expect((await detail(recruiter)).body).toMatchObject({
      submit: null,
      can: { submit: false, requestConsent: true },
    });
    expect((await detail(screener)).body.submit).toEqual({
      ready: false,
      blockers: ['Ask the candidate to approve sharing first'],
    });

    const asked = await recruiter
      .apply(ctx.http().post(`/internal/applications/${appId}/consent`))
      .expect(201);
    // Asked after QC: the stage stays.
    expect(asked.body).toMatchObject({
      stage: 'qc_passed',
      consent: { status: 'pending', company: 'Acme Bank' },
    });
    await recruiter.apply(ctx.http().post(`/internal/applications/${appId}/consent`)).expect(409);

    const mine = await candidate.apply(ctx.http().get('/candidate/applications')).expect(200);
    const app = (mine.body as MyApplication[]).find((a) => a.id === appId);
    if (!app?.consent) throw new Error('consent missing');
    expect(app).toMatchObject({ label: 'Action needed: approve sharing', state: 'action_needed' });
    // The job is confidential on the board, but consent must say who will see the profile.
    expect(app.job.company).toBeNull();
    expect(app.consent.notice).toContain('Acme Bank');

    const accepted = await candidate
      .apply(ctx.http().post(`/candidate/consents/${app.consent.id}`))
      .send({ decision: 'accept' })
      .expect(200);
    expect(accepted.body).toMatchObject({ consent: { status: 'accepted' }, state: 'active' });
    await candidate
      .apply(ctx.http().post(`/candidate/consents/${app.consent.id}`))
      .send({ decision: 'decline' })
      .expect(409);
  });

  it('submits only past the ownership check, and makes the owner', async () => {
    const otherOwner = await ctx.createUser({ roleKey: 'recruiter' });
    const owned = await ctx.prisma.candidateOwnership.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        candidateId,
        clientOrgId,
        recruiterId: otherOwner.id,
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    expect((await detail(screener)).body.submit.blockers).toEqual([
      'Another recruiter owns this candidate for this client',
    ]);
    expect((await submit(screener).expect(409)).body.error.code).toBe('SUBMISSION_NOT_READY');
    await ctx.prisma.candidateOwnership.delete({ where: { id: owned.id } });

    await submit(recruiter).expect(403);
    const sent = await submit(screener).expect(201);
    expect(sent.body).toMatchObject({
      stage: 'submitted',
      submission: { clientStatus: 'pending', keyPoints: ['Payments domain', 'Led a team of four'] },
    });
    expect(
      await ctx.prisma.candidateOwnership.findFirstOrThrow({ where: { candidateId, clientOrgId } }),
    ).toMatchObject({ recruiterId });

    // The same person to the same client again, on another job, inside the window: blocked.
    await recruiter
      .apply(ctx.http().post(`/internal/applications/${secondAppId}/consent`))
      .expect(201);
    const consent = await ctx.prisma.consent.findFirstOrThrow({
      where: { applicationId: secondAppId },
    });
    await candidate
      .apply(ctx.http().post(`/candidate/consents/${consent.id}`))
      .send({ decision: 'accept' })
      .expect(200);
    expect((await detail(screener, secondAppId)).body.submit.blockers).toEqual([
      'This candidate was already sent to this client recently',
    ]);
  });
});
