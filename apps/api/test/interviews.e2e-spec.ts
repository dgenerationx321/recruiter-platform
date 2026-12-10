import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

const HOUR = 3_600_000;
const slot = (hoursAhead: number, minutes = 60) => {
  const start = new Date(Date.now() + hoursAhead * HOUR);
  start.setUTCSeconds(0, 0);
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + minutes * 60_000).toISOString(),
  };
};

describe('Interviews (e2e)', () => {
  let ctx: TestContext;
  let client: CookieJar;
  let panelist: CookieJar;
  let bystander: CookieJar;
  let recruiter: CookieJar;
  let candidate: CookieJar;
  let panelistId: string;
  let outsiderId: string;
  let jobId: string;
  let appId: string;
  let submissionId: string;
  let pendingSubmissionId: string;
  let interviewId: string;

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
    const clientUser = (roleKey: string, orgId = clientOrgId) =>
      ctx.createUser({ roleKey, userType: 'client', orgId });
    client = await ctx.signIn(await clientUser('client_admin'), 'client');
    const panelUser = await clientUser('interviewer');
    panelistId = panelUser.id;
    panelist = await ctx.signIn(panelUser, 'client');
    bystander = await ctx.signIn(await clientUser('interviewer'), 'client');
    outsiderId = (await clientUser('interviewer', otherOrgId)).id;
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);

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
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
      },
    });

    candidate = (await ctx.signInCandidate(`meera.${jobId.slice(-6).toLowerCase()}@example.com`))
      .jar;
    const candidateId = (await candidate.apply(ctx.http().get('/candidate/profile')).expect(200))
      .body.id as string;
    await ctx.prisma.candidate.update({
      where: { id: candidateId },
      data: { fullName: 'Meera Nair', phone: '+919800000001' },
    });
    const otherCandidateId = newId();
    await ctx.prisma.candidate.create({
      data: { id: otherCandidateId, orgId: ctx.platformOrgId, source: 'manual', fullName: 'Ravi' },
    });

    const submitted = async (cid: string, stage: string, clientStatus: string) => {
      const aid = newId();
      await ctx.prisma.application.create({
        data: {
          id: aid,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId: cid,
          clientOrgId,
          source: 'sourced',
          stage,
          ownerRecruiterId: recruiterUser.id,
        },
      });
      const consentId = newId();
      await ctx.prisma.consent.create({
        data: {
          id: consentId,
          orgId: ctx.platformOrgId,
          candidateId: cid,
          applicationId: aid,
          clientOrgId,
          jobId,
          status: 'accepted',
          noticeVersion: 'share-with-client@1',
          requestedBy: recruiterUser.id,
        },
      });
      const sid = newId();
      await ctx.prisma.submission.create({
        data: {
          id: sid,
          orgId: ctx.platformOrgId,
          applicationId: aid,
          clientOrgId,
          jobId,
          candidateId: cid,
          submittedBy: recruiterUser.id,
          consentId,
          summary: 'Strong backend engineer with payments experience.',
          keyPoints: ['Payments'],
          clientStatus,
        },
      });
      return { aid, sid };
    };
    ({ aid: appId, sid: submissionId } = await submitted(
      candidateId,
      'client_shortlisted',
      'shortlisted',
    ));
    ({ sid: pendingSubmissionId } = await submitted(otherCandidateId, 'submitted', 'pending'));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const post = (jar: CookieJar, url: string, body: object) =>
    jar.apply(ctx.http().post(url)).send(body);
  const get = (jar: CookieJar, url: string) => jar.apply(ctx.http().get(url));
  type Mine = Record<string, unknown> & { id: string; interviews: Record<string, unknown>[] };
  const myApplication = async (): Promise<Mine> => {
    const list = (await get(candidate, '/candidate/applications').expect(200)).body as Mine[];
    const app = list.find((a) => a.id === appId);
    if (!app) throw new Error('application missing');
    return app;
  };

  it('lets the client set up a round with offered times, once the profile is shortlisted', async () => {
    const round = {
      title: 'Technical round',
      mode: 'video',
      meetingLink: 'https://meet.example.com/abc',
      slots: [slot(48), slot(26)],
      interviewerIds: [panelistId],
    };
    // Past times, people from another company, and unshortlisted profiles are refused.
    await post(client, `/client/submissions/${submissionId}/interviews`, {
      ...round,
      slots: [slot(-2)],
    }).expect(400);
    await post(client, `/client/submissions/${submissionId}/interviews`, {
      ...round,
      interviewerIds: [outsiderId],
    }).expect(400);
    expect(
      (
        await post(client, `/client/submissions/${pendingSubmissionId}/interviews`, round).expect(
          409,
        )
      ).body.error.code,
    ).toBe('INTERVIEW_INVALID_CHANGE');
    // An interviewer cannot set up rounds.
    await post(panelist, `/client/submissions/${submissionId}/interviews`, round).expect(403);

    const res = await post(client, `/client/submissions/${submissionId}/interviews`, round).expect(
      201,
    );
    expect(res.body.can.scheduleInterview).toBe(true);
    expect(res.body.interviews).toEqual([
      expect.objectContaining({
        roundNo: 1,
        status: 'proposed',
        start: null,
        interviewers: [expect.objectContaining({ id: panelistId })],
        can: expect.objectContaining({ pickSlot: true, cancel: true, giveFeedback: false }),
      }),
    ]);
    // Offered in time order.
    expect(res.body.interviews[0].slots.map((s: { start: string }) => s.start)).toEqual([
      round.slots[1]?.start,
      round.slots[0]?.start,
    ]);
    interviewId = res.body.interviews[0].id as string;
    expect((await ctx.prisma.application.findUniqueOrThrow({ where: { id: appId } })).stage).toBe(
      'interview',
    );
  });

  it('asks the candidate to pick a time, then shows the confirmed round', async () => {
    const before = await myApplication();
    expect(before.label).toBe('Action needed: pick an interview time');
    expect(before.state).toBe('action_needed');
    const [iv] = before.interviews;
    expect(iv).toMatchObject({ status: 'proposed', meetingLink: null, can: { pickSlot: true } });
    expect(JSON.stringify(before.interviews)).not.toContain(panelistId);

    const chosen = (iv?.slots as { start: string; end: string }[])[1];
    await post(candidate, `/candidate/interviews/${interviewId}/slot`, {
      start: slot(100).start,
      version: iv?.version,
    }).expect(400);
    const picked = await post(candidate, `/candidate/interviews/${interviewId}/slot`, {
      start: chosen?.start,
      version: iv?.version,
    }).expect(200);
    expect(picked.body.label).toBe('Interview scheduled');
    expect(picked.body.interviews[0]).toMatchObject({
      status: 'scheduled',
      start: chosen?.start,
      end: chosen?.end,
      meetingLink: 'https://meet.example.com/abc',
      can: { pickSlot: false, requestReschedule: true },
    });
  });

  it('lets the candidate ask once for another time, and the recruiter move the round', async () => {
    await post(candidate, `/candidate/interviews/${interviewId}/reschedule-request`, {
      note: 'x',
    }).expect(400);
    const asked = await post(candidate, `/candidate/interviews/${interviewId}/reschedule-request`, {
      note: 'Mornings next week suit me better',
    }).expect(200);
    expect(asked.body.interviews[0]).toMatchObject({
      rescheduleRequested: true,
      can: { requestReschedule: false },
    });
    await post(candidate, `/candidate/interviews/${interviewId}/reschedule-request`, {
      note: 'Again please',
    }).expect(409);

    const detail = await get(recruiter, `/internal/applications/${appId}`).expect(200);
    const iv = detail.body.interviews[0];
    expect(iv.rescheduleRequest).toMatchObject({ note: 'Mornings next week suit me better' });
    expect(detail.body.can.scheduleInterview).toBe(true);
    expect(
      (await get(recruiter, `/internal/applications/${appId}/interviewers`).expect(200)).body.map(
        (p: { id: string }) => p.id,
      ),
    ).toContain(panelistId);

    const next = slot(72, 45);
    await post(recruiter, `/internal/interviews/${interviewId}/reschedule`, {
      slots: [next],
      version: iv.version - 1,
    }).expect(409);
    const moved = await post(recruiter, `/internal/interviews/${interviewId}/reschedule`, {
      slots: [next],
      version: iv.version,
    }).expect(200);
    expect(moved.body.interviews[0]).toMatchObject({
      status: 'scheduled',
      start: next.start,
      rescheduleRequest: null,
    });
  });

  it('shows interviewers only their own panels, without contact details', async () => {
    const mine = await get(panelist, '/client/interviews?when=upcoming').expect(200);
    expect(mine.body).toEqual([
      expect.objectContaining({
        id: interviewId,
        submissionId,
        candidate: expect.objectContaining({ fullName: 'Meera Nair' }),
        mine: true,
        feedbackGiven: false,
      }),
    ]);
    expect((await get(bystander, '/client/interviews?when=all').expect(200)).body).toEqual([]);
    await get(bystander, `/client/interviews/${interviewId}`).expect(404);
    await get(bystander, `/client/submissions/${submissionId}`).expect(404);

    const profile = await get(panelist, `/client/submissions/${submissionId}`).expect(200);
    expect(profile.body).toMatchObject({
      contact: null,
      can: { decide: [], scheduleInterview: false },
    });
    // The client admin sees the contact of a shortlisted profile.
    expect(
      (await get(client, `/client/submissions/${submissionId}`).expect(200)).body.contact,
    ).toMatchObject({ phone: '+919800000001' });

    // Not before the interview has started.
    expect(
      (
        await post(panelist, `/client/interviews/${interviewId}/feedback`, {
          rating: 4,
          recommendation: 'yes',
        }).expect(409)
      ).body.error.code,
    ).toBe('INTERVIEW_INVALID_CHANGE');
  });

  it('takes the panel scorecard once the time has started, completing the round', async () => {
    await ctx.prisma.interview.update({
      where: { id: interviewId },
      data: {
        scheduledStart: new Date(Date.now() - HOUR),
        scheduledEnd: new Date(Date.now() - HOUR / 2),
      },
    });
    const sent = await post(panelist, `/client/interviews/${interviewId}/feedback`, {
      rating: 4,
      recommendation: 'strong_yes',
      scorecard: [{ criterion: 'System design', rating: 5, note: 'Clear trade-offs' }],
      comments: 'Move to the final round.',
    }).expect(200);
    expect(sent.body).toMatchObject({
      interview: { status: 'completed', can: { giveFeedback: true } },
      myFeedback: { rating: 4, recommendation: 'strong_yes' },
    });
    // Sending again replaces the scorecard.
    const again = await post(panelist, `/client/interviews/${interviewId}/feedback`, {
      rating: 5,
      recommendation: 'strong_yes',
    }).expect(200);
    expect(again.body.interview.feedback).toHaveLength(1);
    expect(again.body.myFeedback).toMatchObject({ rating: 5, scorecard: [] });

    const detail = await get(recruiter, `/internal/applications/${appId}`).expect(200);
    expect(detail.body.interviews[0]).toMatchObject({
      status: 'completed',
      feedback: [
        expect.objectContaining({ rating: 5, by: expect.objectContaining({ id: panelistId }) }),
      ],
      can: { markOutcome: false, cancel: false },
    });
    await post(client, `/client/interviews/${interviewId}/outcome`, {
      outcome: 'no_show',
      version: detail.body.interviews[0].version,
    }).expect(409);
  });

  it('cancels a later round with a reason; the candidate no longer sees it', async () => {
    const res = await post(client, `/client/submissions/${submissionId}/interviews`, {
      title: 'Final round',
      mode: 'in_person',
      location: 'Acme Bank, MG Road, Bengaluru',
      slots: [slot(120)],
    }).expect(201);
    const round = res.body.interviews[1];
    expect(round).toMatchObject({ roundNo: 2, status: 'scheduled' });
    const cancelled = await post(client, `/client/interviews/${round.id}/cancel`, {
      reason: 'Position re-scoped',
      version: round.version,
    }).expect(200);
    expect(cancelled.body.interviews[1]).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Position re-scoped',
      can: { reschedule: false, cancel: false },
    });
    expect((await myApplication()).interviews.map((i) => i.roundNo)).toEqual([1]);

    const events = await ctx.prisma.outboxEvent.groupBy({
      by: ['eventType'],
      where: { aggregateType: 'interview' },
      _count: { _all: true },
    });
    expect(Object.fromEntries(events.map((e) => [e.eventType, e._count._all]))).toMatchObject({
      'interview.scheduled': 4,
      'interview.reschedule_requested': 1,
      'interview.feedback_added': 2,
      'interview.cancelled': 1,
    });
  });
});
