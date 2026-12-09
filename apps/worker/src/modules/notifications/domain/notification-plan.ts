/** Who a message goes to: a user in a portal, or just an address for someone without a login. */
export interface Recipient {
  userId: string | null;
  email: string | null;
  fullName: string | null;
  portal: 'candidate' | 'client' | 'internal';
}

/** One message to one recipient: in-app (when they have an account) and, if set, an email. */
export interface PlannedMessage {
  to: Recipient;
  kind: string;
  title: string;
  body: string | null;
  /** A path in the recipient's portal. */
  link: string;
  email: { heading: string; lines: string[]; cta: string } | null;
}

export interface ApplicationContext {
  applicationId: string;
  jobId: string;
  jobTitle: string;
  clientName: string;
  /** What the candidate may see: the client's name, or null for a confidential job. */
  publicCompany: string | null;
  source: string;
  candidateName: string | null;
  candidate: Recipient;
  recruiters: Recipient[];
}

const name = (n: string | null) => n ?? 'A candidate';

/** FR-PLT-02: a new application. The candidate gets a receipt; the job's recruiters a heads-up. */
export function applicationCreated(c: ApplicationContext): PlannedMessage[] {
  const out: PlannedMessage[] = c.recruiters.map((to) => ({
    to,
    kind: 'application.created',
    title: `${c.source === 'applied' ? 'New applicant' : 'Added'}: ${name(c.candidateName)}`,
    body: `${c.jobTitle} · ${c.clientName}`,
    link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
  if (c.source === 'applied') {
    out.push({
      to: c.candidate,
      kind: 'application.created',
      title: `Application sent: ${c.jobTitle}`,
      body: 'A recruiter reviews your profile next.',
      link: '/account/applications',
      email: {
        heading: 'We have your application',
        lines: [
          `Thanks for applying for ${c.jobTitle}${c.publicCompany ? ` at ${c.publicCompany}` : ''}.`,
          'A recruiter reviews your profile next. You can follow every step on your applications page.',
        ],
        cta: 'Track your application',
      },
    });
  }
  return out;
}

/** FR-CAN-08: ask the candidate to approve sharing; the consent names the real client. */
export function consentRequested(c: ApplicationContext): PlannedMessage[] {
  return [
    {
      to: c.candidate,
      kind: 'consent.requested',
      title: `Can we share your profile with ${c.clientName}?`,
      body: `For the ${c.jobTitle} role. Your answer is needed.`,
      link: '/account/applications',
      email: {
        heading: `Can we share your profile with ${c.clientName}?`,
        lines: [
          `Our recruiter would like to put you forward for ${c.jobTitle} at ${c.clientName}.`,
          'Your phone number and email stay hidden until they shortlist you. Nothing is shared until you say yes.',
        ],
        cta: 'Review and answer',
      },
    },
  ];
}

export function consentResponded(
  c: ApplicationContext,
  requester: Recipient | null,
  accepted: boolean,
): PlannedMessage[] {
  if (!requester) return [];
  return [
    {
      to: requester,
      kind: 'consent.responded',
      title: `${name(c.candidateName)} ${accepted ? 'approved' : 'declined'} sharing with ${c.clientName}`,
      body: c.jobTitle,
      link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
      email: null,
    },
  ];
}

/** FR-REC-13: the client hears of a new profile; the candidate that it was shared. */
export function submissionCreated(c: ApplicationContext, clients: Recipient[]): PlannedMessage[] {
  return [
    ...clients.map((to) => ({
      to,
      kind: 'submission.created',
      title: `New candidate for ${c.jobTitle}`,
      body: name(c.candidateName),
      link: `/jobs/${c.jobId}/candidates`,
      email: {
        heading: `A new candidate for ${c.jobTitle}`,
        lines: [
          `We have sent ${name(c.candidateName)} for your ${c.jobTitle} role. They passed our screening and agreed to share their profile with you.`,
          'Review the profile and shortlist, hold or pass.',
        ],
        cta: 'Review the candidate',
      },
    })),
    {
      to: c.candidate,
      kind: 'submission.created',
      title: `Your profile was shared with ${c.clientName}`,
      body: c.jobTitle,
      link: '/account/applications',
      email: {
        heading: 'Your profile is with the employer',
        lines: [
          `We have shared your profile with ${c.clientName} for ${c.jobTitle}.`,
          'We will tell you as soon as they decide.',
        ],
        cta: 'See your applications',
      },
    },
  ];
}

const DECISION_WORD: Record<string, string> = {
  shortlisted: 'shortlisted',
  rejected: 'rejected',
  on_hold: 'put on hold',
  info_requested: 'asked about',
};

/** FR-CLI-07: our team hears every decision; the candidate only good news, at once. */
export function submissionDecided(
  c: ApplicationContext,
  status: string,
  team: Recipient[],
): PlannedMessage[] {
  const out: PlannedMessage[] = team.map((to) => ({
    to,
    kind: 'submission.decided',
    title: `${c.clientName} ${DECISION_WORD[status] ?? 'updated'} ${name(c.candidateName)}`,
    body: c.jobTitle,
    link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
  // Rejections reach the candidate later, through the tracker's notice delay.
  if (status === 'shortlisted') {
    out.push({
      to: c.candidate,
      kind: 'submission.decided',
      title: `Good news: ${c.clientName} shortlisted you`,
      body: c.jobTitle,
      link: '/account/applications',
      email: {
        heading: 'You have been shortlisted',
        lines: [
          `${c.clientName} shortlisted you for ${c.jobTitle}.`,
          'Our recruiter will be in touch about next steps.',
        ],
        cta: 'See your application',
      },
    });
  }
  return out;
}

/** One message per user (a person can be both recruiter and submitter). */
export function uniqueRecipients(messages: PlannedMessage[]): PlannedMessage[] {
  const seen = new Set<string>();
  return messages.filter((m) => {
    const key = m.to.userId ?? `email:${m.to.email ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
