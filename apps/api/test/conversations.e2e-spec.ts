import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

describe('Conversations (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let candidate: CookieJar;
  let other: CookieJar;
  let appId: string;
  let closedAppId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    await ctx.prisma.user.update({
      where: { id: recruiterUser.id },
      data: { fullName: 'Rohan Iyer' },
    });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));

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
        visibility: 'public',
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
      },
    });
    candidate = (await ctx.signInCandidate(`tara.${jobId.slice(-6).toLowerCase()}@example.com`))
      .jar;
    const candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200))
      .body.id as string;
    other = (await ctx.signInCandidate(`omar.${jobId.slice(-6).toLowerCase()}@example.com`)).jar;
    await other.apply(ctx.http().get('/candidate/profile')).expect(200);

    const application = async (status: string) => {
      const id = newId();
      await ctx.prisma.application.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId,
          clientOrgId,
          source: 'applied',
          status,
          ownerRecruiterId: recruiterUser.id,
        },
      });
      return id;
    };
    appId = await application('active');
    // A second job for the closed application (one application per job and candidate).
    const closedJobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: closedJobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Data Engineer',
        description: '<p>Pipelines.</p>',
        minExpMonths: 24,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `data-${closedJobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
      },
    });
    closedAppId = newId();
    await ctx.prisma.application.create({
      data: {
        id: closedAppId,
        orgId: ctx.platformOrgId,
        jobId: closedJobId,
        candidateId,
        clientOrgId,
        source: 'applied',
        status: 'withdrawn',
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));
  const post = (jar: CookieJar, url: string, body: object) =>
    jar.apply(ctx.http().post(url)).send(body);

  it('lets the candidate write to our team about an application', async () => {
    await post(candidate, `/candidate/applications/${appId}/conversation`, { body: '  ' }).expect(
      400,
    );
    const sent = await post(candidate, `/candidate/applications/${appId}/conversation`, {
      body: 'Is the role open to people in Pune?',
    }).expect(201);
    expect(sent.body).toMatchObject({
      applicationId: appId,
      job: { title: 'Backend Engineer', company: 'Acme Bank' },
      canPost: true,
      messages: [{ from: 'candidate', body: 'Is the role open to people in Pune?', read: false }],
    });
    // Nobody else reads it.
    await get(other, `/candidate/applications/${appId}/conversation`).expect(404);
    await get(outsider, `/internal/applications/${appId}/conversation`).expect(404);
  });

  it('lets the recruiter read (marking it read) and reply with a document', async () => {
    const thread = await get(recruiter, `/internal/applications/${appId}/conversation`).expect(200);
    expect(thread.body.messages).toEqual([
      expect.objectContaining({ from: 'candidate', author: null, read: true }),
    ]);
    expect(
      (await get(candidate, `/candidate/applications/${appId}/conversation`).expect(200)).body
        .messages[0].read,
    ).toBe(true);

    const reply = await recruiter
      .apply(ctx.http().post(`/internal/applications/${appId}/conversation`))
      .field('body', 'Yes, hybrid from Pune works. The JD is attached.')
      .attach('file', PDF, { filename: 'jd.pdf', contentType: 'application/pdf' })
      .expect(201);
    const last = reply.body.messages.at(-1);
    expect(last).toMatchObject({
      from: 'team',
      author: 'Rohan Iyer',
      attachment: { name: 'jd.pdf', scanStatus: 'pending' },
      read: false,
    });
    // Not downloadable until the virus scan has passed.
    await get(recruiter, `/internal/conversation-files/${last.id as string}`).expect(409);
    await get(other, `/candidate/conversation-files/${last.id as string}`).expect(404);
  });

  it('counts unread replies for the candidate until they open the thread', async () => {
    const list = await get(candidate, '/candidate/conversations').expect(200);
    expect(list.body[0]).toMatchObject({
      applicationId: appId,
      unread: 1,
      lastMessage: { from: 'team', body: 'Yes, hybrid from Pune works. The JD is attached.' },
    });
    await get(candidate, `/candidate/applications/${appId}/conversation`).expect(200);
    const after = await get(candidate, '/candidate/conversations').expect(200);
    expect(
      after.body.find((c: { applicationId: string }) => c.applicationId === appId).unread,
    ).toBe(0);
  });

  it('keeps closed applications read-only and notifies through the outbox', async () => {
    const res = await post(candidate, `/candidate/applications/${closedAppId}/conversation`, {
      body: 'Hello?',
    }).expect(409);
    expect(res.body.error.code).toBe('CONVERSATION_CLOSED');
    expect(
      (await get(candidate, `/candidate/applications/${closedAppId}/conversation`).expect(200)).body
        .canPost,
    ).toBe(false);
    expect(
      await ctx.prisma.outboxEvent.count({ where: { eventType: 'conversation.posted' } }),
    ).toBe(2);
  });
});
