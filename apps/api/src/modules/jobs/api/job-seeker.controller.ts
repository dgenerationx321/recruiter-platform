import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  type JobAlert,
  type JobAlertRequest,
  JobAlertRequestSchema,
  type PublicJobListItem,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { JobSeekerUseCase } from '../application/job-seeker.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-CAN-17, FR-CAN-10: saved jobs and job alerts in the candidate portal. */
@Controller('candidate')
export class JobSeekerController {
  constructor(private readonly seeker: JobSeekerUseCase) {}

  @Get('saved-jobs')
  @RequirePermission('candidates.self.manage')
  saved(): Promise<PublicJobListItem[]> {
    return this.seeker.saved();
  }

  @Get('saved-jobs/ids')
  @RequirePermission('candidates.self.manage')
  savedIds(): Promise<string[]> {
    return this.seeker.savedIds();
  }

  @Put('saved-jobs/:jobId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('candidates.self.manage')
  save(@Param('jobId', id) jobId: string): Promise<void> {
    return this.seeker.save(jobId);
  }

  @Delete('saved-jobs/:jobId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('candidates.self.manage')
  unsave(@Param('jobId', id) jobId: string): Promise<void> {
    return this.seeker.unsave(jobId);
  }

  @Get('job-alerts')
  @RequirePermission('candidates.self.manage')
  alerts(): Promise<JobAlert[]> {
    return this.seeker.alerts();
  }

  @Post('job-alerts')
  @RequirePermission('candidates.self.manage')
  create(@Body(new ZodPipe(JobAlertRequestSchema)) body: JobAlertRequest): Promise<JobAlert[]> {
    return this.seeker.createAlert(body);
  }

  @Delete('job-alerts/:id')
  @RequirePermission('candidates.self.manage')
  remove(@Param('id', id) alertId: string): Promise<JobAlert[]> {
    return this.seeker.deleteAlert(alertId);
  }
}
