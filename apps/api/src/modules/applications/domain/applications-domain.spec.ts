import { candidateLabel, candidateTimeline } from './candidate-view';
import { checkAnswers, type QuestionRule } from './screening-answers';
import { submitBlockers } from './submit-rules';
import {
  allowedActions,
  decide,
  decideWorkflow,
  type MachineContext,
  skippedStages,
} from './stage-machine';

const recruiter: MachineContext = { rights: { move: true, skip: false }, jobOpen: true };
const lead: MachineContext = { rights: { move: true, skip: true }, jobOpen: true };
const active = (stage: Parameters<typeof decide>[0]['stage']) => ({
  stage,
  status: 'active' as const,
});

describe('stage machine', () => {
  it('moves forward one manual stage at a time, passing workflow stages freely', () => {
    expect(skippedStages('new', 'l1_done')).toEqual(['shortlisted']);
    // ai_screened sits between new and shortlisted but is set by AI screening, not skipped.
    expect(decide(active('new'), 'move', recruiter, 'shortlisted')).toEqual({
      ok: true,
      next: { stage: 'shortlisted', status: 'active' },
    });
    expect(decide(active('new'), 'move', recruiter, 'l1_done')).toMatchObject({
      ok: false,
      code: 'APPLICATION_SKIP_NOT_ALLOWED',
    });
    expect(decide(active('new'), 'move', lead, 'l1_done')).toMatchObject({ ok: true });
    // Back is always fine before the client sees it.
    expect(decide(active('l1_done'), 'move', recruiter, 'new')).toMatchObject({ ok: true });
  });

  it('leaves workflow stages and client-side stages to their own steps', () => {
    expect(decide(active('l1_done'), 'move', lead, 'qc_passed')).toMatchObject({
      ok: false,
      code: 'APPLICATION_STAGE_LOCKED',
    });
    expect(decide(active('submitted'), 'move', lead, 'shortlisted')).toMatchObject({
      ok: false,
      code: 'APPLICATION_STAGE_LOCKED',
    });
    expect(decide(active('new'), 'move', recruiter, 'new')).toMatchObject({ ok: false });
  });

  it('holds, resumes, closes and reopens', () => {
    const held = { stage: 'shortlisted' as const, status: 'on_hold' as const };
    expect(decide(active('shortlisted'), 'hold', recruiter)).toEqual({ ok: true, next: held });
    expect(decide(held, 'move', recruiter, 'l1_done')).toMatchObject({ ok: false });
    expect(decide(held, 'resume', recruiter)).toMatchObject({
      ok: true,
      next: { status: 'active' },
    });
    const rejected = decide(held, 'reject', recruiter);
    expect(rejected).toEqual({ ok: true, next: { stage: 'shortlisted', status: 'rejected' } });
    const closed = { stage: 'shortlisted' as const, status: 'rejected' as const };
    expect(decide(closed, 'withdraw', recruiter)).toMatchObject({ ok: false });
    expect(decide(closed, 'reopen', recruiter)).toMatchObject({
      ok: false,
      code: 'APPLICATION_SKIP_NOT_ALLOWED',
    });
    // Reopening returns to the stage it was closed at.
    expect(decide(closed, 'reopen', lead)).toEqual({
      ok: true,
      next: { stage: 'shortlisted', status: 'active' },
    });
  });

  it('only closes applications on a closed job, and needs the move right', () => {
    const closedJob = { ...recruiter, jobOpen: false };
    expect(decide(active('new'), 'move', closedJob, 'shortlisted')).toMatchObject({
      code: 'APPLICATION_JOB_CLOSED',
    });
    expect(decide(active('new'), 'reject', closedJob)).toMatchObject({ ok: true });
    expect(
      decide(active('new'), 'hold', { rights: { move: false, skip: false }, jobOpen: true }),
    ).toMatchObject({ code: 'APPLICATION_FORBIDDEN' });
  });

  it('lists what the actor may do now', () => {
    expect(allowedActions(active('new'), recruiter)).toEqual({
      actions: ['move', 'hold', 'reject', 'withdraw'],
      stages: ['shortlisted'],
    });
    expect(allowedActions(active('new'), lead).stages).toEqual(['shortlisted', 'l1_done']);
    expect(allowedActions({ stage: 'new', status: 'withdrawn' }, lead)).toEqual({
      actions: ['reopen'],
      stages: [],
    });
  });
});

