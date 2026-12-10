import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('DPDP data rights (e2e)', () => {
  let ctx: TestContext;
  let candidate: CookieJar;
  let userId: string;
  let candidateId: string;
  let appId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const signed = await ctx.signInCandidate(`erin.${newId().slice(-6).toLowerCase()}@example.com`);
    candidate = signed.jar;
    userId = signed.userId;
    candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200)).body
      .id as string;
    await ctx.prisma.candidate.update({
      where: { id: candidateId },
      data: { fullName: 'Erin Dsouza', phone: '+919800000009', summary: 'Data engineer.' },
    });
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
        title: 'Data Engineer',
        description: '<p>Pipelines.</p>',
        minExpMonths: 12,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'public',
        slug: `data-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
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
        source: 'applied',
      },
    });
    await ctx.prisma.conversationMessage.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        applicationId: appId,
        candidateId,
        authorId: userId,
        authorType: 'candidate',
        body: 'My new number is 98000 00009.',
      },
    });
    await ctx.prisma.jobAlert.create({
      data: { id: newId(), userId, criteria: { q: 'Data' }, frequency: 'weekly' },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('exports everything we hold about the candidate', async () => {
    const res = await candidate.apply(ctx.http().get('/candidate/my-data')).expect(200);
    expect(res.body).toMatchObject({
      profile: expect.objectContaining({ fullName: 'Erin Dsouza', phone: '+919800000009' }),
      applications: [expect.objectContaining({ job: 'Data Engineer', company: 'Acme' })],
      messages: [{ from: 'you', body: 'My new number is 98000 00009.', at: expect.any(String) }],
      jobAlerts: [{ criteria: { q: 'Data' }, frequency: 'weekly' }],
    });
  });

  it('erases the account on confirmation and ends the session', async () => {
    await candidate
      .apply(ctx.http().post('/candidate/erase'))
      .send({ confirm: 'delete' })
      .expect(400);
    await candidate
      .apply(ctx.http().post('/candidate/erase'))
      .send({ confirm: 'DELETE' })
      .expect(204);
    await candidate.apply(ctx.http().get('/candidate/profile')).expect(401);

    const row = await ctx.prisma.candidate.findUniqueOrThrow({ where: { id: candidateId } });
    expect(row).toMatchObject({
      fullName: null,
      email: null,
      phone: null,
      summary: null,
      userId: null,
      visibility: 'hidden',
    });
    expect(row.deletedAt).not.toBeNull();
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ status: 'disabled', fullName: null, phone: null });
    expect(user.email).toMatch(/^erased-.+@invalid\.local$/);
    expect(await ctx.prisma.jobAlert.count({ where: { userId } })).toBe(0);
    const [message] = await ctx.prisma.conversationMessage.findMany({ where: { candidateId } });
    expect(message?.body).toBe('[removed at the candidate’s request]');
    // The application stays (as an anonymised record) for the worker to close.
    expect(await ctx.prisma.application.count({ where: { id: appId } })).toBe(1);
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'candidate.erased', aggregateId: candidateId },
      }),
    ).toBe(1);
  });
});
