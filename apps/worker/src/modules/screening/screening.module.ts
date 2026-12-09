import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { DEFAULT_JOB_OPTIONS } from '../../queues/queue.module';
import { AiGatewayModule } from '../ai-gateway';
import { ScreeningProcessor } from './api/screening.processor';
import { GenerateRubricUseCase } from './application/generate-rubric.usecase';
import { RubricRepository } from './infra/rubric-repository';

/** AI screening (FR-REC-10, docs/prd.md §6.2): rubrics from JDs; scoring arrives in 6b. */
@Module({
  imports: [
    BullModule.registerQueue({
      name: QUEUES.screening,
      defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 3 },
    }),
    AiGatewayModule,
  ],
  providers: [RubricRepository, GenerateRubricUseCase, ScreeningProcessor],
})
export class ScreeningModule {}
