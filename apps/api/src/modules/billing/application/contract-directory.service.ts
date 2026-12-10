import { Injectable } from '@nestjs/common';
import type { ContractItem } from '@recruit/contracts';
import { PrismaService } from '../../../infra/prisma.service';
import { toContractItem } from './contracts.usecase';

/** The contract in force for a client on a day, for joinings (guarantee) and invoices (fee). */
@Injectable()
export class ContractDirectory {
  constructor(private readonly prisma: PrismaService) {}

  async activeOn(clientOrgId: string, isoDay: string): Promise<ContractItem | null> {
    const day = new Date(`${isoDay}T00:00:00.000Z`);
    const row = await this.prisma.client.clientContract.findFirst({
      where: {
        clientOrgId,
        deletedAt: null,
        validFrom: { lte: day },
        OR: [{ validTo: null }, { validTo: { gte: day } }],
      },
      orderBy: { validFrom: 'desc' },
    });
    return row ? toContractItem(row, isoDay) : null;
  }
}
