import { addDays, istToday, newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Executive dashboard (e2e)', () => {
  let ctx: TestContext;
  let founder: CookieJar;
  let accountManager: CookieJar;
  const today = istToday();
  const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  beforeAll(async () => {
    ctx = await TestContext.create();
    const founderUser = await ctx.createUser({ roleKey: 'super_admin' });
    founder = await ctx.signIn(founderUser);
    accountManager = await ctx.signIn(await ctx.createUser({ roleKey: 'account_manager' }));
    const org = ctx.platformOrgId;
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Lumen Health' },
    });
    await ctx.prisma.clientContract.create({
      data: {
        id: newId(),
        orgId: org,
        clientOrgId,
        feeType: 'percent',
        feePercentBp: 800,
        replacementDays: 90,
        paymentTermsDays: 30,
        validFrom: d(addDays(today, -400)),
        createdBy: founderUser.id,
      },
    });
    const job = async (status: string, closed: boolean) => {
      const id = newId();
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: org,
          clientOrgId,
          source: 'internal',
          title: `Nurse ${id.slice(-4)}`,
          description: '<p>Care.</p>',
          minExpMonths: 0,
          maxExpMonths: 60,
          workMode: 'onsite',
          employmentType: 'full_time',
          status,
          openings: 3,
          slug: `nurse-${id.slice(-8).toLowerCase()}`,
          ...(closed ? { closedAt: new Date() } : {}),
        },
      });
      return id;
    };
    const liveJob = await job('live', false);
    await job('filled', true);
    await job('filled', true);
    await job('cancelled', true);

    // Two hires (one this month), one accepted offer still to join.
    for (const [i, joinedOn] of [today, addDays(today, -70)].entries()) {
      const candidateId = newId();
      await ctx.prisma.candidate.create({
        data: { id: candidateId, orgId: org, source: 'manual', fullName: `Hire ${i}` },
      });
      const applicationId = newId();
      await ctx.prisma.application.create({
        data: {
          id: applicationId,
          orgId: org,
          jobId: liveJob,
          candidateId,
          clientOrgId,
          source: 'sourced',
          stage: 'joined',
        },
      });
      const offerId = newId();
      await ctx.prisma.offer.create({
        data: {
          id: offerId,
          orgId: org,
          applicationId,
          jobId: liveJob,
          candidateId,
          clientOrgId,
          offeredCtcPaise: BigInt(10_00_000_00),
          offerDate: d(addDays(joinedOn, -10)),
          status: 'accepted',
          createdBy: founderUser.id,
          createdByType: 'internal',
        },
      });
      await ctx.prisma.joining.create({
        data: {
          id: newId(),
          orgId: org,
          applicationId,
          offerId,
          jobId: liveJob,
          candidateId,
          clientOrgId,
          status: 'joined',
          joinedOn: d(joinedOn),
          replacementDays: 90,
          createdBy: founderUser.id,
        },
      });
    }
    const pendingCandidate = newId();
    await ctx.prisma.candidate.create({
      data: { id: pendingCandidate, orgId: org, source: 'manual', fullName: 'Pending' },
    });
    const pendingApp = newId();
    await ctx.prisma.application.create({
      data: {
        id: pendingApp,
        orgId: org,
        jobId: liveJob,
        candidateId: pendingCandidate,
        clientOrgId,
        source: 'sourced',
        stage: 'offered',
      },
    });
    await ctx.prisma.offer.create({
      data: {
        id: newId(),
        orgId: org,
        applicationId: pendingApp,
        jobId: liveJob,
        candidateId: pendingCandidate,
        clientOrgId,
        offeredCtcPaise: BigInt(15_00_000_00),
        offerDate: d(today),
        status: 'accepted',
        createdBy: founderUser.id,
        createdByType: 'internal',
      },
    });
    const invoiceId = newId();
    await ctx.prisma.invoice.create({
      data: {
        id: invoiceId,
        orgId: org,
        clientOrgId,
        invoiceNo: `INV/T/${invoiceId.slice(-4)}`,
        kind: 'placement',
        status: 'partially_paid',
        issueDate: d(today),
        dueDate: d(addDays(today, 30)),
        subtotalPaise: 80_000_00n,
        cgstPaise: 0n,
        sgstPaise: 0n,
        igstPaise: 14_400_00n,
        totalPaise: 94_400_00n,
        paidPaise: 40_000_00n,
        createdBy: founderUser.id,
      },
    });
    await ctx.prisma.payment.create({
      data: {
        id: newId(),
        orgId: org,
        invoiceId,
        amountPaise: 40_000_00n,
        receivedOn: d(today),
        method: 'upi',
        createdBy: founderUser.id,
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('is for founders only', async () => {
    await accountManager.apply(ctx.http().get('/internal/reports/executive')).expect(403);
  });

  it('sums money, hires, jobs, fill rate and the joining forecast', async () => {
    const res = await founder.apply(ctx.http().get('/internal/reports/executive')).expect(200);
    expect(res.body).toMatchObject({
      asOf: today,
      hiresThisMonth: 1,
      hiresLast12Months: 2,
      activeClients: 1,
      openJobs: 1,
      openPositions: 3,
      fillRate: 66.7,
      invoicedLast12MonthsPaise: 94_400_00,
      collectedLast12MonthsPaise: 40_000_00,
      outstandingPaise: 54_400_00,
      forecast: { offers: 1, feePaise: 1_20_000_00, withoutContract: 0 },
    });
    expect(res.body.months).toHaveLength(6);
    expect(res.body.months.at(-1)).toMatchObject({
      hires: 1,
      invoicedPaise: 94_400_00,
      collectedPaise: 40_000_00,
    });
    expect(res.body.topClients[0]).toMatchObject({
      name: 'Lumen Health',
      hires: 2,
      invoicedPaise: 94_400_00,
    });
  });
});
