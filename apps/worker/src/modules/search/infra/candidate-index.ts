import { Client } from '@elastic/elasticsearch';
import type { estypes } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import type { CandidateDocument } from '../domain/candidate-document';
import { ELASTICSEARCH } from './elasticsearch';
import { FIELD, VersionedIndex } from './versioned-index';

const { keyword, text, textWithKeyword, date, integer, long } = FIELD;

const MAPPINGS: estypes.MappingTypeMapping = {
  dynamic: 'strict',
  properties: {
    id: keyword,
    fullName: textWithKeyword,
    headline: text,
    currentTitle: textWithKeyword,
    currentCompany: textWithKeyword,
    titles: textWithKeyword,
    employers: textWithKeyword,
    qualifications: textWithKeyword,
    totalExpMonths: integer,
    currentCtcPaise: long,
    expectedCtcPaise: long,
    noticeDays: integer,
    workModes: keyword,
    skills: textWithKeyword,
    skillIds: keyword,
    currentLocation: textWithKeyword,
    currentLocationId: keyword,
    preferredLocations: textWithKeyword,
    locationIds: keyword,
    states: keyword,
    summary: text,
    resumeText: text,
    source: keyword,
    visibility: keyword,
    profileScore: integer,
    lastActiveAt: date,
    createdAt: date,
    updatedAt: date,
  },
};

/** The candidate database index (alias `candidates`, index `candidates_v1`). */
@Injectable()
export class CandidateIndex extends VersionedIndex<CandidateDocument> {
  constructor(@Inject(ELASTICSEARCH) client: Client, @InjectEnv() env: WorkerEnv) {
    super(client, env, 'candidates', 'v1', MAPPINGS);
  }
}
