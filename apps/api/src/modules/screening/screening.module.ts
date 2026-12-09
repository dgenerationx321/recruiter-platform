import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { RubricController } from './api/rubric.controller';
import { RubricUseCase } from './application/rubric.usecase';
import { RubricsRepository } from './infra/rubrics.repository';

/**
 * AI screening (FR-REC-10, docs/prd.md §6): the job's rubric now, scores in phase 6b. AI runs
 * in the worker; this module only reads results and records people's decisions.
 */
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule, JobsModule],
  controllers: [RubricController],
  providers: [RubricsRepository, RubricUseCase],
})
export class ScreeningModule {}
