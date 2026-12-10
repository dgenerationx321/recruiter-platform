/** Who a message goes to: a user in a portal, or just an address for someone without a login. */
export interface Recipient {
  userId: string | null;
  email: string | null;
  /** Candidates only: for a WhatsApp copy of time-sensitive messages. */
  phone?: string | null;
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
  /** For a WhatsApp copy of the candidate's messages, when they want one. */
  candidatePhone?: string | null;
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

/** One interview round, as notifications describe it. */
export interface InterviewContext {
  id: string;
  roundNo: number;
  title: string;
  mode: string;
  status: string;
  start: Date | null;
  location: string | null;
  meetingLink: string | null;
  slotCount: number;
  rescheduleNote: string | null;
}

const MODE_WORD: Record<string, string> = {
  video: 'video call',
  phone: 'phone call',
  in_person: 'in person',
};

/** Times are stored UTC and shown in IST. */
export function istTime(d: Date): string {
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d)} IST`;
}

const where = (i: InterviewContext) =>
  i.mode === 'in_person' && i.location
    ? `At ${i.location}.`
    : i.mode === 'video' && i.meetingLink
      ? `Join here: ${i.meetingLink}`
      : null;

/**
 * FR-CLI-09, FR-CAN-13: a round was set up or moved. The candidate is asked to pick a time or
 * told the time; the panel and our recruiters hear of it in the app.
 */
export function interviewScheduled(
  c: ApplicationContext,
  i: InterviewContext,
  kind: 'proposed' | 'scheduled' | 'rescheduled' | 'slot_picked',
  panel: Recipient[],
): PlannedMessage[] {
  const round = `Round ${i.roundNo}: ${i.title}`;
  const when = i.start ? istTime(i.start) : null;
  const company = c.publicCompany ?? 'the employer';
  const out: PlannedMessage[] = [];
  if (i.status === 'proposed') {
    if (kind !== 'slot_picked') {
      out.push({
        to: c.candidate,
        kind: 'interview.proposed',
        title: `Pick a time for your interview: ${c.jobTitle}`,
        body: `${round}. ${i.slotCount} times offered.`,
        link: '/account/applications',
        email: {
          heading: 'Pick a time for your interview',
          lines: [
            `${company} would like to interview you for ${c.jobTitle} (${round}, ${MODE_WORD[i.mode] ?? i.mode}).`,
            `We have offered ${i.slotCount} times. Choose the one that suits you.`,
          ],
          cta: 'Pick a time',
        },
      });
    }
  } else if (when) {
    const moved = kind === 'rescheduled';
    out.push({
      to: c.candidate,
      kind: 'interview.scheduled',
      title: `${moved ? 'Interview moved' : 'Interview confirmed'}: ${when}`,
      body: `${c.jobTitle} · ${round}`,
      link: '/account/applications',
      email: {
        heading: moved ? 'Your interview has a new time' : 'Your interview is confirmed',
        lines: [
          `${c.jobTitle}${c.publicCompany ? ` at ${c.publicCompany}` : ''}: ${round}.`,
          `When: ${when} (${MODE_WORD[i.mode] ?? i.mode}).`,
          ...[where(i)].filter((l): l is string => l !== null),
          'You can add it to your calendar or ask for another time from your applications page.',
        ],
        cta: 'See the details',
      },
    });
  }
  const team = `${name(c.candidateName)} · ${round}${when ? ` · ${when}` : ''}`;
  const headline =
    kind === 'slot_picked'
      ? 'Interview time picked'
      : kind === 'rescheduled'
        ? 'Interview moved'
        : i.status === 'proposed'
          ? 'Interview times offered'
          : 'Interview scheduled';
  for (const to of panel) {
    out.push({
      to,
      kind: 'interview.scheduled',
      title: `${headline}: ${c.jobTitle}`,
      body: team,
      link: `/interviews/${i.id}`,
      email:
        i.status === 'scheduled' && when
          ? {
              heading: `You are interviewing ${name(c.candidateName)}`,
              lines: [
                `${c.jobTitle}: ${round}.`,
                `When: ${when} (${MODE_WORD[i.mode] ?? i.mode}).`,
                ...[where(i)].filter((l): l is string => l !== null),
                'Record your scorecard once the interview is over.',
              ],
              cta: 'Open the interview',
            }
          : null,
    });
  }
  for (const to of c.recruiters) {
    out.push({
      to,
      kind: 'interview.scheduled',
      title: `${headline}: ${c.jobTitle}`,
      body: team,
      link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
      email: null,
    });
  }
  return out;
}

export function interviewCancelled(
  c: ApplicationContext,
  i: InterviewContext,
  panel: Recipient[],
): PlannedMessage[] {
  const round = `Round ${i.roundNo}: ${i.title}`;
  return [
    {
      to: c.candidate,
      kind: 'interview.cancelled',
      title: `Interview cancelled: ${c.jobTitle}`,
      body: `${round}. Our recruiter will be in touch.`,
      link: '/account/applications',
      email: {
        heading: 'Your interview was cancelled',
        lines: [
          `${round} for ${c.jobTitle} has been called off.`,
          'Our recruiter will be in touch about what happens next.',
        ],
        cta: 'See your applications',
      },
    },
    ...[...panel, ...c.recruiters].map((to) => ({
      to,
      kind: 'interview.cancelled',
      title: `Interview cancelled: ${c.jobTitle}`,
      body: `${name(c.candidateName)} · ${round}`,
      link:
        to.portal === 'client'
          ? `/interviews/${i.id}`
          : `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
      email: null,
    })),
  ];
}

