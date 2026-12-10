import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Calendar feeds (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let otherRecruiter: CookieJar;
  let candidate: CookieJar;
  const start = new Date(Date.now() + 3 * 86_400_000);
  const end = new Date(start.getTime() + 3_600_000);

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    otherRecruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    const signed = await ctx.signInCandidate(
      `kiran.${newId().slice(-6).toLowerCase()}@example.com`,
    );
    candidate = signed.jar;
    const candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200))
      .body.id as string;
    await ctx.prisma.candidate.update({
      where: { id: candidateId },
      data: { fullName: 'Kiran Bose' },
    });

    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Vega Labs' },
    });
    const jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Platform Engineer',
        description: '<p>Infra.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'public',
        slug: `platform-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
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
        stage: 'interview',
        ownerRecruiterId: recruiterUser.id,
      },
    });
    const round = (roundNo: number, status: string) =>
      ctx.prisma.interview.create({
        data: {
          id: newId(),
          orgId: ctx.platformOrgId,
          applicationId,
          jobId,
          candidateId,
          clientOrgId,
          roundNo,
          title: roundNo === 1 ? 'Technical round' : 'Culture fit',
          mode: 'video',
          status,
          scheduledStart: new Date(start.getTime() + roundNo * 86_400_000),
          scheduledEnd: new Date(end.getTime() + roundNo * 86_400_000),
          meetingLink: 'https://meet.example.com/abc',
          createdBy: recruiterUser.id,
          createdByType: 'internal',
        },
      });
    await round(1, 'scheduled');
    await round(2, 'cancelled');
    await round(3, 'proposed');
  });

  afterAll(async () => {
    await ctx.close();
  });

  const fetchFeed = (token: string) =>
    ctx
      .http()
      .get(`/public/calendar/${token}.ics`)
      .buffer(true)
      .parse((res, done) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString('utf8')));
        res.on('end', () => done(null, body));
      });

  it('gives the recruiter a private link with their rounds, cancelled ones marked', async () => {
    expect(
      (await recruiter.apply(ctx.http().get('/me/calendar-feed')).expect(200)).body.active,
    ).toBe(false);
    const created = await recruiter.apply(ctx.http().post('/me/calendar-feed')).expect(201);
    const token = created.body.token as string;
    const res = await fetchFeed(token).expect(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    const ics = (res.body as string).replace(/\r\n /g, '');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('SUMMARY:Interview: Kiran Bose\\, Platform Engineer (round 1)');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(
      (await recruiter.apply(ctx.http().get('/me/calendar-feed')).expect(200)).body.lastFetchedAt,
    ).not.toBeNull();

    // Someone else's link shows none of these rounds.
    const other = await otherRecruiter.apply(ctx.http().post('/me/calendar-feed')).expect(201);
    expect((await fetchFeed(other.body.token as string).expect(200)).body).not.toContain(
      'BEGIN:VEVENT',
    );

    // A new link replaces the old one; revoking ends it.
    const again = await recruiter.apply(ctx.http().post('/me/calendar-feed')).expect(201);
    await fetchFeed(token).expect(404);
    await recruiter.apply(ctx.http().delete('/me/calendar-feed')).expect(204);
    await fetchFeed(again.body.token as string).expect(404);
    await ctx.http().get('/public/calendar/short.ics').expect(400);
  });

  it("gives the candidate their own rounds, named for the employer's role", async () => {
    const created = await candidate.apply(ctx.http().post('/me/calendar-feed')).expect(201);
    const ics = (
      (await fetchFeed(created.body.token as string).expect(200)).body as string
    ).replace(/\r\n /g, '');
    expect(ics).toContain('X-WR-CALNAME:My interviews');
    expect(ics).toContain('SUMMARY:Interview: Platform Engineer');
    expect(ics).not.toContain('Kiran Bose');
  });
});
