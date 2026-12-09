import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const PDF = Buffer.from('%PDF-1.4\n% resume\n1 0 obj\n<< >>\nendobj\ntrailer\n<< >>\n%%EOF\n');

describe('Applications and pipeline (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let admin: CookieJar;
  let candidate: CookieJar;
  let jobId: string;
  let sourcedId: string;
  let questions: { relocate: string; years: string };
  let reasons: { reject: string; drop: string; closure: string };

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));

    const clientId = newId();
    await ctx.prisma.organization.create({ data: { id: clientId, type: 'client', name: 'Acme' } });
    jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId: clientId,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>Build APIs.</p>',
        minExpMonths: 24,
        maxExpMonths: 72,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'confidential',
        slug: `backend-engineer-${jobId.slice(-6).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: { userId: recruiterUser.id, role: 'recruiter' } },
        questions: {
          create: [
            {
              position: 0,
              prompt: 'Can you relocate?',
              type: 'yes_no',
              isKnockout: true,
              expectedAnswer: 'yes',
            },
            {
              position: 1,
              prompt: 'Years with Node.js?',
              type: 'number',
              isKnockout: true,
              expectedAnswer: '3',
            },
          ],
        },
      },
    });
    const qs = await ctx.prisma.jobScreeningQuestion.findMany({
      where: { jobId },
      orderBy: { position: 'asc' },
    });
    questions = { relocate: qs[0]?.id.toString() ?? '', years: qs[1]?.id.toString() ?? '' };
    const reason = async (category: string) =>
      (await ctx.prisma.reasonCode.findFirstOrThrow({ where: { category } })).id.toString();
    reasons = {
      reject: await reason('client_rejection'),
      drop: await reason('candidate_drop'),
      closure: await reason('job_closure'),
    };

    sourcedId = newId();
    await ctx.prisma.candidate.create({
      data: { id: sourcedId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Sourced Sam' },
    });
    candidate = (await ctx.signInCandidate(`asha.${jobId.slice(-6).toLowerCase()}@example.com`))
      .jar;
  });

  afterAll(async () => {
    await ctx.close();
  });

  const as = (jar: CookieJar) => ({
    get: (url: string) => jar.apply(ctx.http().get(url)),
    post: (url: string, body: object = {}) => jar.apply(ctx.http().post(url)).send(body),
  });

  it('lets a candidate apply once, with a complete profile and answers', async () => {
    const apply = (answers: object[]) =>
      as(candidate).post(`/candidate/jobs/${jobId}/apply`, { answers });

    const incomplete = await apply([]).expect(422);
    expect(incomplete.body.error).toMatchObject({
      code: 'APPLICATION_PROFILE_INCOMPLETE',
      details: { missing: ['your name', 'a resume'] },
    });

    const profile = await as(candidate).get('/candidate/profile').expect(200);
    await candidate
      .apply(ctx.http().patch('/candidate/profile'))
      .send({ version: profile.body.version, fullName: 'Asha Rao' })
      .expect(200);
    await candidate
      .apply(ctx.http().post('/candidate/resumes'))
      .attach('file', PDF, { filename: 'asha.pdf', contentType: 'application/pdf' })
      .expect(201);

    const unanswered = await apply([{ questionId: questions.relocate, answer: 'maybe' }]).expect(
      400,
    );
    expect(unanswered.body.error.details.issues).toEqual([
      { path: `answers.${questions.relocate}`, message: 'Answer yes or no' },
      { path: `answers.${questions.years}`, message: 'Answer this question' },
    ]);

    // Two years misses the knockout: the application goes in, flagged for the recruiter.
    const applied = await apply([
      { questionId: questions.relocate, answer: 'yes' },
      { questionId: questions.years, answer: '2' },
    ]).expect(201);
    expect(applied.body).toMatchObject({
      label: 'Applied',
      state: 'active',
      job: { id: jobId, title: 'Backend Engineer', company: null, open: true },
      canWithdraw: true,
      timeline: [{ label: 'Applied' }],
    });

    const again = await apply([
      { questionId: questions.relocate, answer: 'yes' },
      { questionId: questions.years, answer: '5' },
    ]).expect(409);
    expect(again.body.error).toMatchObject({
      code: 'APPLICATION_DUPLICATE',
      details: { applicationId: applied.body.id },
    });
  });

  it('shows the pipeline to people on the job, and tags candidates', async () => {
    await as(outsider).get(`/internal/jobs/${jobId}/pipeline`).expect(404);

    const tagged = await as(recruiter)
      .post(`/internal/jobs/${jobId}/applications`, {
        candidateIds: [sourcedId, newId()],
      })
      .expect(201);
    expect(tagged.body.created).toEqual([
      { candidateId: sourcedId, applicationId: expect.any(String) },
    ]);
    expect(tagged.body.skipped).toEqual([{ candidateId: expect.any(String), reason: 'not_found' }]);
    const twice = await as(recruiter)
      .post(`/internal/jobs/${jobId}/applications`, { candidateIds: [sourcedId] })
      .expect(201);
    expect(twice.body.skipped).toEqual([{ candidateId: sourcedId, reason: 'already_tagged' }]);

    const pipeline = await as(recruiter).get(`/internal/jobs/${jobId}/pipeline`).expect(200);
    expect(pipeline.body.stages.find((s: { key: string }) => s.key === 'new')).toMatchObject({
      count: 2,
      entry: 'manual',
    });
    expect(pipeline.body.statuses).toMatchObject({ active: 2, rejected: 0 });
    expect(pipeline.body.can).toEqual({ tag: true, move: true, skip: false });

    const list = await as(recruiter).get(`/internal/jobs/${jobId}/applications`).expect(200);
    const byName = new Map(
      (
        list.body.items as {
          candidate: { fullName: string };
          knockoutFailed: boolean;
          source: string;
        }[]
      ).map((c) => [c.candidate.fullName, c]),
    );
    expect(byName.get('Asha Rao')).toMatchObject({ source: 'applied', knockoutFailed: true });
    expect(byName.get('Sourced Sam')).toMatchObject({ source: 'sourced', knockoutFailed: false });
    // No contact details on pipeline cards.
    expect(JSON.stringify(list.body)).not.toContain('@example.com');
  });

  it('moves through the stage machine, with reasons, versions and rights', async () => {
    const list = await as(recruiter).get(`/internal/jobs/${jobId}/applications`).expect(200);
    const cards = list.body.items as {
      id: string;
      candidate: { fullName: string };
      version: number;
    }[];
    const asha = cards.find((c) => c.candidate.fullName === 'Asha Rao');
    const sam = cards.find((c) => c.candidate.fullName === 'Sourced Sam');
    if (!asha || !sam) throw new Error('cards missing');
    const move = (id: string, body: object, jar = recruiter) =>
      as(jar).post(`/internal/applications/${id}/move`, body);

    const moved = await move(asha.id, {
      action: 'move',
      stage: 'shortlisted',
      version: asha.version,
    }).expect(200);
    expect(moved.body).toMatchObject({
      stage: 'shortlisted',
      status: 'active',
      version: asha.version + 1,
    });
    expect(moved.body.answers).toEqual([
      expect.objectContaining({ prompt: 'Can you relocate?', answer: 'yes', passed: true }),
      expect.objectContaining({ prompt: 'Years with Node.js?', answer: '2', passed: false }),
    ]);
    expect(moved.body.can.stages).toEqual(['new', 'l1_done']);

    const stale = await move(asha.id, { action: 'hold', version: asha.version }).expect(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    expect(
      (
        await move(asha.id, {
          action: 'move',
          stage: 'qc_passed',
          version: asha.version + 1,
        }).expect(409)
      ).body.error.code,
    ).toBe('APPLICATION_STAGE_LOCKED');
    expect(
      (await move(sam.id, { action: 'move', stage: 'l1_done', version: sam.version }).expect(403))
        .body.error.code,
    ).toBe('APPLICATION_SKIP_NOT_ALLOWED');

    await move(sam.id, { action: 'reject', version: sam.version }).expect(400);
    await move(sam.id, {
      action: 'reject',
      reasonId: reasons.closure,
      version: sam.version,
    }).expect(400);
    const rejected = await move(sam.id, {
      action: 'reject',
      reasonId: reasons.reject,
      note: 'Needs more Node',
      version: sam.version,
    }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'rejected', stage: 'new' });
    expect(rejected.body.history.at(-1)).toMatchObject({
      toStatus: 'rejected',
      reason: { id: reasons.reject },
      note: 'Needs more Node',
      actorType: 'internal',
    });
    expect(rejected.body.can.actions).toEqual([]);

    // Only a lead (here an admin) may reopen; it returns to the stage it was closed at.
    await move(sam.id, { action: 'reopen', version: sam.version + 1 }).expect(403);
    const reopened = await move(
      sam.id,
      { action: 'reopen', version: sam.version + 1 },
      admin,
    ).expect(200);
    expect(reopened.body).toMatchObject({ status: 'active', stage: 'new' });

    const bulk = await as(recruiter)
      .post(`/internal/jobs/${jobId}/applications/move`, {
        action: 'hold',
        applicationIds: [asha.id, sam.id, newId()],
      })
      .expect(200);
    expect(bulk.body.moved).toEqual([asha.id, sam.id]);
    expect(bulk.body.failed).toEqual([
      { applicationId: expect.any(String), code: 'NOT_FOUND', message: 'Application not found' },
    ]);
    const summary = await as(recruiter).get(`/internal/jobs/${jobId}/pipeline`).expect(200);
    expect(summary.body.statuses).toMatchObject({ active: 0, on_hold: 2 });
  });

  it('gives the candidate a simple tracker and lets them withdraw', async () => {
    const mine = await as(candidate).get('/candidate/applications').expect(200);
    expect(mine.body).toHaveLength(1);
    const [app] = mine.body;
    expect(app).toMatchObject({ label: 'Under review', state: 'active', canWithdraw: true });
    expect(app.timeline.map((s: { label: string }) => s.label)).toEqual([
      'Applied',
      'Under review',
    ]);
    // Internal stage names, notes and knockout results stay private.
    expect(JSON.stringify(app)).not.toMatch(/shortlisted|on_hold|knockout|passed/);

    await as(candidate)
      .post(`/candidate/applications/${app.id}/withdraw`, { reasonId: reasons.reject })
      .expect(400);
    const withdrawn = await as(candidate)
      .post(`/candidate/applications/${app.id}/withdraw`, { reasonId: reasons.drop })
      .expect(200);
    expect(withdrawn.body).toMatchObject({
      label: 'Withdrawn',
      state: 'closed',
      canWithdraw: false,
    });

    // Not another candidate's to see or withdraw.
    const other = (await ctx.signInCandidate(`other.${jobId.slice(-6).toLowerCase()}@example.com`))
      .jar;
    expect((await as(other).get('/candidate/applications').expect(200)).body).toEqual([]);
    await as(other)
      .post(`/candidate/applications/${app.id}/withdraw`, { reasonId: reasons.drop })
      .expect(404);
    // Our team's endpoints are not for candidates.
    await as(candidate).get(`/internal/jobs/${jobId}/pipeline`).expect(403);
  });
});
