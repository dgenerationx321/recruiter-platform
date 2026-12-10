import { interviewEvent } from './interview-event';

describe('interviewEvent', () => {
  it('names the candidate, job and round, and how to join', () => {
    const e = interviewEvent({
      roundNo: 2,
      title: 'Technical round',
      mode: 'video',
      start: new Date('2026-12-20T05:30:00Z'),
      end: new Date('2026-12-20T06:30:00Z'),
      meetingLink: 'https://meet.example.com/x',
      location: null,
      notes: null,
      candidateName: 'Asha Rao',
      jobTitle: 'Backend Engineer',
    });
    expect(e.title).toBe('Interview: Asha Rao – Backend Engineer (round 2)');
    expect(e.description).toContain('Technical round · Video call');
    expect(e.description).toContain('Join: https://meet.example.com/x');
    expect(e.location).toBe('https://meet.example.com/x');
  });
});
