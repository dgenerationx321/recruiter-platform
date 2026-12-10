import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { GenerateResumeHelpUseCase } from './application/generate-resume-help.usecase';
import { FilesModule } from '../files';
import { VoiceInterviewUseCase } from './application/voice-interview.usecase';
import { SpeechToText } from './infra/speech-to-text';
import { GenerateJdUseCase } from './application/generate-jd.usecase';
import { SummarisePreScreenUseCase } from './application/summarise-prescreen.usecase';
import { QUEUES } from '@recruit/contracts';
import { DEFAULT_JOB_OPTIONS } from '../../queues/queue.module';
import { AiGatewayModule } from '../ai-gateway';
import { ScreeningProcessor } from './api/screening.processor';
import { GenerateRubricUseCase } from './application/generate-rubric.usecase';
import { ScoreApplicationUseCase } from './application/score-application.usecase';
import { RubricRepository } from './infra/rubric-repository';
import { ScreeningRepository } from './infra/screening-repository';

/** AI screening (FR-REC-10, docs/prd.md §6.2): rubrics from JDs and application scores. */
@Module({
  imports: [
    BullModule.registerQueue({
      name: QUEUES.screening,
      defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 3 },
    }),
    AiGatewayModule,
    FilesModule,
  ],
  providers: [
    RubricRepository,
    ScreeningRepository,
    GenerateRubricUseCase,
    ScoreApplicationUseCase,
    GenerateJdUseCase,
    SummarisePreScreenUseCase,
    GenerateResumeHelpUseCase,
    SpeechToText,
    VoiceInterviewUseCase,
    ScreeningProcessor,
  ],
})
export class ScreeningModule {}
