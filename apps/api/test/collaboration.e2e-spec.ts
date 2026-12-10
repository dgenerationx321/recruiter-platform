import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Tasks and comments (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let colleague: CookieJar;
  let outsider: CookieJar;
  let client: CookieJar;
  let otherClient: CookieJar;
  let colleagueId: string;
  let clientUserId: string;
  let jobId: string;
  let appId: string;
  let draftAppId: string;
  let candidateId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const clientOrgId = newId();
    const otherOrgId = newId();
    await ctx.prisma.organization.createMany({
      data: [
        { id: clientOrgId, type: 'client', name: 'Acme Bank' },
        { id: otherOrgId, type: 'client', name: 'Other Co' },
      ],
    });
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    const colleagueUser = await ctx.createUser({ roleKey: 'recruiter' });
    colleagueId = colleagueUser.id;
    recruiter = await ctx.signIn(recruiterUser);
    colleague = await ctx.signIn(colleagueUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    const clientUser = await ctx.createUser({
      roleKey: 'client_admin',
      userType: 'client',
      orgId: clientOrgId,
    });
    clientUserId = clientUser.id;
    client = await ctx.signIn(clientUser, 'client');
    otherClient = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: otherOrgId }),
      'client',
    );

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
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: {
          create: [
            { userId: recruiterUser.id, role: 'recruiter' },
            { userId: colleagueUser.id, role: 'recruiter' },
          ],
        },
      },
    });
    candidateId = newId();
    await ctx.prisma.candidate.create({
      data: { id: candidateId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Asha Rao' },
    });
    const application = async (cid: string, stage: string) => {
      const id = newId();
      await ctx.prisma.application.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId: cid,
          clientOrgId,
          source: 'sourced',
          stage,
        },
      });
      return id;
    };
    appId = await application(candidateId, 'submitted');
    const otherCandidate = newId();
    await ctx.prisma.candidate.create({
      data: { id: otherCandidate, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Ravi' },
    });
    draftAppId = await application(otherCandidate, 'shortlisted');
  });

  afterAll(async () => {
    await ctx.close();
  });

  const post = (jar: CookieJar, url: string, body: object) =>
    jar.apply(ctx.http().post(url)).send(body);
  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));
  const due = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

  describe('tasks', () => {
    let taskId: string;

    it('creates a task for yourself or a colleague, about something you can see', async () => {
      const mine = await post(recruiter, '/internal/tasks', {
        title: 'Call Asha about notice period',
        kind: 'call',
        dueAt: due(-1),
        subject: { type: 'application', id: appId },
      }).expect(201);
      expect(mine.body).toMatchObject({
        status: 'open',
        overdue: true,
        automatic: false,
        subject: {
          type: 'application',
          label: 'Asha Rao · Backend Engineer',
          href: `/jobs/${jobId}/pipeline?open=${appId}`,
        },
        can: { complete: true, reopen: false, cancel: true },
      });
      taskId = mine.body.id as string;
      await post(outsider, '/internal/tasks', {
        title: 'Snoop',
        dueAt: due(2),
        subject: { type: 'application', id: appId },
      }).expect(404);
      await post(recruiter, '/internal/tasks', {
        title: 'Give to a client',
        dueAt: due(2),
        assigneeId: clientUserId,
      }).expect(400);

      const given = await post(recruiter, '/internal/tasks', {
        title: 'Send the JD to Ravi',
        dueAt: due(3),
        assigneeId: colleagueId,
      }).expect(201);
      expect(given.body.assignee.id).toBe(colleagueId);
      expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'task.assigned' } })).toBe(1);
      expect(
        (await get(colleague, '/internal/tasks').expect(200)).body.map(
          (t: { title: string }) => t.title,
        ),
      ).toEqual(['Send the JD to Ravi']);
      expect((await get(recruiter, '/internal/tasks?scope=created').expect(200)).body).toHaveLength(
        2,
      );
      expect(
        (
          await get(
            recruiter,
            `/internal/tasks?scope=subject&subjectType=application&subjectId=${appId}`,
          ).expect(200)
        ).body,
      ).toHaveLength(1);
      await get(client, '/internal/tasks').expect(403);
    });

    it('lets the assignee or creator complete and reopen it', async () => {
      await post(outsider, `/internal/tasks/${taskId}/complete`, {}).expect(403);
      const done = await post(recruiter, `/internal/tasks/${taskId}/complete`, {}).expect(200);
      expect(done.body).toMatchObject({ status: 'done', overdue: false, can: { reopen: true } });
      expect(done.body.doneAt).not.toBeNull();
      expect((await get(recruiter, '/internal/tasks').expect(200)).body).toEqual([]);
      expect((await get(recruiter, '/internal/tasks?status=done').expect(200)).body).toHaveLength(
        1,
      );
      await post(recruiter, `/internal/tasks/${taskId}/reopen`, {}).expect(200);
    });
  });

  describe('comments', () => {
    it('keeps internal notes from the client and shares the client thread', async () => {
      const subject = { type: 'application', id: appId };
      const note = await post(recruiter, '/internal/comments', {
        subject,
        body: 'Strong on Java; check notice.',
        mentionIds: [colleagueId, clientUserId],
      }).expect(201);
      // A client cannot be mentioned in an internal note.
      expect(note.body.comments[0]).toMatchObject({
        visibility: 'internal',
        authorSide: 'team',
        mentions: [expect.objectContaining({ id: colleagueId })],
        can: { delete: true },
      });
      expect(note.body.canShare).toBe(true);
      expect(note.body.mentionable.map((p: { id: string }) => p.id)).toEqual(
        expect.arrayContaining([colleagueId, clientUserId]),
      );

      await post(recruiter, '/internal/comments', {
        subject,
        body: 'Asha can join in 30 days.',
        visibility: 'shared',
        mentionIds: [clientUserId],
      }).expect(201);

      const seen = await get(
        client,
        `/client/comments?subjectType=application&subjectId=${appId}`,
      ).expect(200);
      expect(seen.body.comments.map((c: { body: string }) => c.body)).toEqual([
        'Asha can join in 30 days.',
      ]);
      const reply = await post(client, '/client/comments', {
        subject,
        body: 'Great, please book a call.',
        visibility: 'internal',
      }).expect(201);
      // Client posts are always shared.
      expect(reply.body.comments.at(-1)).toMatchObject({
        visibility: 'shared',
        authorSide: 'client',
      });

      const team = await get(
        colleague,
        `/internal/comments?subjectType=application&subjectId=${appId}`,
      ).expect(200);
      expect(team.body.comments).toHaveLength(3);
      expect(team.body.comments[0].can.delete).toBe(false);
    });

    it('limits who sees which subjects', async () => {
      await get(otherClient, `/client/comments?subjectType=application&subjectId=${appId}`).expect(
        404,
      );
      // Not yet submitted to the client.
      await get(client, `/client/comments?subjectType=application&subjectId=${draftAppId}`).expect(
        404,
      );
      await get(client, `/client/comments?subjectType=candidate&subjectId=${candidateId}`).expect(
        404,
      );
      await get(outsider, `/internal/comments?subjectType=job&subjectId=${jobId}`).expect(404);
      // Candidate notes stay internal.
      await post(recruiter, '/internal/comments', {
        subject: { type: 'candidate', id: candidateId },
        body: 'Prefers Bengaluru.',
        visibility: 'shared',
      }).expect(400);
      const jobThread = await post(client, '/client/comments', {
        subject: { type: 'job', id: jobId },
        body: 'Can we widen the band to 30 lakh?',
      }).expect(201);
      expect(jobThread.body.comments).toHaveLength(1);
    });

    it('lets authors delete their own comments and notifies through the outbox', async () => {
      const thread = await get(
        recruiter,
        `/internal/comments?subjectType=application&subjectId=${appId}`,
      ).expect(200);
      const first = thread.body.comments[0].id as string;
      await colleague.apply(ctx.http().delete(`/internal/comments/${first}`)).expect(404);
      await recruiter.apply(ctx.http().delete(`/internal/comments/${first}`)).expect(204);
      expect(
        (
          await get(
            recruiter,
            `/internal/comments?subjectType=application&subjectId=${appId}`,
          ).expect(200)
        ).body.comments,
      ).toHaveLength(2);
      // The note with a mention, two shared posts and the client's job comment.
      expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'comment.posted' } })).toBe(
        4,
      );
    });
  });
});
