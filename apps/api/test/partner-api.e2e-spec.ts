import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Partner API (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let leadsKey: string;
  let jobsKey: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });

  it('lets super admins issue keys shown once, and nobody else', async () => {
    const recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    await recruiter
      .apply(
        ctx
          .http()
          .post('/admin/api-keys')
          .send({ name: 'CRM', scopes: ['leads:read'] }),
      )
      .expect(403);
    const created = await admin
      .apply(
        ctx
          .http()
          .post('/admin/api-keys')
          .send({ name: 'Enterbase', scopes: ['leads:read', 'leads:write'] }),
      )
      .expect(201);
    leadsKey = created.body.secret as string;
    expect(leadsKey).toMatch(/^rk_[A-Za-z0-9]{10}_[A-Za-z0-9_-]{43}$/);
    expect(leadsKey.startsWith(`rk_${created.body.key.prefix}_`)).toBe(true);
    expect(created.body.key.expiresAt).not.toBeNull();
    const row = await ctx.prisma.apiKey.findUniqueOrThrow({ where: { id: created.body.key.id } });
    expect(row.secretHash).not.toContain(leadsKey.slice(14));
    const list = await admin.apply(ctx.http().get('/admin/api-keys')).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(leadsKey);

    jobsKey = (
      await admin
        .apply(
          ctx
            .http()
            .post('/admin/api-keys')
            .send({ name: 'Job board', scopes: ['jobs:read'], expiresInDays: null }),
        )
        .expect(201)
    ).body.secret as string;
  });

  it('refuses calls without a valid key or the right scope', async () => {
    await ctx.http().get('/partner/v1/leads').expect(401);
    await ctx
      .http()
      .get('/partner/v1/leads')
      .set(bearer(`rk_AAAAAAAAAA_${'x'.repeat(43)}`))
      .expect(401);
    await ctx
      .http()
      .get('/partner/v1/leads')
      .set(bearer(`${leadsKey.slice(0, -1)}${leadsKey.endsWith('a') ? 'b' : 'a'}`))
      .expect(401);
    const res = await ctx.http().get('/partner/v1/jobs').set(bearer(leadsKey)).expect(403);
    expect(res.body.error.details).toEqual({ scope: 'jobs:read' });
  });

  it('takes leads from a CRM once per email and lists changes for syncing', async () => {
    const lead = {
      companyName: 'Orbit Labs',
      contactName: 'Ritu Sharma',
      email: 'Ritu@Orbit.example.com',
      hiringNeeds: 'Ten sales managers.',
    };
    const first = await ctx
      .http()
      .post('/partner/v1/leads')
      .set(bearer(leadsKey))
      .send(lead)
      .expect(200);
    expect(first.body).toMatchObject({
      created: true,
      lead: { email: 'ritu@orbit.example.com', source: 'partner', stage: 'new' },
    });
    const again = await ctx
      .http()
      .post('/partner/v1/leads')
      .set(bearer(leadsKey))
      .send({ ...lead, hiringNeeds: 'Also two HR partners.' })
      .expect(200);
    expect(again.body).toMatchObject({ created: false, lead: { id: first.body.lead.id } });
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'lead.created', aggregateId: first.body.lead.id },
      }),
    ).toBe(1);
    expect(
      (await ctx.prisma.leadNote.findFirstOrThrow({ where: { leadId: first.body.lead.id } })).body,
    ).toContain('Sent again by Enterbase (API).');

    await ctx
      .http()
      .post('/partner/v1/leads')
      .set(bearer(leadsKey))
      .send({ ...lead, email: 'hr@nimbus.example.com', companyName: 'Nimbus' })
      .expect(200);

    const page1 = await ctx
      .http()
      .get('/partner/v1/leads?limit=1&updatedSince=2020-01-01T00:00:00Z')
      .set(bearer(leadsKey))
      .expect(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.nextCursor).toEqual(expect.any(String));
    const page2 = await ctx
      .http()
      .get(`/partner/v1/leads?limit=1&cursor=${page1.body.nextCursor as string}`)
      .set(bearer(leadsKey))
      .expect(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].id).not.toBe(page1.body.items[0].id);
    await ctx
      .http()
      .get('/partner/v1/leads?cursor=bm9wZXxub3Blbm9wZQ')
      .set(bearer(leadsKey))
      .expect(400);
    const key = await ctx.prisma.apiKey.findFirstOrThrow({ where: { name: 'Enterbase' } });
    expect(key.lastUsedAt).not.toBeNull();
  });

  it('lists published jobs, hiding the client of confidential ones', async () => {
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Lumen Health' },
    });
    const job = async (visibility: string) => {
      const id = newId();
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          clientOrgId,
          source: 'internal',
          title: `Staff Nurse ${visibility}`,
          description: '<p>Care.</p>',
          minExpMonths: 12,
          maxExpMonths: 60,
          workMode: 'onsite',
          employmentType: 'full_time',
          status: 'live',
          visibility,
          publishedAt: new Date(),
          slug: `nurse-${id.slice(-8).toLowerCase()}`,
        },
      });
      return id;
    };
    const open = await job('public');
    const hidden = await job('confidential');
    await job('internal');
    const res = await ctx.http().get('/partner/v1/jobs').set(bearer(jobsKey)).expect(200);
    const byId = new Map(
      (res.body.items as { id: string; company: string | null; slug: string | null }[]).map((j) => [
        j.id,
        j,
      ]),
    );
    expect(byId.size).toBe(2);
    expect(byId.get(open)).toMatchObject({ company: 'Lumen Health', status: 'live' });
    expect(byId.get(open)?.slug).toMatch(/^nurse-/);
    expect(byId.get(hidden)).toMatchObject({ company: null });
  });

  it('stops a revoked key at once', async () => {
    const key = await ctx.prisma.apiKey.findFirstOrThrow({ where: { name: 'Job board' } });
    await admin.apply(ctx.http().post(`/admin/api-keys/${key.id}/revoke`)).expect(201);
    await ctx.http().get('/partner/v1/jobs').set(bearer(jobsKey)).expect(401);
    expect(
      await ctx.prisma.auditLog.count({
        where: { entityId: key.id, action: 'integrations.api_key.revoked' },
      }),
    ).toBe(1);
  });
});
