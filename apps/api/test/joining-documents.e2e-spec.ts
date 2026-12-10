import { istToday, newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const PDF = Buffer.from('%PDF-1.4\n% pan\n1 0 obj\n<< >>\nendobj\ntrailer\n<< >>\n%%EOF\n');

describe('Candidate offers and joining documents (e2e)', () => {
  let ctx: TestContext;
  let candidate: CookieJar;
  let stranger: CookieJar;
  let recruiter: CookieJar;
  let offerId: string;
  let secondOfferId: string;
  let secondAppId: string;
  let dropReason: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    const run = clientOrgId.slice(-6).toLowerCase();
    candidate = (await ctx.signInCandidate(`neha.${run}@example.com`)).jar;
    stranger = (await ctx.signInCandidate(`someone.${run}@example.com`)).jar;
    const candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200))
      .body.id as string;

    const offered = async (title: string) => {
      const jobId = newId();
      await ctx.prisma.job.create({
        data: {
          id: jobId,
          orgId: ctx.platformOrgId,
          clientOrgId,
          source: 'internal',
          title,
          description: '<p>Build APIs.</p>',
          minExpMonths: 24,
          maxExpMonths: 60,
          workMode: 'remote',
          employmentType: 'full_time',
          status: 'live',
          slug: `job-${jobId.slice(-8).toLowerCase()}`,
          assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
        },
      });
      const applicationId = newId();
      await ctx.prisma.application.create({
        data: {
          id: applicationId,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId,
          clientOrgId,
          source: 'applied',
          stage: 'offered',
          ownerRecruiterId: recruiterUser.id,
        },
      });
      const id = newId();
      await ctx.prisma.offer.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          applicationId,
          jobId,
          candidateId,
          clientOrgId,
          offeredCtcPaise: 18_00_000_00n,
          offerDate: new Date(`${istToday()}T00:00:00.000Z`),
          createdBy: recruiterUser.id,
          createdByType: 'internal',
        },
      });
      return { id, applicationId };
    };
    ({ id: offerId } = await offered('Backend Engineer'));
    ({ id: secondOfferId, applicationId: secondAppId } = await offered('Platform Engineer'));
    dropReason = (
      await ctx.prisma.reasonCode.findFirstOrThrow({ where: { category: 'candidate_drop' } })
    ).id.toString();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const upload = (jar: CookieJar, id: string, docType: string, bytes = PDF, name = 'pan.pdf') =>
    jar
      .apply(ctx.http().post(`/candidate/offers/${id}/documents`))
      .field('docType', docType)
      .attach('file', bytes, { filename: name });

  it('shows the candidate their offer with the right to answer it', async () => {
    const apps = await candidate.apply(ctx.http().get('/candidate/applications')).expect(200);
    const mine = apps.body.find((a: { offer: { id: string } | null }) => a.offer?.id === offerId);
    expect(mine.offer).toMatchObject({ status: 'made', canRespond: true, canUpload: false });
    await upload(candidate, offerId, 'id_proof').expect(409);
  });

  it('lets the candidate accept, then upload documents only they and our team see', async () => {
    const accepted = await candidate
      .apply(ctx.http().post(`/candidate/offers/${offerId}/respond`))
      .send({ decision: 'accept', version: 1 })
      .expect(200);
    expect(accepted.body.offer).toMatchObject({
      status: 'accepted',
      canRespond: false,
      canUpload: true,
    });
    await candidate
      .apply(ctx.http().post(`/candidate/offers/${offerId}/respond`))
      .send({ decision: 'accept', version: 2 })
      .expect(409);

    await upload(candidate, offerId, 'passport_scan').expect(400);
    await upload(candidate, offerId, 'id_proof', Buffer.from('<svg/>'), 'x.svg').expect(415);
    const docs = await upload(candidate, offerId, 'id_proof').expect(201);
    expect(docs.body).toEqual([
      expect.objectContaining({ docType: 'id_proof', fileName: 'pan.pdf', ready: false }),
    ]);
    const docId = docs.body[0].id as string;
    expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'file.uploaded' } })).toBe(1);

    await stranger.apply(ctx.http().get(`/candidate/offers/${offerId}/documents`)).expect(404);

    const team = await recruiter
      .apply(ctx.http().get(`/internal/offers/${offerId}/documents`))
      .expect(200);
    expect(team.body).toHaveLength(1);
    // Not downloadable until the virus scan has passed.
    await recruiter
      .apply(ctx.http().get(`/internal/offers/${offerId}/documents/${docId}/download`))
      .expect(409);
    const doc = await ctx.prisma.joiningDocument.findUniqueOrThrow({ where: { id: docId } });
    await ctx.prisma.storedFile.update({
      where: { id: doc.fileId },
      data: { scanStatus: 'clean' },
    });
    const link = await recruiter
      .apply(ctx.http().get(`/internal/offers/${offerId}/documents/${docId}/download`))
      .expect(200);
    expect(link.body.url).toEqual(expect.any(String));
    expect(
      await ctx.prisma.auditLog.count({
        where: { action: 'offers.joining_document.downloaded', entityId: offerId },
      }),
    ).toBe(1);

    const left = await candidate
      .apply(ctx.http().delete(`/candidate/offers/${offerId}/documents/${docId}`))
      .expect(200);
    expect(left.body).toEqual([]);
  });

  it('lets the candidate decline with a reason, closing the application', async () => {
    await candidate
      .apply(ctx.http().post(`/candidate/offers/${secondOfferId}/respond`))
      .send({ decision: 'decline', version: 1 })
      .expect(400);
    const declined = await candidate
      .apply(ctx.http().post(`/candidate/offers/${secondOfferId}/respond`))
      .send({ decision: 'decline', reasonId: dropReason, version: 1 })
      .expect(200);
    expect(declined.body.offer).toMatchObject({ status: 'declined', canUpload: false });
    expect(
      (await ctx.prisma.application.findUniqueOrThrow({ where: { id: secondAppId } })).status,
    ).toBe('withdrawn');
  });
});
