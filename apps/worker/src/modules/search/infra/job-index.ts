import { Client } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import { InjectEnv, JOBS_INDEX } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import type { JobDocument } from '../domain/job-document';
import { ELASTICSEARCH } from './elasticsearch';
import { VersionedIndex } from './versioned-index';

/** The jobs index (alias `jobs`, index `jobs_v1`). */
@Injectable()
export class JobIndex extends VersionedIndex<JobDocument> {
  constructor(@Inject(ELASTICSEARCH) client: Client, @InjectEnv() env: WorkerEnv) {
    super(client, env, JOBS_INDEX.name, JOBS_INDEX.version, JOBS_INDEX.mappings);
  }
}
