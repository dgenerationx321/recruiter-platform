import { Client } from '@elastic/elasticsearch';
import type { estypes } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import { FIELD, InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import type { JobDocument } from '../domain/job-document';
import { ELASTICSEARCH } from './elasticsearch';
import { VersionedIndex } from './versioned-index';

const { keyword, text, textWithKeyword, date, integer, long } = FIELD;

const MAPPINGS: estypes.MappingTypeMapping = {
  dynamic: 'strict',
  properties: {
    id: keyword,
    slug: keyword,
    title: textWithKeyword,
    description: text,
    status: keyword,
    visibility: keyword,
    source: keyword,
    workMode: keyword,
    employmentType: keyword,
    priority: keyword,
    minExpMonths: integer,
    maxExpMonths: integer,
    minCtcPaise: long,
    maxCtcPaise: long,
    openings: integer,
    client: { properties: { id: keyword, name: textWithKeyword } },
    skills: textWithKeyword,
    skillIds: keyword,
    mustHaveSkills: keyword,
    locations: textWithKeyword,
    locationIds: keyword,
    states: keyword,
    assigneeIds: keyword,
    closesAt: date,
    publishedAt: date,
    createdAt: date,
    updatedAt: date,
  },
};

/** The jobs index (alias `jobs`, index `jobs_v1`). */
@Injectable()
export class JobIndex extends VersionedIndex<JobDocument> {
  constructor(@Inject(ELASTICSEARCH) client: Client, @InjectEnv() env: WorkerEnv) {
    super(client, env, 'jobs', 'v1', MAPPINGS);
  }
}
