import {
  type ApplicationContext,
  applicationCreated,
  clientDigest,
  consentRequested,
  type InterviewContext,
  interviewScheduled,
  istTime,
  joiningExited,
  joiningRecorded,
  offerMade,
  type Recipient,
  rescheduleRequested,
  submissionCreated,
  submissionDecided,
  uniqueRecipients,
} from './notification-plan';

const recruiter: Recipient = {
  userId: 'R1',
  email: 'r@x.in',
  fullName: 'Rohan',
  portal: 'internal',
};
const ctx: ApplicationContext = {
  applicationId: 'A1',
  jobId: 'J1',
  jobTitle: 'Backend Engineer',
  clientName: 'Acme Bank',
  publicCompany: null,
  source: 'applied',
  candidateName: 'Asha Rao',
  candidate: { userId: 'C1', email: 'asha@x.in', fullName: 'Asha Rao', portal: 'candidate' },
  recruiters: [recruiter],
};

describe('notification plan', () => {
  it('sends the applicant a receipt and the recruiters a link to the card', () => {
    const msgs = applicationCreated(ctx);
    expect(msgs.map((m) => [m.to.userId, m.link, Boolean(m.email)])).toEqual([
      ['R1', '/jobs/J1/pipeline?open=A1', false],
      ['C1', '/account/applications', true],
    ]);
    // A confidential job's client is not named in the receipt.
    expect(JSON.stringify(msgs[1]?.email)).not.toContain('Acme Bank');
    // Sourced candidates did not apply: no receipt.
    expect(applicationCreated({ ...ctx, source: 'sourced' })).toHaveLength(1);
  });

  it('names the real client when asking for consent', () => {
    const [m] = consentRequested(ctx);
    expect(m?.title).toBe('Can we share your profile with Acme Bank?');
    expect(m?.email?.cta).toBe('Review and answer');
  });

  it('tells the client and the candidate about a submission', () => {
    const client: Recipient = {
      userId: 'K1',
      email: 'k@acme.in',
      fullName: null,
      portal: 'client',
    };
    expect(submissionCreated(ctx, [client]).map((m) => [m.to.portal, m.link])).toEqual([
      ['client', '/jobs/J1/candidates'],
      ['candidate', '/account/applications'],
    ]);
  });

  it('tells the candidate only good news at once', () => {
    expect(submissionDecided(ctx, 'rejected', [recruiter]).map((m) => m.to.userId)).toEqual(['R1']);
    expect(submissionDecided(ctx, 'shortlisted', [recruiter]).map((m) => m.to.userId)).toEqual([
      'R1',
      'C1',
    ]);
  });

  it('notifies each person once', () => {
    expect(
      uniqueRecipients(submissionDecided(ctx, 'on_hold', [recruiter, recruiter])),
    ).toHaveLength(1);
  });

  describe('interviews', () => {
    const iv: InterviewContext = {
      id: 'I1',
      roundNo: 1,
      title: 'Technical',
      mode: 'video',
      status: 'scheduled',
      start: new Date('2026-12-20T05:30:00.000Z'),
      location: null,
      meetingLink: 'https://meet.example.com/x',
      slotCount: 0,
      rescheduleNote: null,
    };
    const panel: Recipient = {
      userId: 'P1',
      email: 'p@acme.in',
      fullName: 'Divya',
      portal: 'client',
    };

    it('shows times in IST', () => {
      expect(istTime(new Date('2026-12-20T05:30:00.000Z'))).toMatch(/11:00\s?am IST$/i);
    });

    it('confirms the time to the candidate and tells the panel and recruiters', () => {
      const msgs = interviewScheduled(ctx, iv, 'scheduled', [panel]);
      expect(msgs.map((m) => [m.to.userId, m.link])).toEqual([
        ['C1', '/account/applications'],
        ['P1', '/interviews/I1'],
        ['R1', '/jobs/J1/pipeline?open=A1'],
      ]);
      expect(msgs[0]?.email?.lines.join(' ')).toContain('https://meet.example.com/x');
      // A confidential job's client stays unnamed to the candidate.
      expect(JSON.stringify(msgs[0])).not.toContain('Acme Bank');
    });

    it('asks the candidate to pick when times are offered, and not again once picked', () => {
      const proposed = { ...iv, status: 'proposed', start: null, slotCount: 3 };
      expect(interviewScheduled(ctx, proposed, 'proposed', [])[0]?.title).toMatch(/Pick a time/);
      const picked = interviewScheduled(ctx, iv, 'slot_picked', []);
      expect(picked[0]?.title).toMatch(/confirmed/);
    });

    it('routes a reschedule request to the coordinator and recruiters', () => {
      const msgs = rescheduleRequested(ctx, { ...iv, rescheduleNote: 'Mornings please' }, [panel]);
      expect(msgs.map((m) => m.to.userId)).toEqual(['P1', 'R1']);
      expect(msgs[0]?.body).toBe('Mornings please');
      expect(msgs[1]?.email).not.toBeNull();
    });
  });

  describe('offers and joining', () => {
    const client: Recipient = {
      userId: 'K1',
      email: 'hr@acme.in',
      fullName: 'Amit',
      portal: 'client',
    };

    it('tells the candidate the terms without naming a confidential client', () => {
      const msgs = offerMade(
        ctx,
        { status: 'made', offeredCtcPaise: 245_000_000, expectedJoiningDate: '2027-01-04' },
        [client],
      );
      expect(msgs.map((m) => m.to.userId)).toEqual(['C1', 'R1', 'K1']);
      expect(msgs[0]?.body).toBe('₹24.5 lakh a year, joining 4 Jan 2027');
      expect(JSON.stringify(msgs[0])).not.toContain('Acme Bank');
      expect(msgs[2]?.link).toBe('/jobs/J1/candidates');
    });

    it('announces a joining with the guarantee date, and flags a replacement on exit', () => {
      const joined = joiningRecorded(
        ctx,
        { status: 'joined', joinedOn: '2027-01-04', guaranteeEndsOn: '2027-04-04' },
        [client],
      );
      expect(joined[0]?.body).toContain('guarantee until 4 Apr 2027');
      expect(joined.at(-1)?.to.userId).toBe('C1');
      const left = joiningExited(ctx, true, []);
      expect(left[0]?.title).toMatch(/^Replacement due/);
      expect(left[0]?.email).not.toBeNull();
    });
  });

  describe('client digest', () => {
    const hm: Recipient = { userId: 'H1', email: 'h@x.in', fullName: 'Priya', portal: 'client' };
    const panel: Recipient = { userId: 'P1', email: 'p@x.in', fullName: 'Arjun', portal: 'client' };

    it('tells deciders what waits and panelists only their own scorecards', () => {
      const out = clientDigest(
        {
          waiting: [{ jobId: 'J1', title: 'Backend Engineer', count: 3, oldestDays: 2 }],
          interviewsToday: 1,
          scorecardsOwed: new Map([['P1', [{ interviewId: 'I1', label: 'Asha Rao, round 1' }]]]),
        },
        [hm],
        [panel],
      );
      expect(out.map((m) => [m.to.userId, m.title, m.link])).toEqual([
        ['H1', 'Your day: 3 to review, 1 interviews today', '/jobs/J1/candidates'],
        ['P1', 'Your day: 1 scorecard owed', '/interviews/I1'],
      ]);
      expect(out[0]?.email?.lines).toContain('• Backend Engineer: 3, oldest 2 days');
    });

    it('sends nothing when nothing waits', () => {
      expect(
        clientDigest({ waiting: [], interviewsToday: 0, scorecardsOwed: new Map() }, [hm], []),
      ).toEqual([]);
    });
  });
});
