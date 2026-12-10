import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { ApplicationsModule } from '../applications';
import { JobsModule } from '../jobs';
import { RubricController } from './api/rubric.controller';
import { ScreeningController } from './api/screening.controller';
import { RubricUseCase } from './application/rubric.usecase';
import { ScreeningUseCase } from './application/screening.usecase';
import { RubricsRepository } from './infra/rubrics.repository';
import { ScreeningsRepository } from './infra/screenings.repository';

/**
 * AI screening (FR-REC-10, docs/prd.md §6): the job's rubric, application scores, re-runs and overrides. AI runs
 * in the worker; this module only reads results and records people's decisions.
 */
@Module({
  imports: [
    AuthModule,
    IamModule,
    ActivityAuditModule,
    JobsModule,
    ApplicationsModule,
    SettingsModule,
  ],
  controllers: [RubricController, ScreeningController],
  providers: [RubricsRepository, RubricUseCase, ScreeningsRepository, ScreeningUseCase],
})
export class ScreeningModule {}
