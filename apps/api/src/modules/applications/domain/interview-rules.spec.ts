import { decideWorkflow } from './stage-machine';
import {
  canScheduleRound,
  interviewMoves,
  slotsProblem,
  storedSlots,
  timesFrom,
} from './interview-rules';

const now = new Date('2026-12-12T06:00:00.000Z');
const later = new Date('2026-12-13T06:00:00.000Z');
const earlier = new Date('2026-12-11T06:00:00.000Z');

describe('canScheduleRound', () => {
  it('needs the client to have shortlisted an active application', () => {
    expect(
      canScheduleRound({
        stage: 'client_shortlisted',
        status: 'active',
        clientStatus: 'shortlisted',
      }),
    ).toBe(true);
    expect(
      canScheduleRound({ stage: 'interview', status: 'active', clientStatus: 'shortlisted' }),
    ).toBe(true);
    expect(
      canScheduleRound({ stage: 'submitted', status: 'active', clientStatus: 'pending' }),
    ).toBe(false);
    expect(
      canScheduleRound({ stage: 'interview', status: 'on_hold', clientStatus: 'shortlisted' }),
    ).toBe(false);
    expect(
      canScheduleRound({ stage: 'interview', status: 'active', clientStatus: 'rejected' }),
    ).toBe(false);
  });

  it('the first round may move a shortlisted application to Interview, and only from there', () => {
    expect(decideWorkflow({ stage: 'client_shortlisted', status: 'active' }, 'interview').ok).toBe(
      true,
    );
    expect(decideWorkflow({ stage: 'submitted', status: 'active' }, 'interview').ok).toBe(false);
  });
});

describe('interviewMoves', () => {
  const base = { rescheduleRequestedAt: null };

  it('a proposed round can be picked, moved or cancelled, not scored', () => {
    expect(interviewMoves({ ...base, status: 'proposed', start: null }, now)).toEqual({
      reschedule: true,
      cancel: true,
      pickSlot: true,
      markOutcome: false,
      giveFeedback: false,
      requestReschedule: false,
    });
  });

  it('before a scheduled round: the candidate may ask once for another time', () => {
    const moves = interviewMoves({ ...base, status: 'scheduled', start: later }, now);
    expect(moves.requestReschedule).toBe(true);
    expect(moves.markOutcome).toBe(false);
    expect(moves.giveFeedback).toBe(false);
    expect(
      interviewMoves({ status: 'scheduled', start: later, rescheduleRequestedAt: now }, now)
        .requestReschedule,
    ).toBe(false);
  });

  it('once it has started: outcome and feedback, no more requests', () => {
    const moves = interviewMoves({ ...base, status: 'scheduled', start: earlier }, now);
    expect(moves.markOutcome).toBe(true);
    expect(moves.giveFeedback).toBe(true);
    expect(moves.requestReschedule).toBe(false);
  });

  it('closed rounds: feedback only after completion', () => {
    expect(interviewMoves({ ...base, status: 'completed', start: earlier }, now)).toMatchObject({
      reschedule: false,
      cancel: false,
      giveFeedback: true,
    });
    expect(interviewMoves({ ...base, status: 'no_show', start: earlier }, now).giveFeedback).toBe(
      false,
    );
    expect(interviewMoves({ ...base, status: 'cancelled', start: later }, now).cancel).toBe(false);
  });
});

describe('slots', () => {
  const slot = (start: Date, minutes = 60) => ({
    start: start.toISOString(),
    end: new Date(start.getTime() + minutes * 60_000).toISOString(),
  });

  it('rejects times in the past', () => {
    expect(slotsProblem([slot(later)], now)).toBeNull();
    expect(slotsProblem([slot(later), slot(earlier)], now)).toMatch(/future/);
  });

  it('one slot fixes the time; several are offered in order', () => {
    expect(timesFrom([slot(later)])).toMatchObject({
      status: 'scheduled',
      start: later,
      proposed: null,
    });
    const offered = timesFrom([slot(new Date(later.getTime() + 3_600_000)), slot(later)]);
    expect(offered.status).toBe('proposed');
    expect(offered.start).toBeNull();
    expect(offered.proposed?.[0]?.start).toBe(later.toISOString());
  });

  it('reads stored slots defensively', () => {
    expect(storedSlots(null)).toEqual([]);
    expect(storedSlots([{ start: 'a', end: 'b' }, { start: 1 }, 'x'])).toEqual([
      { start: 'a', end: 'b' },
    ]);
  });
});
