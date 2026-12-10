import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('JD drafts (e2e)', () => {
  let ctx: TestContext;
  let client: CookieJar;
  let colleague: CookieJar;
  let recruiter: CookieJar;
  let interviewer: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme' },
    });
    const clientUser = (roleKey: string) =>
      ctx.createUser({ roleKey, userType: 'client', orgId: clientOrgId });
    client = await ctx.signIn(await clientUser('client_admin'), 'client');
    colleague = await ctx.signIn(await clientUser('hiring_manager'), 'client');
    interviewer = await ctx.signIn(await clientUser('interviewer'), 'client');
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('queues a draft for the worker and lets only its requester read it', async () => {
    const body = {
      title: 'Backend Engineer',
      seniority: 'senior',
      minExpYears: 5,
      maxExpYears: 8,
      skills: ['Java', 'Kafka'],
      workMode: 'hybrid',
    };
    await client
      .apply(ctx.http().post('/client/jd-drafts'))
      .send({ ...body, maxExpYears: 2 })
      .expect(400);
    await interviewer.apply(ctx.http().post('/client/jd-drafts')).send(body).expect(403);
    const res = await client.apply(ctx.http().post('/client/jd-drafts')).send(body).expect(201);
    expect(res.body).toMatchObject({
      status: 'pending',
      mode: null,
      output: null,
      input: { title: 'Backend Engineer', skills: ['Java', 'Kafka'], location: null },
    });
    const id = res.body.id as string;
    await client.apply(ctx.http().get(`/client/jd-drafts/${id}`)).expect(200);
    await colleague.apply(ctx.http().get(`/client/jd-drafts/${id}`)).expect(404);
    expect(
      await ctx.prisma.outboxEvent.count({ where: { eventType: 'jd.requested', aggregateId: id } }),
    ).toBe(1);

    // Our team can draft too; the worker's result comes back rendered.
    const ours = await recruiter
      .apply(ctx.http().post('/internal/jd-drafts'))
      .send({ title: 'Data Analyst' })
      .expect(201);
    await ctx.prisma.jdDraft.update({
      where: { id: ours.body.id as string },
      data: {
        status: 'ready',
        mode: 'rules',
        output: {
          summary: 'Turn data into decisions for the sales team, with clear dashboards.',
          responsibilities: ['Build dashboards', 'Clean data', 'Present findings'],
          mustHave: ['SQL', 'Excel'],
          niceToHave: [],
          skills: [{ name: 'SQL', mustHave: true }],
        },
      },
    });
    const ready = await recruiter
      .apply(ctx.http().get(`/internal/jd-drafts/${ours.body.id as string}`))
      .expect(200);
    expect(ready.body).toMatchObject({ status: 'ready', mode: 'rules' });
    expect(ready.body.output.html).toContain('<h3>What you bring</h3><ul><li>SQL</li>');
  });
});
