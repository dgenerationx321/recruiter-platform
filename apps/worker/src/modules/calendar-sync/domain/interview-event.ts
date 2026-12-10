import type { CalendarEventInput } from '@recruit/server-core';

const MODE: Record<string, string> = {
  video: 'Video call',
  phone: 'Phone call',
  in_person: 'In person',
};

export interface InterviewForCalendar {
  roundNo: number;
  title: string;
  mode: string;
  start: Date;
  end: Date;
  meetingLink: string | null;
  location: string | null;
  notes: string | null;
  candidateName: string | null;
  jobTitle: string;
}

/** What goes on a panelist's calendar: who, which job, how to join. No contact details. */
export function interviewEvent(i: InterviewForCalendar): CalendarEventInput {
  const who = i.candidateName ?? 'Candidate';
  return {
    title: `Interview: ${who} – ${i.jobTitle} (round ${i.roundNo})`,
    description: [
      `${i.title} · ${MODE[i.mode] ?? i.mode}`,
      i.meetingLink ? `Join: ${i.meetingLink}` : null,
      i.location ? `Where: ${i.location}` : null,
      i.notes ? `Notes: ${i.notes}` : null,
      'Scheduled in TalentBridge. Changes there update this event.',
    ]
      .filter(Boolean)
      .join('\n'),
    start: i.start,
    end: i.end,
    location: i.meetingLink ?? i.location,
    timeZone: 'Asia/Kolkata',
  };
}
