import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Communications (e2e)', () => {
  let ctx: TestContext;
  let lead: CookieJar;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let candidate: CookieJar;
  let jobId: string;
  const apps: Record<'reachable' | 'noEmail' | 'optedOut' | 'closed', string> = {
    reachable: '',
    noEmail: '',
    optedOut: '',
    closed: '',
  };

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
    lead = await ctx.signIn(await ctx.createUser({ roleKey: 'team_lead' }));
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    await ctx.prisma.user.update({
      where: { id: recruiterUser.id },
      data: { fullName: 'Rohan Iyer' },
    });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));

    jobId = newId();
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
        visibility: 'confidential',
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
      },
    });

    // A candidate with a login who turns email off.
    candidate = (await ctx.signInCandidate(`nina.${jobId.slice(-6).toLowerCase()}@example.com`))
      .jar;
    const optedOutId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200))
      .body.id as string;
    const person = async (data: { fullName: string; email?: string; phone?: string }) => {
      const id = newId();
      await ctx.prisma.candidate.create({
        data: { id, orgId: ctx.platformOrgId, source: 'manual', ...data },
      });
      return id;
    };
    const reachableId = await person({
      fullName: 'Asha Rao',
      email: `asha.${jobId.slice(-6).toLowerCase()}@example.com`,
    });
    const noEmailId = await person({ fullName: 'Ravi Kumar', phone: '+919800000002' });
    const closedId = await person({ fullName: 'Sam Das', email: 'sam.das@example.com' });
    const application = async (candidateId: string, status = 'active') => {
      const id = newId();
      await ctx.prisma.application.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId,
          clientOrgId,
          source: 'sourced',
          status,
        },
      });
      return id;
    };
    apps.reachable = await application(reachableId);
    apps.noEmail = await application(noEmailId);
    apps.optedOut = await application(optedOutId);
    apps.closed = await application(closedId, 'rejected');
  });

  afterAll(async () => {
    await ctx.close();
  });

  const post = (jar: CookieJar, url: string, body: object) =>
    jar.apply(ctx.http().post(url)).send(body);
  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));

  let templateId: string;

  it('lets a team lead keep templates; placeholders are checked', async () => {
    const template = {
      name: 'Interest check',
      channel: 'email',
      subject: '{{job_title}} role at {{company}}',
      body: 'Hi {{first_name}},\n\nAre you open to the {{job_title}} role?\n\n{{recruiter_name}}',
    };
    await post(recruiter, '/internal/message-templates', template).expect(403);
    const bad = await post(lead, '/internal/message-templates', {
      ...template,
      body: 'Hi {{nickname}}',
    }).expect(400);
    expect(JSON.stringify(bad.body)).toContain('{{nickname}}');
    await post(lead, '/internal/message-templates', { ...template, subject: '' }).expect(400);

    const created = await post(lead, '/internal/message-templates', template).expect(201);
    templateId = created.body.id as string;
    expect(created.body).toMatchObject({ channel: 'email', isActive: true });

    const sms = await post(lead, '/internal/message-templates', {
      name: 'Call me back',
      channel: 'sms',
      body: 'Hi {{first_name}}, please call {{recruiter_name}} back.',
    }).expect(201);
    await lead
      .apply(ctx.http().put(`/internal/message-templates/${sms.body.id as string}`))
      .send({ name: 'Call me back', channel: 'email', subject: 'x', body: 'y' })
      .expect(400);
    await post(lead, `/internal/message-templates/${sms.body.id as string}/archive`, {}).expect(
      200,
    );

    const listed = await get(recruiter, '/internal/message-templates').expect(200);
    expect(listed.body.map((t: { name: string }) => t.name)).toEqual(['Interest check']);
    expect(
      (await get(lead, '/internal/message-templates?includeArchived=true').expect(200)).body,
    ).toHaveLength(2);
  });

  it('lets the candidate choose their channels', async () => {
    expect((await get(candidate, '/me/notification-preferences').expect(200)).body).toEqual({
      email: true,
      whatsapp: true,
      sms: false,
    });
    await candidate
      .apply(ctx.http().put('/me/notification-preferences'))
      .send({ email: false, whatsapp: true, sms: false })
      .expect(200);
    expect((await get(candidate, '/me/notification-preferences').expect(200)).body.email).toBe(
      false,
    );
  });

  it('sends one template to many candidates, filled in, skipping those it cannot reach', async () => {
    const body = { templateId, applicationIds: Object.values(apps) };
    await post(outsider, `/internal/jobs/${jobId}/messages`, body).expect(404);
    const res = await post(recruiter, `/internal/jobs/${jobId}/messages`, body).expect(200);
    expect(res.body).toEqual({
      queued: [apps.reachable],
      skipped: [
        { applicationId: apps.noEmail, reason: 'no_address' },
        { applicationId: apps.optedOut, reason: 'opted_out' },
        { applicationId: apps.closed, reason: 'closed' },
      ],
    });

    const log = await get(recruiter, `/internal/applications/${apps.reachable}/messages`).expect(
      200,
    );
    expect(log.body).toEqual([
      expect.objectContaining({
        channel: 'email',
        templateName: 'Interest check',
        // A confidential job does not name the client.
        subject: 'Backend Engineer role at our client',
        body: 'Hi Asha,\n\nAre you open to the Backend Engineer role?\n\nRohan Iyer',
        to: expect.stringMatching(/^a\*\*\*\*@example\.com$/),
        status: 'queued',
        sentBy: expect.objectContaining({ fullName: 'Rohan Iyer' }),
      }),
    ]);
    expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'message.requested' } })).toBe(
      1,
    );
  });
});
