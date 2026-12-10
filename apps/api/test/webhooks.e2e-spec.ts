import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Webhooks (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let recruiter: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const body = {
    name: 'Enterbase CRM',
    url: 'https://crm.example.com/hooks/recruit',
    events: ['lead.created', 'lead.updated', 'lead.converted'],
  };

  it('lets super admins add an endpoint and shows its secret only once', async () => {
    await recruiter.apply(ctx.http().get('/admin/webhooks')).expect(403);
    await recruiter.apply(ctx.http().post('/admin/webhooks').send(body)).expect(403);
    await admin
      .apply(
        ctx
          .http()
          .post('/admin/webhooks')
          .send({ ...body, events: ['nope'] }),
      )
      .expect(400);

    const created = await admin.apply(ctx.http().post('/admin/webhooks').send(body)).expect(201);
    expect(created.body.secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(created.body.endpoint).toMatchObject({
      name: 'Enterbase CRM',
      active: true,
      secretHint: created.body.secret.slice(-4),
      events: body.events,
    });
    const row = await ctx.prisma.webhookEndpoint.findUniqueOrThrow({
      where: { id: created.body.endpoint.id },
    });
    expect(row.secretEnc).not.toContain(created.body.secret.slice(6));

    const list = await admin.apply(ctx.http().get('/admin/webhooks')).expect(200);
    expect(list.body).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(created.body.secret);

    // Rotating gives a new secret and invalidates the old one.
    const rotated = await admin
      .apply(ctx.http().post(`/admin/webhooks/${created.body.endpoint.id}/rotate-secret`))
      .expect(201);
    expect(rotated.body.secret).not.toBe(created.body.secret);

    // Edits need the current version.
    const id = created.body.endpoint.id as string;
    await admin
      .apply(
        ctx
          .http()
          .put(`/admin/webhooks/${id}`)
          .send({ ...body, active: false, version: 1 }),
      )
      .expect(409);
    const updated = await admin
      .apply(
        ctx
          .http()
          .put(`/admin/webhooks/${id}`)
          .send({ ...body, events: ['lead.created'], version: rotated.body.endpoint.version }),
      )
      .expect(200);
    expect(updated.body.events).toEqual(['lead.created']);
    expect(
      await ctx.prisma.auditLog.count({
        where: { entityId: id, action: { startsWith: 'integrations.webhook.' } },
      }),
    ).toBe(3);
  });

  it('queues a test ping and lists deliveries; only failed ones can be retried', async () => {
    const [endpoint] = await ctx.prisma.webhookEndpoint.findMany();
    await admin.apply(ctx.http().post(`/admin/webhooks/${endpoint!.id}/test`)).expect(202);
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'webhook.test_requested', aggregateId: endpoint!.id },
      }),
    ).toBe(1);

    const delivered = await ctx.prisma.webhookDelivery.create({
      data: {
        id: newId(),
        endpointId: endpoint!.id,
        eventType: 'lead.created',
        sourceEventId: '1',
        body: { type: 'lead.created' },
        status: 'succeeded',
        attempts: 1,
      },
    });
    const failed = await ctx.prisma.webhookDelivery.create({
      data: {
        id: newId(),
        endpointId: endpoint!.id,
        eventType: 'lead.created',
        sourceEventId: '2',
        body: { type: 'lead.created' },
        status: 'failed',
        attempts: 6,
        error: 'The receiver answered 500',
      },
    });
    const log = await admin
      .apply(ctx.http().get(`/admin/webhooks/${endpoint!.id}/deliveries`))
      .expect(200);
    expect(log.body.map((d: { id: string }) => d.id).sort()).toEqual(
      [delivered.id, failed.id].sort(),
    );
    await admin
      .apply(ctx.http().post(`/admin/webhook-deliveries/${delivered.id}/retry`))
      .expect(409);
    const retried = await admin
      .apply(ctx.http().post(`/admin/webhook-deliveries/${failed.id}/retry`))
      .expect(201);
    expect(retried.body).toMatchObject({ status: 'pending', attempts: 0, error: null });
  });

  it('raises lead events for the CRM when a lead comes in', async () => {
    await ctx
      .http()
      .post('/public/leads')
      .send({
        companyName: 'Orbit Labs',
        contactName: 'Ritu Sharma',
        email: 'ritu@orbit.example.com',
        hiringNeeds: 'Ten sales managers.',
      })
      .expect(202);
    const lead = await ctx.prisma.lead.findFirstOrThrow({ where: { companyName: 'Orbit Labs' } });
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'lead.created', aggregateId: lead.id },
      }),
    ).toBe(1);
  });

  it('deletes an endpoint softly', async () => {
    const [endpoint] = await ctx.prisma.webhookEndpoint.findMany();
    await admin.apply(ctx.http().delete(`/admin/webhooks/${endpoint!.id}`)).expect(204);
    const list = await admin.apply(ctx.http().get('/admin/webhooks')).expect(200);
    expect(list.body).toEqual([]);
    expect(
      await ctx.prisma.webhookEndpoint.findUniqueOrThrow({ where: { id: endpoint!.id } }),
    ).toMatchObject({ active: false, deletedAt: expect.any(Date) });
  });
});
