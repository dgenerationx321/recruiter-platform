import {
  type ApplicationContext,
  applicationCreated,
  consentRequested,
  type Recipient,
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
});
