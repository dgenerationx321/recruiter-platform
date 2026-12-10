import {
  calendarIcs,
  InterviewFeedbackRequestSchema,
  interviewIcs,
  ScheduleInterviewRequestSchema,
} from './interviews';

const slot = (start: string, minutes: number) => ({
  start,
  end: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
});

describe('ScheduleInterviewRequestSchema', () => {
  const valid = {
    title: 'Technical round',
    mode: 'video',
    slots: [slot('2026-12-20T05:30:00.000Z', 60)],
  };

  it('fills defaults and turns empty text into null', () => {
    const parsed = ScheduleInterviewRequestSchema.parse({ ...valid, meetingLink: '', notes: '' });
    expect(parsed).toMatchObject({ meetingLink: null, notes: null, interviewerIds: [] });
  });

  it('needs an address in person, sensible lengths and distinct slots', () => {
    expect(ScheduleInterviewRequestSchema.safeParse({ ...valid, mode: 'in_person' }).success).toBe(
      false,
    );
    expect(
      ScheduleInterviewRequestSchema.safeParse({
        ...valid,
        slots: [slot('2026-12-20T05:30:00.000Z', 5)],
      }).success,
    ).toBe(false);
    expect(
      ScheduleInterviewRequestSchema.safeParse({
        ...valid,
        slots: [slot('2026-12-20T05:30:00.000Z', 60), slot('2026-12-20T05:30:00.000Z', 30)],
      }).success,
    ).toBe(false);
    expect(
      ScheduleInterviewRequestSchema.safeParse({ ...valid, meetingLink: 'javascript:alert(1)' })
        .success,
    ).toBe(false);
  });
});

describe('InterviewFeedbackRequestSchema', () => {
  it('takes a 1–5 rating and a recommendation', () => {
    expect(
      InterviewFeedbackRequestSchema.safeParse({ rating: 4, recommendation: 'yes' }).success,
    ).toBe(true);
    expect(
      InterviewFeedbackRequestSchema.safeParse({ rating: 6, recommendation: 'yes' }).success,
    ).toBe(false);
  });
});

describe('interviewIcs', () => {
  it('writes a UTC event and escapes text', () => {
    const ics = interviewIcs({
      uid: 'abc',
      title: 'Interview: Backend, Round 1',
      start: '2026-12-20T05:30:00.000Z',
      end: '2026-12-20T06:30:00.000Z',
      location: 'MG Road; Floor 3',
      now: new Date('2026-12-12T00:00:00.000Z'),
    });
    expect(ics).toContain('DTSTART:20261220T053000Z');
    expect(ics).toContain('DTEND:20261220T063000Z');
    expect(ics).toContain('SUMMARY:Interview: Backend\\, Round 1');
    expect(ics).toContain('LOCATION:MG Road\\; Floor 3');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

describe('calendarIcs', () => {
  it('builds one calendar with confirmed and cancelled rounds, folding long lines', () => {
    const ics = calendarIcs(
      'Interviews',
      [
        {
          uid: 'a',
          title:
            'Interview: Priya Sharma for Senior Data Engineer, round 2 (video call with the panel)',
          start: '2026-12-20T05:30:00.000Z',
          end: '2026-12-20T06:30:00.000Z',
          sequence: 3,
        },
        {
          uid: 'b',
          title: 'साक्षात्कार',
          start: '2026-12-21T05:30:00.000Z',
          end: '2026-12-21T06:00:00.000Z',
          cancelled: true,
        },
      ],
      new Date('2026-12-15T00:00:00.000Z'),
    );
    expect(ics).toContain('X-WR-CALNAME:Interviews');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('SEQUENCE:3');
    expect(ics).toContain('STATUS:CANCELLED');
    const lines = ics.split('\r\n');
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(lines.some((l) => l.startsWith(' '))).toBe(true);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('(video call with the panel)');
  });
});