describe('workflow stages', () => {
  it('lets each step set its stage only from where it may follow', () => {
    expect(decideWorkflow(active('l1_done'), 'qc_passed')).toEqual({
      ok: true,
      next: { stage: 'qc_passed', status: 'active' },
    });
    expect(decideWorkflow(active('shortlisted'), 'qc_passed')).toMatchObject({ ok: false });
    expect(decideWorkflow({ stage: 'l1_done', status: 'on_hold' }, 'qc_passed')).toMatchObject({
      ok: false,
    });
    expect(decideWorkflow(active('qc_passed'), 'submitted')).toMatchObject({ ok: true });
  });
});

describe('candidate view', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

  it('shows the simplified label, and a rejection only after the delay', () => {
    expect(candidateLabel('new', 'active', now, now)).toEqual({
      label: 'Applied',
      state: 'active',
    });
    expect(candidateLabel('consent_pending', 'active', now, now)).toEqual({
      label: 'Action needed: approve sharing',
      state: 'action_needed',
    });
    expect(candidateLabel('l1_done', 'rejected', hoursAgo(2), now).label).toBe('Under review');
    expect(candidateLabel('l1_done', 'rejected', hoursAgo(49), now)).toEqual({
      label: 'Not selected',
      state: 'closed',
    });
  });

  it('folds repeats and hides a fresh rejection from the timeline', () => {
    const steps = [
      { toStage: 'new' as const, toStatus: 'active' as const, at: hoursAgo(100) },
      { toStage: 'shortlisted' as const, toStatus: 'active' as const, at: hoursAgo(90) },
      { toStage: 'l1_done' as const, toStatus: 'active' as const, at: hoursAgo(80) },
      { toStage: 'l1_done' as const, toStatus: 'rejected' as const, at: hoursAgo(1) },
    ];
    expect(candidateTimeline(steps, now).map((s) => s.label)).toEqual(['Applied', 'Under review']);
    const later = new Date(now.getTime() + 48 * 3_600_000);
    expect(candidateTimeline(steps, later).map((s) => s.label)).toEqual([
      'Applied',
      'Under review',
      'Not selected',
    ]);
  });
});

describe('screening answers', () => {
  const questions: QuestionRule[] = [
    {
      id: '1',
      prompt: 'Can you relocate?',
      type: 'yes_no',
      options: [],
      isRequired: true,
      isKnockout: true,
      expectedAnswer: 'yes',
    },
    {
      id: '2',
      prompt: 'Years of Java?',
      type: 'number',
      options: [],
      isRequired: true,
      isKnockout: true,
      expectedAnswer: '3',
    },
    {
      id: '3',
      prompt: 'Shift?',
      type: 'choice',
      options: ['Day', 'Night', 'Any'],
      isRequired: false,
      isKnockout: true,
      expectedAnswer: '["Day","Any"]',
    },
    {
      id: '4',
      prompt: 'Anything else?',
      type: 'text',
      options: [],
      isRequired: false,
      isKnockout: false,
      expectedAnswer: null,
    },
  ];

  it('accepts good answers and flags a missed knockout without blocking', () => {
    const result = checkAnswers(questions, [
      { questionId: '1', answer: 'yes' },
      { questionId: '2', answer: '2' },
      { questionId: '3', answer: 'Any' },
    ]);
    expect(result.problems).toEqual([]);
    expect(result.knockoutFailed).toBe(true);
    expect(result.answers.map((a) => [a.questionId, a.passed])).toEqual([
      ['1', true],
      ['2', false],
      ['3', true],
    ]);
  });

  it('asks for required answers in the right form', () => {
    const result = checkAnswers(questions, [
      { questionId: '1', answer: 'maybe' },
      { questionId: '3', answer: 'Evening' },
      { questionId: '99', answer: 'hi' },
    ]);
    expect(result.problems).toEqual([
      { questionId: '99', message: 'This question is not on the job' },
      { questionId: '1', message: 'Answer yes or no' },
      { questionId: '2', message: 'Answer this question' },
      { questionId: '3', message: 'Pick one of the options' },
    ]);
  });
});

describe('submit rules', () => {
  const ready = {
    stage: 'qc_passed' as const,
    status: 'active' as const,
    jobOpen: true,
    consent: 'accepted' as const,
    ownedByOther: false,
    recentlySubmitted: false,
  };

  it('is ready only with QC, consent and no ownership clash', () => {
    expect(submitBlockers(ready)).toEqual([]);
    expect(
      submitBlockers({ ...ready, stage: 'l1_done', consent: null, ownedByOther: true }),
    ).toEqual([
      'It has to pass QC first',
      'Ask the candidate to approve sharing first',
      'Another recruiter owns this candidate for this client',
    ]);
    expect(submitBlockers({ ...ready, consent: 'declined' })).toEqual([
      'The candidate declined sharing with this client',
    ]);
  });
});
