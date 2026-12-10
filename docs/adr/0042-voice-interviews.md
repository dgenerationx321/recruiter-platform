# ADR 0042: Asynchronous AI voice interviews (Phase 27)

- Status: accepted
- Requirements: docs/prd.md §6.1 "AI voice/video interview" (asynchronous first round, transcript and score), v2+

## Decision

- **Sending.** A recruiter sends up to five spoken questions from the application drawer. Suggested questions are pre-filled and editable.
  - The candidate gets a secret link (email and in-app, plus WhatsApp when it is on) that works for 7 days.
  - Sending a new interview replaces any open one.
  - The token is hashed for lookups and kept encrypted only so the worker can send it, as for the pre-screen.
- **Recording.**
  - At `/voice/<token>`, with no sign-in, the candidate records each answer in the browser (MediaRecorder, up to 3 minutes), can listen and record again, and sends when every question is answered.
  - People without a microphone can upload an audio file.
  - Uploads are checked from their bytes (WebM, Ogg, MP4/M4A, WAV, MP3), up to 8 MB, and rate-limited per link.
- **Worker.** Each recording (`voice.answer_uploaded`) is virus-scanned and transcribed.
  - Transcription uses Deepgram's pre-recorded API with Indian English, when `STT_PROVIDER=deepgram`. With `none`, transcripts are marked unavailable and the recordings stay for people to listen to.
  - Once the candidate has finished and every transcript is settled, the AI gateway writes an assessment: communication and relevance (1–5), summary, strengths, concerns and recommendation. It is logged and checked with Zod.
  - The prompt judges only what was said. It ignores accent and grammar slips and never infers personal traits.
  - Without transcripts, or when AI is off, the assessment carries **no scores** and asks the recruiter to listen. We do not guess.
- **Privacy.**
  - Recordings are personal data: every listen by our team is audited (`applications.voice_answer.listened`).
  - Clients do not get recordings here.
  - The model never sees the candidate's name or contact details.
- **Humans decide.** The assessment informs the recruiter (docs/prd.md §6). Nothing moves or rejects the application automatically.

## Setup

- Speech-to-text: `STT_PROVIDER=deepgram` and `DEEPGRAM_API_KEY` (worker).
- AI notes use the existing AI settings and budget.

## Later

- Video answers.
- Sharing chosen recordings with the client.
- Hindi and Hinglish transcription models.
- Retention limits for recordings.
