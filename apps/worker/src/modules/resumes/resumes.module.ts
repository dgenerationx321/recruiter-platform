import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { DEFAULT_JOB_OPTIONS } from '../../queues/queue.module';
import { AiGatewayModule } from '../ai-gateway';
import { FilesModule } from '../files';
import { ResumeParseProcessor } from './api/resume-parse.processor';
import { CandidateProfiles } from './application/candidate-profiles.service';
import { ParseResumeUseCase } from './application/parse-resume.usecase';
import { ResumeIntake } from './application/resume-intake.service';
import { ResumeRepository } from './infra/resume-repository';
import { TextExtractor } from './infra/text-extractor';

/** Resume parsing (FR-CAN-02, FR-REC-07): virus scan, text extraction, AI parse, profile fill. */
@Module({
  imports: [
    BullModule.registerQueue({
      name: QUEUES.resumeParse,
      defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 3 },
    }),
    FilesModule,
    AiGatewayModule,
  ],
  providers: [
    ResumeRepository,
    TextExtractor,
    ResumeIntake,
    CandidateProfiles,
    ParseResumeUseCase,
    ResumeParseProcessor,
  ],
  exports: [ResumeIntake, CandidateProfiles],
})
export class ResumesModule {}
