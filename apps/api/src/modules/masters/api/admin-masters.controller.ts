import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type CreateMasterRequest,
  CreateMasterRequestSchema,
  type ListMastersQuery,
  ListMastersQuerySchema,
  MasterIdSchema,
  type MasterItem,
  type MasterType,
  MasterTypeSchema,
  type Page,
  type UpdateMasterRequest,
  UpdateMasterRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { CreateMasterUseCase } from '../application/create-master.usecase';
import { ListMastersUseCase } from '../application/list-masters.usecase';
import { UpdateMasterUseCase } from '../application/update-master.usecase';

/** Back-office editing of master data (FR-ADM-05). No delete: rows are deactivated instead. */
@Controller('admin/masters/:type')
@RequirePermission('masters.master.manage', { minScope: 'all' })
export class AdminMastersController {
  constructor(
    private readonly listMasters: ListMastersUseCase,
    private readonly createMaster: CreateMasterUseCase,
    private readonly updateMaster: UpdateMasterUseCase,
  ) {}

  @Get()
  list(
    @Param('type', new ZodPipe(MasterTypeSchema)) type: MasterType,
    @Query(new ZodPipe(ListMastersQuerySchema)) query: ListMastersQuery,
  ): Promise<Page<MasterItem>> {
    return this.listMasters.execute(type, query);
  }

  @Post()
  create(
    @Param('type', new ZodPipe(MasterTypeSchema)) type: MasterType,
    @Body(new ZodPipe(CreateMasterRequestSchema)) body: CreateMasterRequest,
  ): Promise<MasterItem> {
    return this.createMaster.execute(type, body);
  }

  @Patch(':id')
  update(
    @Param('type', new ZodPipe(MasterTypeSchema)) type: MasterType,
    @Param('id', new ZodPipe(MasterIdSchema)) id: string,
    @Body(new ZodPipe(UpdateMasterRequestSchema)) body: UpdateMasterRequest,
  ): Promise<MasterItem> {
    return this.updateMaster.execute(type, id, body);
  }
}
