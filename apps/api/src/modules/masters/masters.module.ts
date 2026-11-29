import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { AdminMastersController } from './api/admin-masters.controller';
import { MastersController } from './api/masters.controller';
import { CreateMasterUseCase } from './application/create-master.usecase';
import { ListMastersUseCase } from './application/list-masters.usecase';
import { LookupMastersUseCase } from './application/lookup-masters.usecase';
import { MasterRefs } from './application/master-refs.service';
import { StateResolver } from './application/state-resolver';
import { UpdateMasterUseCase } from './application/update-master.usecase';
import { MasterLookupCache } from './infra/master-lookup.cache';
import { MastersRepository } from './infra/masters.repository';

/** Master data (FR-ADM-05): reference tables, admin editing and cached typeahead. */
@Module({
  imports: [IamModule, ActivityAuditModule],
  controllers: [AdminMastersController, MastersController],
  providers: [
    MastersRepository,
    MasterLookupCache,
    StateResolver,
    ListMastersUseCase,
    CreateMasterUseCase,
    UpdateMasterUseCase,
    LookupMastersUseCase,
    MasterRefs,
  ],
  exports: [MasterRefs],
})
export class MastersModule {}
