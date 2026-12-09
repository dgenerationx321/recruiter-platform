import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  type JobBoardQuery,
  JobBoardQuerySchema,
  type JobBoardResult,
  type JobSitemapEntry,
  type PublicJobDetail,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { z } from 'zod';
import { GetPublicJobUseCase } from '../application/get-public-job.usecase';
import { SearchJobBoardUseCase } from '../application/search-job-board.usecase';

const slug = new ZodPipe(z.string().regex(/^[a-z0-9-]{1,220}$/));

/** The public job board (FR-CAN-04, FR-CAN-05). No sign-in; only board-safe fields. */
@Controller('public/jobs')
export class PublicJobsController {
  constructor(
    private readonly searchBoard: SearchJobBoardUseCase,
    private readonly getJob: GetPublicJobUseCase,
  ) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  search(@Query(new ZodPipe(JobBoardQuerySchema)) query: JobBoardQuery): Promise<JobBoardResult> {
    return this.searchBoard.execute(query);
  }

  /** Declared before :slug so "sitemap" is not read as a job. */
  @Public()
  @Get('sitemap')
  @Header('Cache-Control', 'public, max-age=900')
  sitemap(): Promise<JobSitemapEntry[]> {
    return this.getJob.sitemap();
  }

  @Public()
  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60')
  detail(@Param('slug', slug) value: string): Promise<PublicJobDetail> {
    return this.getJob.execute(value);
  }
}
