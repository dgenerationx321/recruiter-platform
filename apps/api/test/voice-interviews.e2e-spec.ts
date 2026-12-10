import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

/** The first bytes of a WebM recording, enough for the type check. */
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 1)]);

describe('Voice interviews (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let appId: string;
  let token: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const user = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(user);
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
    const jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>APIs.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `be-${jobId.slice(-8).toLowerCase()}`,
        assignments: { create: [{ userId: user.id, role: 'recruiter' }] },
      },
    });
    const candidateId = newId();
    await ctx.prisma.candidate.create({
      data: {
        id: candidateId,
        orgId: ctx.platformOrgId,
        source: 'manual',
        fullName: 'Asha Rao',
        email: 'asha.voice@example.com',
      },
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
        stage: 'shortlisted',
        ownerRecruiterId: user.id,
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const questions = ['Tell us about yourself and your work.', 'Why does this role interest you?'];

  it('sends a voice interview and queues the link for the candidate', async () => {
    const none = await recruiter
      .apply(ctx.http().get(`/internal/applications/${appId}/voice-interview`))
      .expect(200);
    expect(none.body).toEqual({ voiceInterview: null });
    await recruiter
      .apply(ctx.http().post(`/internal/applications/${appId}/voice-interview`))
      .send({ questions: ['short'] })
      .expect(400);
    const sent = await recruiter
      .apply(ctx.http().post(`/internal/applications/${appId}/voice-interview`))
      .send({ questions })
      .expect(201);
    expect(sent.body.voiceInterview).toMatchObject({
      status: 'sent',
      answers: [
        { no: 1, prompt: questions[0], durationSec: null, audioReady: false },
        { no: 2, prompt: questions[1], durationSec: null, audioReady: false },
      ],
    });
    expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'voice.sent' } })).toBe(1);
    const row = await ctx.prisma.voiceInterview.findFirstOrThrow({
      where: { applicationId: appId },
    });
    token = ctx.secretBox.decrypt(row.tokenEnc);
  });

  it('lets the candidate record each answer, then finish', async () => {
    const view = await ctx.http().get(`/public/voice/${token}`).expect(200);
    expect(view.body).toMatchObject({
      status: 'sent',
      candidateFirstName: 'Asha',
      jobTitle: 'Backend Engineer',
      questions: [
        { no: 1, answered: false },
        { no: 2, answered: false },
      ],
    });
    await ctx.http().get('/public/voice/not-a-real-token-at-all').expect(404);

    const upload = (no: number, bytes = WEBM) =>
      ctx
        .http()
        .post(`/public/voice/${token}/answers/${no}`)
        .field('durationSec', '42')
        .attach('file', bytes, { filename: 'answer.webm' });
    await upload(1, Buffer.from('<html>not audio</html>')).expect(415);
    await upload(3).expect(404);
    await upload(9).expect(400);
    await upload(1).expect(200);
    await ctx.http().post(`/public/voice/${token}/complete`).expect(409);
    // Recording again replaces the earlier answer.
    await upload(1).expect(200);
    const after = await upload(2).expect(200);
    expect(after.body.questions.every((q: { answered: boolean }) => q.answered)).toBe(true);
    expect(await ctx.prisma.voiceAnswer.count()).toBe(2);
    expect(
      await ctx.prisma.outboxEvent.count({ where: { eventType: 'voice.answer_uploaded' } }),
    ).toBe(3);

    const done = await ctx.http().post(`/public/voice/${token}/complete`).expect(200);
    expect(done.body.status).toBe('completed');
    await upload(1).expect(409);
    expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'voice.completed' } })).toBe(1);
  });

  it('lets the recruiter listen, once the recording has passed the virus scan', async () => {
    const res = await recruiter
      .apply(ctx.http().get(`/internal/applications/${appId}/voice-interview`))
      .expect(200);
    const first = res.body.voiceInterview.answers[0];
    expect(first).toMatchObject({ durationSec: 42, transcriptStatus: 'pending' });
    await recruiter
      .apply(
        ctx.http().get(`/internal/applications/${appId}/voice-interview/answers/${first.id}/audio`),
      )
      .expect(409);
    await ctx.prisma.storedFile.updateMany({
      where: { ownerType: 'voice_answer' },
      data: { scanStatus: 'clean' },
    });
    const link = await recruiter
      .apply(
        ctx.http().get(`/internal/applications/${appId}/voice-interview/answers/${first.id}/audio`),
      )
      .expect(200);
    expect(link.body.url).toEqual(expect.any(String));
    expect(
      await ctx.prisma.auditLog.count({ where: { action: 'applications.voice_answer.listened' } }),
    ).toBe(1);
  });
});
