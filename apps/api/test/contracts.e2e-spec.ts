import { addDays, istToday, newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Client contracts (e2e)', () => {
  let ctx: TestContext;
  let finance: CookieJar;
  let recruiter: CookieJar;
  let client: CookieJar;
  let clientOrgId: string;
  let appId: string;
  const today = istToday();

  beforeAll(async () => {
    ctx = await TestContext.create();
    finance = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme' },
    });
    client = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: clientOrgId }),
      'client',
    );
    const jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Analyst',
        description: '<p>Numbers.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `analyst-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
      },
    });
    const candidateId = newId();
    await ctx.prisma.candidate.create({
      data: { id: candidateId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Asha' },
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
        stage: 'offered',
      },
    });
    await ctx.prisma.offer.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        applicationId: appId,
        jobId,
        candidateId,
        clientOrgId,
        offeredCtcPaise: BigInt(1_20_00_000_00),
        offerDate: new Date(`${addDays(today, -20)}T00:00:00.000Z`),
        status: 'accepted',
        createdBy: recruiterUser.id,
        createdByType: 'internal',
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const terms = {
    feeType: 'percent',
    feePercent: 8.33,
    replacementDays: 60,
    paymentTermsDays: 45,
    validFrom: addDays(today, -30),
  };

  it('keeps one contract per day and reads it back in paise and basis points', async () => {
    await recruiter
      .apply(ctx.http().post(`/admin/orgs/${clientOrgId}/contracts`))
      .send(terms)
      .expect(403);
    await finance
      .apply(ctx.http().post(`/admin/orgs/${clientOrgId}/contracts`))
      .send({ ...terms, feePercent: null })
      .expect(400);
    const created = await finance
      .apply(ctx.http().post(`/admin/orgs/${clientOrgId}/contracts`))
      .send(terms)
      .expect(201);
    expect(created.body).toMatchObject({
      feeType: 'percent',
      feePercentBp: 833,
      feeAmountPaise: null,
      replacementDays: 60,
      validTo: null,
      active: true,
    });
    const clash = await finance
      .apply(ctx.http().post(`/admin/orgs/${clientOrgId}/contracts`))
      .send({
        ...terms,
        feeType: 'fixed',
        feePercent: null,
        feeAmountRupees: 150000,
        validFrom: today,
      })
      .expect(409);
    expect(clash.body.error.code).toBe('CONTRACT_OVERLAP');
    expect((await client.apply(ctx.http().get('/client/contracts')).expect(200)).body).toHaveLength(
      1,
    );
  });

  it('sets the joining guarantee from the contract in force', async () => {
    const res = await recruiter
      .apply(ctx.http().post(`/internal/applications/${appId}/joining`))
      .send({ outcome: 'joined', joinedOn: today })
      .expect(201);
    expect(res.body.joining).toMatchObject({
      replacementDays: 60,
      guaranteeEndsOn: addDays(today, 60),
    });
  });
});
