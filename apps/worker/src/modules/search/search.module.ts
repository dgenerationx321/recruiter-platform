import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { SearchIndexProcessor } from './api/search-index.processor';
import { IndexCandidateUseCase } from './application/index-candidate.usecase';
import { IndexJobUseCase } from './application/index-job.usecase';
import { CandidateIndex } from './infra/candidate-index';
import { CandidateSourceRepository } from './infra/candidate-source.repository';
import { ElasticsearchLifecycle, elasticsearchProvider } from './infra/elasticsearch';
import { JobIndex } from './infra/job-index';
import { JobSourceRepository } from './infra/job-source.repository';

/** Keeps Elasticsearch in step with MySQL through outbox events (docs/hld.md §9.2). */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.searchIndex })],
  providers: [
    elasticsearchProvider,
    ElasticsearchLifecycle,
    JobIndex,
    JobSourceRepository,
    IndexJobUseCase,
    CandidateIndex,
    CandidateSourceRepository,
    IndexCandidateUseCase,
    SearchIndexProcessor,
  ],
  exports: [JobIndex, CandidateIndex],
})
export class SearchModule {}
