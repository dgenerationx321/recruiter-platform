import { Client } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import { CANDIDATES_INDEX, InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import type { CandidateDocument } from '../domain/candidate-document';
import { ELASTICSEARCH } from './elasticsearch';
import { VersionedIndex } from './versioned-index';

/** The candidate database index (alias `candidates`, index `candidates_v1`). */
@Injectable()
export class CandidateIndex extends VersionedIndex<CandidateDocument> {
  constructor(@Inject(ELASTICSEARCH) client: Client, @InjectEnv() env: WorkerEnv) {
    super(client, env, CANDIDATES_INDEX.name, CANDIDATES_INDEX.version, CANDIDATES_INDEX.mappings);
  }
}
