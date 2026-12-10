import { addDays, financialYear, istToday, newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Invoices (e2e)', () => {
  let ctx: TestContext;
  let finance: CookieJar;
  let recruiter: CookieJar;
  let client: CookieJar;
  let clientOrgId: string;
  let appId: string;
  const today = istToday();
  const fy = financialYear(today);

  beforeAll(async () => {
    ctx = await TestContext.create();
    finance = await ctx.signIn(await ctx.createUser({ roleKey: 'finance' }));
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: {
        id: clientOrgId,
        type: 'client',
        name: 'Acme',
        legalName: 'Acme Technologies Private Limited',
        billingAddress: {
          line1: '1 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560001',
        },
      },
    });
    client = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: clientOrgId }),
      'client',
    );
    await ctx.prisma.clientContract.create({
      data: {
        id: newId(),
        orgId: ctx.platformOrgId,
        clientOrgId,
        feeType: 'percent',
        feePercentBp: 1_000,
        replacementDays: 90,
        paymentTermsDays: 45,
        validFrom: new Date(`${addDays(today, -60)}T00:00:00.000Z`),
        createdBy: recruiterUser.id,
      },
    });
    const jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Data Analyst',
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
      data: { id: candidateId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Asha Rao' },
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
        offeredCtcPaise: BigInt(12_00_000_00),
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

  const http = () => ctx.http();
  let invoiceId: string;
  let version: number;

  it('drafts the placement invoice when the candidate joins', async () => {
    await recruiter
      .apply(http().post(`/internal/applications/${appId}/joining`))
      .send({ outcome: 'joined', joinedOn: today })
      .expect(201);
    const page = await finance
      .apply(http().get(`/admin/invoices?clientOrgId=${clientOrgId}`))
      .expect(200);
    expect(page.body.items).toHaveLength(1);
    invoiceId = page.body.items[0].id;
    const draft = await finance.apply(http().get(`/admin/invoices/${invoiceId}`)).expect(200);
    expect(draft.body).toMatchObject({
      kind: 'placement',
      status: 'draft',
      invoiceNo: null,
      subtotalPaise: 1_20_000_00,
      placement: { candidateName: 'Asha Rao', jobTitle: 'Data Analyst', joinedOn: today },
    });
    expect(draft.body.lines[0].description).toContain('10% of CTC');
    version = draft.body.version;
    await recruiter.apply(http().get(`/admin/invoices/${invoiceId}`)).expect(403);
    expect(
      (await client.apply(http().get('/client/invoices')).expect(200)).body.items,
    ).toHaveLength(0);
  });

  it('needs our billing details, then issues with a number and IGST across states', async () => {
    const blocked = await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/issue`))
      .send({ version })
      .expect(422);
    expect(blocked.body.error.code).toBe('BILLING_PROFILE_MISSING');
    await finance
      .apply(http().put('/admin/billing-profile'))
      .send({
        legalName: 'Talent Partners Private Limited',
        gstin: '27AAPFU0939F1ZV',
        address: {
          line1: '5 Linking Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400050',
        },
      })
      .expect(200);
    const issued = await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/issue`))
      .send({ version })
      .expect(201);
    expect(issued.body).toMatchObject({
      status: 'issued',
      invoiceNo: `INV/${fy}/0001`,
      issueDate: today,
      dueDate: addDays(today, 45),
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 21_600_00,
      totalPaise: 1_41_600_00,
      balancePaise: 1_41_600_00,
      placeOfSupply: 'Karnataka',
    });
    expect(issued.body.supplier.gstin).toBe('27AAPFU0939F1ZV');
    expect(issued.body.buyer.legalName).toBe('Acme Technologies Private Limited');
  });

  it('records payments and credit notes until settled', async () => {
    const tooMuch = await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/payments`))
      .send({ amountRupees: 200_000, receivedOn: today, method: 'upi' })
      .expect(400);
    expect(tooMuch.body.error.code).toBe('VALIDATION_FAILED');
    const part = await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/payments`))
      .send({
        amountRupees: 100_000,
        receivedOn: today,
        method: 'bank_transfer',
        reference: 'UTR123',
      })
      .expect(201);
    expect(part.body).toMatchObject({
      status: 'partially_paid',
      paidPaise: 1_00_000_00,
      balancePaise: 41_600_00,
    });
    await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/cancel`))
      .send({ version: part.body.version })
      .expect(409);
    const credited = await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/credit-notes`))
      .send({ amountRupees: 10_000, reason: 'Fee renegotiated' })
      .expect(201);
    expect(credited.body.creditNotes[0]).toMatchObject({
      creditNo: `CN/${fy}/0001`,
      amountPaise: 10_000_00,
      igstPaise: 1_800_00,
      totalPaise: 11_800_00,
    });
    expect(credited.body.balancePaise).toBe(29_800_00);
    const paid = await finance
      .apply(http().post(`/admin/invoices/${invoiceId}/payments`))
      .send({ amountRupees: 29_800, receivedOn: today, method: 'upi' })
      .expect(201);
    expect(paid.body).toMatchObject({ status: 'paid', balancePaise: 0 });

    const revenue = await finance.apply(http().get('/admin/invoices/revenue')).expect(200);
    expect(revenue.body).toMatchObject({
      invoicedPaise: 1_41_600_00,
      collectedPaise: 1_29_800_00,
      creditedPaise: 11_800_00,
      outstandingPaise: 0,
    });
  });

  it('shows the client its issued invoice', async () => {
    const mine = await client.apply(http().get('/client/invoices')).expect(200);
    expect(mine.body.items).toHaveLength(1);
    const detail = await client.apply(http().get(`/client/invoices/${invoiceId}`)).expect(200);
    expect(detail.body.invoiceNo).toBe(`INV/${fy}/0001`);
  });

  it('drafts, edits and cancels a manual invoice with CGST and SGST within a state', async () => {
    const draft = await finance
      .apply(http().post(`/admin/orgs/${clientOrgId}/invoices`))
      .send({
        kind: 'retainer',
        lines: [{ description: 'Retainer for December', amountRupees: 50_000 }],
      })
      .expect(201);
    await finance
      .apply(http().put('/admin/billing-profile'))
      .send({
        legalName: 'Talent Partners Private Limited',
        gstin: '29AAPFU0939F1ZR',
        address: {
          line1: '2 Residency Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560025',
        },
      })
      .expect(200);
    const edited = await finance
      .apply(http().put(`/admin/invoices/${draft.body.id}`))
      .send({
        kind: 'retainer',
        version: draft.body.version,
        lines: [
          { description: 'Retainer for December', amountRupees: 50_000 },
          { description: 'Assessment tests', amountRupees: 5_000 },
        ],
      })
      .expect(200);
    expect(edited.body).toMatchObject({
      subtotalPaise: 55_000_00,
      cgstPaise: 4_950_00,
      sgstPaise: 4_950_00,
      igstPaise: 0,
      totalPaise: 64_900_00,
    });
    const cancelled = await finance
      .apply(http().post(`/admin/invoices/${draft.body.id}/cancel`))
      .send({ version: edited.body.version })
      .expect(201);
    expect(cancelled.body.status).toBe('cancelled');
  });
});
