import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { ApplicationsModule } from '../applications';
import { AuthModule } from '../auth';
import { CandidatesModule } from '../candidates';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { OrganizationsModule } from '../organizations';
import { CommentsController, TasksController } from './api/collaboration.controller';
import { CommentsUseCase } from './application/comments.usecase';
import { Subjects } from './application/subjects.service';
import { TasksUseCase } from './application/tasks.usecase';
import { CollaborationRepository } from './infra/collaboration.repository';

/**
 * Collaboration (FR-REC-15, FR-PLT-06, FR-CLI-11): tasks with reminders, and comments with
 * mentions on applications, jobs and candidates. Subjects are reached through their modules'
 * exported services.
 */
@Module({
  imports: [
    AuthModule,
    IamModule,
    ActivityAuditModule,
    OrganizationsModule,
    JobsModule,
    CandidatesModule,
    ApplicationsModule,
  ],
  controllers: [TasksController, CommentsController],
  providers: [CollaborationRepository, Subjects, TasksUseCase, CommentsUseCase],
})
export class CollaborationModule {}
