import {
  detectAudioType,
  SendVoiceInterviewSchema,
  VoiceAssessmentSchema,
} from './voice-interview';

describe('voice interview', () => {
  it('reads recordings from their bytes', () => {
    expect(detectAudioType(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 1]))?.ext).toBe('webm');
    expect(detectAudioType(Uint8Array.from([0x4f, 0x67, 0x67, 0x53]))?.ext).toBe('ogg');
    expect(
      detectAudioType(Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d]))?.mime,
    ).toBe('audio/mp4');
    expect(detectAudioType(new TextEncoder().encode('<html>'))).toBeNull();
  });

  it('limits the questions', () => {
    expect(SendVoiceInterviewSchema.safeParse({ questions: [] }).success).toBe(false);
    expect(SendVoiceInterviewSchema.safeParse({ questions: ['short'] }).success).toBe(false);
    expect(
      SendVoiceInterviewSchema.safeParse({ questions: Array(6).fill('Tell us about yourself.') })
        .success,
    ).toBe(false);
  });

  it('allows an assessment without scores when there was nothing to hear', () => {
    expect(
      VoiceAssessmentSchema.safeParse({
        communication: null,
        relevance: null,
        summary: 'No transcript; listen to the recordings.',
        strengths: [],
        concerns: [],
        recommendation: 'review',
      }).success,
    ).toBe(true);
  });
});