/** FR-CAN-13: the candidate asked for another time; whoever coordinates the round hears. */
export function rescheduleRequested(
  c: ApplicationContext,
  i: InterviewContext,
  coordinators: Recipient[],
): PlannedMessage[] {
  return [...coordinators, ...c.recruiters].map((to) => ({
    to,
    kind: 'interview.reschedule_requested',
    title: `${name(c.candidateName)} asked for another interview time`,
    body: i.rescheduleNote ?? `Round ${i.roundNo}: ${i.title}`,
    link:
      to.portal === 'client'
        ? `/interviews/${i.id}`
        : `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email:
      to.portal === 'internal'
        ? {
            heading: `${name(c.candidateName)} asked for another interview time`,
            lines: [
              `${c.jobTitle} · Round ${i.roundNo}: ${i.title}.`,
              ...(i.rescheduleNote ? [`Their note: “${i.rescheduleNote}”`] : []),
            ],
            cta: 'Reschedule',
          }
        : null,
  }));
}

/** FR-CLI-09: a scorecard came in; our recruiters see it in the pipeline. */
export function feedbackAdded(
  c: ApplicationContext,
  i: InterviewContext,
  by: string | null,
  recommendation: string,
): PlannedMessage[] {
  const word = recommendation.replace('_', ' ');
  return c.recruiters.map((to) => ({
    to,
    kind: 'interview.feedback_added',
    title: `Interview feedback for ${name(c.candidateName)}: ${word}`,
    body: `${c.jobTitle} · Round ${i.roundNo}${by ? ` · by ${by}` : ''}`,
    link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
}

const lakhs = (paise: number) =>
  `₹${(paise / 10_000_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} lakh`;
const day = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${iso}T00:00:00.000Z`));

export interface OfferContext {
  status: string;
  offeredCtcPaise: number;
  expectedJoiningDate: string | null;
}

/** FR-REC-17: an offer was made. The candidate hears the good news; our team and the client too. */
export function offerMade(
  c: ApplicationContext,
  o: OfferContext,
  clients: Recipient[],
): PlannedMessage[] {
  const company = c.publicCompany ?? 'The employer';
  return [
    {
      to: c.candidate,
      kind: 'offer.made',
      title: `Offer received: ${c.jobTitle}`,
      body: `${lakhs(o.offeredCtcPaise)} a year${o.expectedJoiningDate ? `, joining ${day(o.expectedJoiningDate)}` : ''}`,
      link: '/account/applications',
      email: {
        heading: 'Congratulations, you have an offer',
        lines: [
          `${company} has made you an offer for ${c.jobTitle}: ${lakhs(o.offeredCtcPaise)} a year.`,
          ...(o.expectedJoiningDate
            ? [`The expected joining date is ${day(o.expectedJoiningDate)}.`]
            : []),
          'Our recruiter will call you to talk it through.',
        ],
        cta: 'See your application',
      },
    },
    ...[...c.recruiters, ...clients].map((to) => ({
      to,
      kind: 'offer.made',
      title: `Offer made to ${name(c.candidateName)}`,
      body: `${c.jobTitle} · ${lakhs(o.offeredCtcPaise)}`,
      link:
        to.portal === 'client'
          ? `/jobs/${c.jobId}/candidates`
          : `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
      email: null,
    })),
  ];
}

const OFFER_WORD: Record<string, string> = {
  accepted: 'accepted the offer',
  declined: 'declined the offer',
  revoked: 'offer was withdrawn',
  updated: 'offer was updated',
};

/** The candidate's answer or a change; the people working the hire hear of it in the app. */
export function offerUpdated(
  c: ApplicationContext,
  status: string,
  people: Recipient[],
): PlannedMessage[] {
  const out: PlannedMessage[] = [...c.recruiters, ...people].map((to) => ({
    to,
    kind: 'offer.updated',
    title: `${name(c.candidateName)}: ${OFFER_WORD[status] ?? 'offer updated'}`,
    body: c.jobTitle,
    link:
      to.portal === 'client'
        ? `/jobs/${c.jobId}/candidates`
        : `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
  return out;
}

/** Joined (the guarantee starts) or did not join. Our team and the client both need to know. */
export function joiningRecorded(
  c: ApplicationContext,
  joined: { status: string; joinedOn: string | null; guaranteeEndsOn: string | null },
  people: Recipient[],
): PlannedMessage[] {
  const didJoin = joined.status === 'joined';
  const out: PlannedMessage[] = [...c.recruiters, ...people].map((to) => ({
    to,
    kind: 'joining.recorded',
    title: didJoin
      ? `${name(c.candidateName)} joined${joined.joinedOn ? ` on ${day(joined.joinedOn)}` : ''}`
      : `${name(c.candidateName)} did not join`,
    body:
      didJoin && joined.guaranteeEndsOn
        ? `${c.jobTitle} · guarantee until ${day(joined.guaranteeEndsOn)}`
        : c.jobTitle,
    link:
      to.portal === 'client'
        ? `/jobs/${c.jobId}/candidates`
        : `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
  if (didJoin) {
    out.push({
      to: c.candidate,
      kind: 'joining.recorded',
      title: `Welcome aboard: ${c.jobTitle}`,
      body: 'All the best in your new role.',
      link: '/account/applications',
      email: null,
    });
  }
  return out;
}

/** A hire left; inside the guarantee our team owes a replacement. */
export function joiningExited(
  c: ApplicationContext,
  replacementDue: boolean,
  people: Recipient[],
): PlannedMessage[] {
  return [...c.recruiters, ...people].map((to) => ({
    to,
    kind: 'joining.exited',
    title: replacementDue
      ? `Replacement due: ${name(c.candidateName)} left ${c.clientName}`
      : `${name(c.candidateName)} left ${c.clientName}`,
    body: c.jobTitle,
    link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email:
      replacementDue && to.portal === 'internal'
        ? {
            heading: `A replacement is due for ${c.jobTitle}`,
            lines: [
              `${name(c.candidateName)} has left ${c.clientName} within the replacement guarantee.`,
              'Start sourcing a replacement for this role.',
            ],
            cta: 'Open the job',
          }
        : null,
  }));
}

/** FR-CAN-14: a new post in a conversation reaches the other side. */
export function conversationPosted(
  c: ApplicationContext,
  post: { fromCandidate: boolean; author: string | null; preview: string },
  team: Recipient[],
): PlannedMessage[] {
  const preview = post.preview.length > 140 ? `${post.preview.slice(0, 137)}…` : post.preview;
  if (post.fromCandidate) {
    return team.map((to) => ({
      to,
      kind: 'conversation.posted',
      title: `${name(c.candidateName)} wrote about ${c.jobTitle}`,
      body: preview || 'Sent a file',
      link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
      email: null,
    }));
  }
  return [
    {
      to: c.candidate,
      kind: 'conversation.posted',
      title: `New message from ${post.author ?? 'your recruiter'}`,
      body: `${c.jobTitle}: ${preview || 'Sent you a file'}`,
      link: `/account/messages?application=${c.applicationId}`,
      email: {
        heading: `${post.author ?? 'Your recruiter'} sent you a message`,
        lines: [`About ${c.jobTitle}:`, preview || 'They sent you a file.'],
        cta: 'Read and reply',
      },
    },
  ];
}

/** FR-CAN-10: new jobs for a saved search. */
export function jobAlertDigest(
  to: Recipient,
  alert: { label: string; searchPath: string },
  jobs: { title: string; slug: string; places: string[] }[],
): PlannedMessage {
  const lines = jobs.map(
    (j) => `• ${j.title}${j.places.length ? ` (${j.places.join(', ')})` : ''}`,
  );
  return {
    to,
    kind: 'job.alert',
    title: `${jobs.length} new job${jobs.length === 1 ? '' : 's'} for "${alert.label}"`,
    body: jobs
      .slice(0, 3)
      .map((j) => j.title)
      .join(', '),
    link: alert.searchPath,
    email: {
      heading: `New jobs for "${alert.label}"`,
      lines: [
        ...lines,
        'You get these because you saved this search. Manage alerts in your account.',
      ],
      cta: 'See the jobs',
    },
  };
}

/** FR-REC-15: a task fell due, or someone gave you one. */
export function taskMessage(
  to: Recipient,
  task: { title: string; dueAt: Date; link: string | null },
  kind: 'task.due' | 'task.assigned',
  by: string | null,
): PlannedMessage {
  const when = istTime(task.dueAt);
  return {
    to,
    kind,
    title:
      kind === 'task.due' ? `Due now: ${task.title}` : `${by ?? 'A colleague'} gave you a task`,
    body: kind === 'task.due' ? when : `${task.title} · due ${when}`,
    link: task.link ?? '/tasks',
    email:
      kind === 'task.due'
        ? {
            heading: `Reminder: ${task.title}`,
            lines: [`It was due ${when}.`],
            cta: 'Open your tasks',
          }
        : null,
  };
}

/** FR-REC-15: the day-before reminder for a scheduled interview. */
export function interviewReminder(
  c: ApplicationContext,
  i: InterviewContext,
  panel: Recipient[],
): PlannedMessage[] {
  if (!i.start) return [];
  const when = istTime(i.start);
  const round = `Round ${i.roundNo}: ${i.title}`;
  return [
    {
      to: c.candidate,
      kind: 'interview.reminder',
      title: `Reminder: interview ${when}`,
      body: `${c.jobTitle} · ${round}`,
      link: '/account/applications',
      email: {
        heading: 'Your interview is coming up',
        lines: [
          `${c.jobTitle}: ${round}.`,
          `When: ${when}.`,
          ...[where(i)].filter((l): l is string => l !== null),
          'All the best!',
        ],
        cta: 'See the details',
      },
    },
    ...panel.map((to) => ({
      to,
      kind: 'interview.reminder',
      title: `Tomorrow: interview with ${name(c.candidateName)}`,
      body: `${c.jobTitle} · ${when}`,
      link: `/interviews/${i.id}`,
      email: null,
    })),
    ...c.recruiters.map((to) => ({
      to,
      kind: 'interview.reminder',
      title: `Interview coming up: ${name(c.candidateName)}`,
      body: `${c.jobTitle} · ${when}`,
      link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
      email: null,
    })),
  ];
}

/** FR-PLT-06, FR-CLI-11: a comment that mentions people or was shared across the client line. */
export function commentPosted(
  comment: { author: string | null; body: string; subjectLabel: string },
  mentioned: Recipient[],
  watchers: Recipient[],
  links: { internal: string; client: string },
): PlannedMessage[] {
  const preview = comment.body.length > 140 ? `${comment.body.slice(0, 137)}…` : comment.body;
  const link = (to: Recipient) => (to.portal === 'client' ? links.client : links.internal);
  return [
    ...mentioned.map((to) => ({
      to,
      kind: 'comment.mention',
      title: `${comment.author ?? 'Someone'} mentioned you on ${comment.subjectLabel}`,
      body: preview,
      link: link(to),
      email: {
        heading: `${comment.author ?? 'Someone'} mentioned you`,
        lines: [`On ${comment.subjectLabel}:`, preview],
        cta: 'Open the comment',
      },
    })),
    ...watchers.map((to) => ({
      to,
      kind: 'comment.posted',
      title: `${comment.author ?? 'Someone'} commented on ${comment.subjectLabel}`,
      body: preview,
      link: link(to),
      email: null,
    })),
  ];
}

/** FR-ADM-09: an issued invoice is overdue; the client's admins and our finance team hear. */
export function invoiceOverdue(
  inv: {
    id: string;
    invoiceNo: string | null;
    clientName: string;
    daysLate: number;
    balance: string;
  },
  client: Recipient[],
  finance: Recipient[],
): PlannedMessage[] {
  const no = inv.invoiceNo ?? 'An invoice';
  const late = `${inv.daysLate} day${inv.daysLate === 1 ? '' : 's'} overdue`;
  return [
    ...client.map((to) => ({
      to,
      kind: 'invoice.overdue',
      title: `Invoice ${no} is ${late}`,
      body: `${inv.balance} is still due.`,
      link: `/invoices/${inv.id}`,
      email: {
        heading: `Invoice ${no} is ${late}`,
        lines: [
          `${inv.balance} is still due on invoice ${no}.`,
          'If you have already paid, please share the payment reference so we can match it.',
        ],
        cta: 'View the invoice',
      },
    })),
    ...finance.map((to) => ({
      to,
      kind: 'invoice.overdue',
      title: `${no} for ${inv.clientName} is ${late}`,
      body: `${inv.balance} outstanding.`,
      link: `/admin/invoices/${inv.id}`,
      email: null,
    })),
  ];
}

/** v2 pre-screen: the candidate gets the chat link (`path` holds the secret token). */
export function preScreenSent(c: ApplicationContext, path: string): PlannedMessage[] {
  const role = c.publicCompany ? `${c.jobTitle} at ${c.publicCompany}` : c.jobTitle;
  return [
    {
      to: c.candidate,
      kind: 'prescreen.sent',
      title: `A few quick questions about ${role}`,
      body: 'Answer them in a short chat; it takes about two minutes.',
      link: path,
      email: {
        heading: `A few quick questions about ${role}`,
        lines: [
          'Our recruiter would like to know a little more before calling you.',
          'Answer in a short chat: about two minutes, no sign-in needed. The link works for 7 days.',
        ],
        cta: 'Start the chat',
      },
    },
  ];
}

/** The candidate finished the chat: the recruiters hear about it, with any knockout miss. */
export function preScreenCompleted(
  c: ApplicationContext,
  team: Recipient[],
  knockoutFailed: boolean,
): PlannedMessage[] {
  return team.map((to) => ({
    to,
    kind: 'prescreen.completed',
    title: `${name(c.candidateName)} answered the pre-screen for ${c.jobTitle}`,
    body: knockoutFailed
      ? 'One or more must-have answers did not match.'
      : 'All must-have answers matched.',
    link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
}

/** Voice interview: the candidate gets the recording link (`path` holds the secret token). */
export function voiceSent(c: ApplicationContext, path: string): PlannedMessage[] {
  const role = c.publicCompany ? `${c.jobTitle} at ${c.publicCompany}` : c.jobTitle;
  return [
    {
      to: c.candidate,
      kind: 'voice.sent',
      title: `Record a few answers for ${role}`,
      body: 'A short voice interview: answer each question out loud, in your own time.',
      link: path,
      email: {
        heading: `A short voice interview for ${role}`,
        lines: [
          'Our recruiter would like to hear from you before the next step.',
          'Open the link on a phone or computer with a microphone, and record an answer to each question. You can listen and record again before sending. The link works for 7 days.',
        ],
        cta: 'Start recording',
      },
    },
  ];
}

/** The candidate finished the voice interview: the recruiters hear about it. */
export function voiceCompleted(c: ApplicationContext, team: Recipient[]): PlannedMessage[] {
  return team.map((to) => ({
    to,
    kind: 'voice.completed',
    title: `${name(c.candidateName)} recorded the voice interview for ${c.jobTitle}`,
    body: 'Listen to the answers and read the AI notes in the pipeline.',
    link: `/jobs/${c.jobId}/pipeline?open=${c.applicationId}`,
    email: null,
  }));
}

/**
 * Candidate messages worth a WhatsApp copy (docs/lld-api.md §11.7): they ask for an answer or
 * fix a time. Everything else stays email and in-app.
 */
export const WHATSAPP_KINDS = new Set([
  'interview.reminder',
  'consent.requested',
  'interview.proposed',
  'interview.scheduled',
  'interview.cancelled',
  'offer.made',
  'prescreen.sent',
  'voice.sent',
]);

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

/** What one client's daily digest covers (FR-CLI-14). */
export interface ClientDigest {
  /** Jobs with profiles waiting for the client's decision, most waiting first. */
  waiting: { jobId: string; title: string; count: number; oldestDays: number }[];
  /** Interviews on the client's calendar today (IST). */
  interviewsToday: number;
  /** Per panelist: rounds that ended without their scorecard. */
  scorecardsOwed: Map<string, { interviewId: string; label: string }[]>;
}

/** Hiring hour in IST from which the digest may go out. */
export const CLIENT_DIGEST_HOUR = 9;

/**
 * FR-CLI-14: one morning email per client user with what needs them: profiles to review (for
 * people who decide), today's interviews, and their own scorecards still owed. Nothing to say,
 * no message.
 */
export function clientDigest(
  d: ClientDigest,
  deciders: Recipient[],
  panelists: Recipient[],
): PlannedMessage[] {
  const waitingTotal = d.waiting.reduce((n, j) => n + j.count, 0);
  const people = new Map<string, { to: Recipient; decides: boolean }>();
  for (const to of deciders) if (to.userId) people.set(to.userId, { to, decides: true });
  for (const to of panelists) {
    if (to.userId && !people.has(to.userId)) people.set(to.userId, { to, decides: false });
  }
  const out: PlannedMessage[] = [];
  for (const [userId, { to, decides }] of people) {
    const owed = d.scorecardsOwed.get(userId) ?? [];
    const lines: string[] = [];
    if (decides && waitingTotal > 0) {
      lines.push(
        `${waitingTotal} profile${waitingTotal === 1 ? '' : 's'} waiting for your review:`,
        ...d.waiting
          .slice(0, 8)
          .map(
            (j) =>
              `• ${j.title}: ${j.count}${j.oldestDays > 0 ? `, oldest ${j.oldestDays} day${j.oldestDays === 1 ? '' : 's'}` : ', new today'}`,
          ),
      );
      if (d.waiting.length > 8) lines.push(`…and ${d.waiting.length - 8} more jobs.`);
    }
    if (decides && d.interviewsToday > 0) {
      lines.push(
        `${d.interviewsToday} interview${d.interviewsToday === 1 ? '' : 's'} on your calendar today.`,
      );
    }
    if (owed.length > 0) {
      lines.push(
        `Scorecards still to send: ${owed
          .slice(0, 5)
          .map((o) => o.label)
          .join('; ')}.`,
      );
    }
    if (lines.length === 0) continue;
    const parts = [
      decides && waitingTotal > 0 ? `${waitingTotal} to review` : null,
      decides && d.interviewsToday > 0 ? `${d.interviewsToday} interviews today` : null,
      owed.length > 0 ? `${owed.length} scorecard${owed.length === 1 ? '' : 's'} owed` : null,
    ].filter((x): x is string => x !== null);
    const first = decides ? d.waiting[0] : undefined;
    out.push({
      to,
      kind: 'client.digest',
      title: `Your day: ${parts.join(', ')}`,
      body: decides && waitingTotal > 0 ? 'Profiles are waiting for your decision.' : null,
      link:
        owed.length > 0 && !(decides && waitingTotal > 0)
          ? `/interviews/${owed[0]!.interviewId}`
          : first
            ? `/jobs/${first.jobId}/candidates`
            : '/interviews',
      email: {
        heading: 'Your hiring update for today',
        lines: [...lines, 'You get this each morning there is something waiting for you.'],
        cta: decides && waitingTotal > 0 ? 'Review profiles' : 'Open your interviews',
      },
    });
  }
  return out;
}
