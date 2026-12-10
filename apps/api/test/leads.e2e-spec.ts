import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('BD leads (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let bd: CookieJar;
  let otherBd: CookieJar;
  let recruiter: CookieJar;
  let bdUserId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const bdUser = await ctx.createUser({ roleKey: 'bd' });
    bdUserId = bdUser.id;
    bd = await ctx.signIn(bdUser);
    otherBd = await ctx.signIn(await ctx.createUser({ roleKey: 'bd' }));
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const form = {
    companyName: 'Nimbus Logistics',
    contactName: 'Farhan Ali',
    email: 'Farhan@Nimbus.example',
    phone: '+91 98765 43210',
    city: 'Pune',
    openings: 12,
    hiringNeeds: 'Warehouse supervisors and two finance analysts.',
  };

  it('captures the public form once per company contact, and ignores bots', async () => {
    await ctx
      .http()
      .post('/public/leads')
      .send({ ...form, email: 'x' })
      .expect(400);
    await ctx.http().post('/public/leads').send(form).expect(202);
    await ctx
      .http()
      .post('/public/leads')
      .send({ ...form, hiringNeeds: 'Also a plant head.' })
      .expect(202);
    await ctx
      .http()
      .post('/public/leads')
      .send({ ...form, email: 'bot@spam.example', website: 'http://spam' })
      .expect(202);
    const leads = await ctx.prisma.lead.findMany({ include: { notes: true } });
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({
      email: 'farhan@nimbus.example',
      phone: '+919876543210',
      source: 'website',
      stage: 'new',
    });
    expect(leads[0]?.notes[0]?.body).toContain('Also a plant head.');
  });

  it('lets BD claim, work and lose a lead; others only read', async () => {
    const board = await bd.apply(ctx.http().get('/internal/leads')).expect(200);
    expect(board.body.counts.new).toBe(1);
    const lead = board.body.items[0];
    await recruiter.apply(ctx.http().get('/internal/leads')).expect(403);

    const claimed = await bd
      .apply(ctx.http().patch(`/internal/leads/${lead.id}`))
      .send({
        version: lead.version,
        ownerId: bdUserId,
        stage: 'contacted',
        nextFollowUpOn: '2026-12-20',
      })
      .expect(200);
    expect(claimed.body).toMatchObject({
      stage: 'contacted',
      owner: { id: bdUserId },
      nextFollowUpOn: '2026-12-20',
    });

    await otherBd
      .apply(ctx.http().patch(`/internal/leads/${lead.id}`))
      .send({ version: claimed.body.version, stage: 'proposal' })
      .expect(403);
    await bd
      .apply(ctx.http().patch(`/internal/leads/${lead.id}`))
      .send({ version: claimed.body.version, stage: 'won' })
      .expect(400);
    await bd
      .apply(ctx.http().patch(`/internal/leads/${lead.id}`))
      .send({ version: claimed.body.version, stage: 'lost' })
      .expect(400);
    const noted = await bd
      .apply(ctx.http().post(`/internal/leads/${lead.id}/notes`))
      .send({ body: 'Called; they want a proposal by Friday.' })
      .expect(201);
    expect(noted.body.notes[0]).toMatchObject({ body: 'Called; they want a proposal by Friday.' });

    const lost = await bd
      .apply(ctx.http().patch(`/internal/leads/${lead.id}`))
      .send({ version: noted.body.version, stage: 'lost', lostReason: 'Went with another agency' })
      .expect(200);
    expect(lost.body).toMatchObject({ stage: 'lost', lostReason: 'Went with another agency' });
  });

  it('converts a won lead into a client organization', async () => {
    const created = await bd
      .apply(ctx.http().post('/internal/leads'))
      .send({
        companyName: 'Quarry Foods',
        contactName: 'Leena Das',
        email: 'leena@quarry.example',
        source: 'referral',
      })
      .expect(201);
    expect(created.body).toMatchObject({ source: 'referral', owner: { id: bdUserId } });
    await bd
      .apply(ctx.http().post(`/internal/leads/${created.body.id}/convert`))
      .send({ version: created.body.version, name: 'Quarry Foods' })
      .expect(403);
    const won = await admin
      .apply(ctx.http().post(`/internal/leads/${created.body.id}/convert`))
      .send({
        version: created.body.version,
        name: 'Quarry Foods',
        legalName: 'Quarry Foods Private Limited',
      })
      .expect(201);
    expect(won.body.stage).toBe('won');
    const org = await ctx.prisma.organization.findUniqueOrThrow({
      where: { id: won.body.convertedOrgId },
    });
    expect(org).toMatchObject({ type: 'client', name: 'Quarry Foods' });
    await admin
      .apply(ctx.http().post(`/internal/leads/${created.body.id}/convert`))
      .send({ version: won.body.version, name: 'Quarry Foods' })
      .expect(409);
  });
});
