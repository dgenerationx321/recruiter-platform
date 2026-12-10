import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type ContractItem,
  type ContractRequest,
  type FeeType,
  istToday,
  newId,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AppError, RequestContext } from '@recruit/server-core';
import { PrismaService } from '../../../infra/prisma.service';
import { AuditService } from '../../activity-audit';
import { ClientDirectory } from '../../organizations';

type Row = Prisma.ClientContractGetPayload<object>;

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Contract not found', { status: HttpStatus.NOT_FOUND });

export function toContractItem(r: Row, today = istToday()): ContractItem {
  const from = iso(r.validFrom);
  const to = r.validTo ? iso(r.validTo) : null;
  return {
    id: r.id,
    clientOrgId: r.clientOrgId,
    feeType: r.feeType as FeeType,
    feePercentBp: r.feePercentBp,
    feeAmountPaise: r.feeAmountPaise === null ? null : Number(r.feeAmountPaise),
    replacementDays: r.replacementDays,
    paymentTermsDays: r.paymentTermsDays,
    validFrom: from,
    validTo: to,
    notes: r.notes,
    active: from <= today && (to === null || to >= today),
    version: r.version,
  };
}

/**
 * FR-ADM-02: each client's commercial terms over time. Periods may not overlap, so exactly one
 * contract (or none) applies on any day; joinings and invoices read the one in force.
 */
@Injectable()
export class ContractsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientDirectory,
    private readonly audit: AuditService,
  ) {}

  async list(clientOrgId: string): Promise<ContractItem[]> {
    if (!(await this.clients.find(clientOrgId))) throw notFound();
    const rows = await this.prisma.client.clientContract.findMany({
      where: { clientOrgId, deletedAt: null },
      orderBy: { validFrom: 'desc' },
    });
    return rows.map((r) => toContractItem(r));
  }

  /** The client user's own contracts (FR-CLI-13 context). */
  async mine(): Promise<ContractItem[]> {
    const { orgId } = RequestContext.requireActor();
    if (!orgId) return [];
    return this.list(orgId);
  }

  async create(clientOrgId: string, input: ContractRequest): Promise<ContractItem> {
    if (!(await this.clients.find(clientOrgId))) throw notFound();
    await this.assertNoOverlap(clientOrgId, input.validFrom, input.validTo, null);
    const id = newId();
    const { userId } = RequestContext.requireActor();
    const row = await this.prisma.client.$transaction(async (tx) => {
      const created = await tx.clientContract.create({
        data: {
          id,
          orgId: await this.clients.platformOrgId(),
          clientOrgId,
          ...this.terms(input),
          createdBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'billing.contract.created',
          entityType: 'client_contract',
          entityId: id,
          orgId: clientOrgId,
          after: { ...input },
        },
        tx,
      );
      return created;
    });
    return toContractItem(row);
  }

  async update(id: string, input: ContractRequest & { version: number }): Promise<ContractItem> {
    const row = await this.prisma.client.clientContract.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw notFound();
    await this.assertNoOverlap(row.clientOrgId, input.validFrom, input.validTo, id);
    const { userId } = RequestContext.requireActor();
    const saved = await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.clientContract.updateMany({
        where: { id, version: input.version },
        data: { ...this.terms(input), updatedBy: userId, version: { increment: 1 } },
      });
      if (count !== 1) {
        throw new AppError(CommonErrorCode.CONFLICT, 'This contract changed. Reload.', {
          status: HttpStatus.CONFLICT,
        });
      }
      await this.audit.record(
        {
          action: 'billing.contract.updated',
          entityType: 'client_contract',
          entityId: id,
          orgId: row.clientOrgId,
          before: toContractItem(row) as unknown as Prisma.InputJsonObject,
          after: { ...input },
        },
        tx,
      );
      return tx.clientContract.findUniqueOrThrow({ where: { id } });
    });
    return toContractItem(saved);
  }

  async remove(id: string): Promise<void> {
    const row = await this.prisma.client.clientContract.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw notFound();
    await this.prisma.client.clientContract.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.audit.record({
      action: 'billing.contract.deleted',
      entityType: 'client_contract',
      entityId: id,
      orgId: row.clientOrgId,
    });
  }

  private terms(input: ContractRequest) {
    return {
      feeType: input.feeType,
      feePercentBp: input.feeType === 'percent' ? Math.round((input.feePercent ?? 0) * 100) : null,
      feeAmountPaise:
        input.feeType === 'percent' ? null : BigInt(Math.round((input.feeAmountRupees ?? 0) * 100)),
      replacementDays: input.replacementDays,
      paymentTermsDays: input.paymentTermsDays,
      validFrom: day(input.validFrom),
      validTo: input.validTo ? day(input.validTo) : null,
      notes: input.notes,
    };
  }

  /** Two periods overlap unless one ends before the other starts (open ends run forever). */
  private async assertNoOverlap(
    clientOrgId: string,
    from: string,
    to: string | null,
    exceptId: string | null,
  ): Promise<void> {
    const clash = await this.prisma.client.clientContract.findFirst({
      where: {
        clientOrgId,
        deletedAt: null,
        ...(exceptId ? { id: { not: exceptId } } : {}),
        ...(to ? { validFrom: { lte: day(to) } } : {}),
        OR: [{ validTo: null }, { validTo: { gte: day(from) } }],
      },
    });
    if (clash) {
      throw new AppError(
        'CONTRACT_OVERLAP',
        'This period overlaps another contract for the client',
        {
          status: HttpStatus.CONFLICT,
        },
      );
    }
  }
}
