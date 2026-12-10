import { Injectable, Logger } from '@nestjs/common';
import { type VoiceAssessment, VoiceAssessmentSchema } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService } from '../../../infra/infra.module';
import { AiGateway } from '../../ai-gateway';
import { FileScanner } from '../../files';
import {
  rulesVoiceAssessment,
  VOICE_PROMPT_VERSION,
  VOICE_SYSTEM_PROMPT,
  type VoiceAnswerText,
  voiceMessage,
} from '../domain/voice-assessment';
import { SpeechToText, SpeechToTextError } from '../infra/speech-to-text';

export type VoiceOutcome = 'transcribed' | 'unavailable' | 'assessed' | 'waiting' | 'skipped';

/**
 * Voice interviews in the worker: each recording is virus-scanned and transcribed (when a
 * speech service is set up); once the candidate has finished and every transcript is settled,
 * the AI writes an assessment for the recruiter (logged, schema-checked).
 */
@Injectable()
export class VoiceInterviewUseCase {
  private readonly logger = new Logger(VoiceInterviewUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scanner: FileScanner,
    private readonly stt: SpeechToText,
    private readonly ai: AiGateway,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async answerUploaded(answerId: string): Promise<VoiceOutcome> {
    const db = this.prisma.client;
    const answer = await db.voiceAnswer.findUnique({ where: { id: answerId } });
    if (!answer || answer.transcriptStatus !== 'pending') return 'skipped';
    const file = await this.scanner.fetchScanned(answer.fileId);
    let status: 'done' | 'unavailable' | 'failed' = 'unavailable';
    let transcript: string | null = null;
    if (!file || file.status === 'infected' || file.status === 'failed') {
      status = 'failed';
    } else if (this.stt.available) {
      try {
        transcript = await this.stt.transcribe(file.bytes, file.mime);
        status = 'done';
      } catch (error) {
        if (error instanceof SpeechToTextError && error.retryable) throw error;
        this.logger.warn({ answerId, err: error }, 'Transcription failed');
        status = 'failed';
      }
    }
    await db.voiceAnswer.updateMany({
      where: { id: answer.id, transcriptStatus: 'pending' },
      data: { transcriptStatus: status, transcript },
    });
    // The last transcript in after the candidate finished triggers the assessment.
    await this.assessWhenReady(answer.voiceInterviewId);
    return status === 'done' ? 'transcribed' : 'unavailable';
  }

  completed(voiceInterviewId: string): Promise<VoiceOutcome> {
    return this.assessWhenReady(voiceInterviewId);
  }

  private async assessWhenReady(voiceInterviewId: string): Promise<VoiceOutcome> {
    const db = this.prisma.client;
    const voice = await db.voiceInterview.findUnique({
      where: { id: voiceInterviewId },
      include: { answers: { orderBy: { questionNo: 'asc' } } },
    });
    if (!voice || voice.status !== 'completed' || voice.assessment !== null) return 'skipped';
    if (voice.answers.some((a) => a.transcriptStatus === 'pending')) return 'waiting';
    const prompts = voice.questions as string[];
    const answers: VoiceAnswerText[] = voice.answers.map((a) => ({
      prompt: prompts[a.questionNo - 1] ?? `Question ${a.questionNo}`,
      transcript: a.transcript,
      durationSec: a.durationSec,
    }));
    const app = await db.application.findUnique({
      where: { id: voice.applicationId },
      select: { job: { select: { title: true } } },
    });
    let assessment: VoiceAssessment = rulesVoiceAssessment(answers);
    let mode: 'ai' | 'rules' = 'rules';
    // With nothing transcribed there is nothing for a model to judge.
    if (answers.some((a) => a.transcript?.trim())) {
      try {
        const out = await this.ai.structured({
          feature: 'voice_assess',
          promptVersion: VOICE_PROMPT_VERSION,
          model: this.env.AI_SCREENING_MODEL,
          system: VOICE_SYSTEM_PROMPT,
          input: voiceMessage(app?.job.title ?? 'the role', answers),
          schema: VoiceAssessmentSchema,
          maxTokens: 1_200,
          entity: { type: 'voice_interview', id: voice.id },
          rules: () => rulesVoiceAssessment(answers),
        });
        assessment = out.output;
        mode = out.provider === 'anthropic' ? 'ai' : 'rules';
      } catch (error) {
        this.logger.warn({ voiceInterviewId, err: error }, 'Voice assessment fell back to rules');
      }
    }
    const { count } = await db.voiceInterview.updateMany({
      where: { id: voice.id, assessment: { equals: Prisma.DbNull } },
      data: { assessment, assessmentMode: mode },
    });
    return count === 1 ? 'assessed' : 'skipped';
  }
}
