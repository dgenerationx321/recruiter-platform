import type { VoiceAssessment } from '@recruit/contracts';

export interface VoiceAnswerText {
  prompt: string;
  transcript: string | null;
  durationSec: number;
}

export const VOICE_PROMPT_VERSION = 'voice-assess@1';

export const VOICE_SYSTEM_PROMPT = `You review a candidate's recorded answers (as transcripts) for an Indian recruitment agency.
Return JSON only, matching the schema you are given:
- communication: 1–5, how clearly and fluently they express themselves in the transcript.
- relevance: 1–5, how well the answers address the questions and the role.
- summary: 2–4 sentences for the recruiter on what was said.
- strengths and concerns: up to 5 each, specific, quoting or paraphrasing the answers.
- recommendation: "progress" (worth a call), "review" (needs a closer look) or "hold".
Judge only what was said. Ignore accent, grammar slips and transcription errors; never infer age,
gender, religion, caste, region or any personal trait. A missing or empty transcript is not a bad
answer: say it could not be read. Write in British English.`;

/** The answers the model reads; no name or contact details. */
export function voiceMessage(jobTitle: string, answers: VoiceAnswerText[]): string {
  return [
    `Role: ${jobTitle}`,
    ...answers.map(
      (a, i) =>
        `Question ${i + 1}: ${a.prompt}\nAnswer (${a.durationSec}s): ${a.transcript?.trim() || '(no transcript)'}`,
    ),
  ].join('\n\n');
}

/** When AI is off or fails: no scores (nothing to guess from), a plain note to listen. */
export function rulesVoiceAssessment(answers: VoiceAnswerText[]): VoiceAssessment {
  const heard = answers.filter((a) => a.transcript?.trim());
  const total = answers.reduce((n, a) => n + a.durationSec, 0);
  const minutes = Math.max(1, Math.round(total / 60));
  return {
    communication: null,
    relevance: null,
    summary:
      heard.length > 0
        ? `Answered ${answers.length} question${answers.length === 1 ? '' : 's'} in about ${minutes} minute${minutes === 1 ? '' : 's'}. Read the transcripts or listen to the recordings to judge them.`
        : `Recorded ${answers.length} answer${answers.length === 1 ? '' : 's'} (about ${minutes} minute${minutes === 1 ? '' : 's'}). There are no transcripts; listen to the recordings.`,
    strengths: [],
    concerns:
      answers.filter((a) => a.durationSec < 10).length > 0 ? ['Some answers are very short.'] : [],
    recommendation: 'review',
  };
}
