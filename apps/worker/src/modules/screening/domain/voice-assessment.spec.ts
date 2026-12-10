import { VoiceAssessmentSchema } from '@recruit/contracts';
import { rulesVoiceAssessment, voiceMessage } from './voice-assessment';

describe('voice assessment', () => {
  const answers = [
    { prompt: 'Tell us about yourself.', transcript: 'I build payment APIs.', durationSec: 75 },
    { prompt: 'Why this role?', transcript: null, durationSec: 6 },
  ];

  it('never invents scores without AI', () => {
    const a = rulesVoiceAssessment(answers);
    expect(VoiceAssessmentSchema.safeParse(a).success).toBe(true);
    expect(a).toMatchObject({ communication: null, relevance: null, recommendation: 'review' });
    expect(a.summary).toBe(
      'Answered 2 questions in about 1 minute. Read the transcripts or listen to the recordings to judge them.',
    );
    expect(a.concerns).toEqual(['Some answers are very short.']);
  });

  it('says when nothing could be transcribed', () => {
    expect(
      rulesVoiceAssessment([{ prompt: 'Q', transcript: null, durationSec: 120 }]).summary,
    ).toContain('There are no transcripts');
  });

  it('gives the model the questions and transcripts only', () => {
    const m = voiceMessage('Backend Engineer', answers);
    expect(m).toContain('Question 1: Tell us about yourself.\nAnswer (75s): I build payment APIs.');
    expect(m).toContain('Answer (6s): (no transcript)');
  });
});
