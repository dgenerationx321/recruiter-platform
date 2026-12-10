import { Injectable } from '@nestjs/common';
import {
  describeFee,
  formatPaise,
  invoiceTotals,
  newId,
  placementFeePaise,
  SAC_RECRUITMENT,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { ClientDirectory } from '../../organizations';
import { SettingsService } from '../../settings';
import { ContractDirectory } from './contract-directory.service';

export interface JoiningForInvoice {
  joiningId: string;
  orgId: string;
  clientOrgId: string;
  joinedOn: string;
  offeredCtcPaise: number;
  candidateName: string | null;
  jobTitle: string;
  actorId: string;
}

/**
 * FR-ADM-09: a joining drafts the placement invoice in the same transaction, priced by the
 * contract in force on the joining day. Finance checks and issues it. No contract, or a
 * retainer, means no draft: the fee is not known per hire.
 */
@Injectable()
export class InvoiceDrafts {
  constructor(
    private readonly contracts: ContractDirectory,
    private readonly clients: ClientDirectory,
    private readonly settings: SettingsService,
  ) {}

  /** Reads done before the transaction, so it only writes inside. */
  async prepare(j: JoiningForInvoice) {
    const contract = await this.contracts.activeOn(j.clientOrgId, j.joinedOn);
    if (!contract) return null;
    const fee = placementFeePaise(contract, j.offeredCtcPaise);
    if (fee <= 0) return null;
    const [profile, buyer] = await Promise.all([
      this.settings.getBillingProfile(),
      this.clients.billingInfo(j.clientOrgId),
    ]);
    const supplierState = profile?.address.state ?? null;
    const placeOfSupply = buyer?.address?.state ?? null;
    const basis =
      contract.feeType === 'percent'
        ? ` (${describeFee(contract)} on ${formatPaise(j.offeredCtcPaise)})`
        : '';
    return {
      contractId: contract.id,
      fee,
      supplierState,
      placeOfSupply,
      description:
        `Recruitment services: ${j.candidateName ?? 'candidate'} as ${j.jobTitle}, joined ${j.joinedOn}${basis}`.slice(
          0,
          300,
        ),
    };
  }

  async draft(
    j: JoiningForInvoice,
    prepared: NonNullable<Awaited<ReturnType<InvoiceDrafts['prepare']>>>,
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const t = invoiceTotals([prepared.fee], prepared.supplierState, prepared.placeOfSupply);
    const id = newId();
    await tx.invoice.create({
      data: {
        id,
        orgId: j.orgId,
        clientOrgId: j.clientOrgId,
        kind: 'placement',
        joiningId: j.joiningId,
        contractId: prepared.contractId,
        supplierState: prepared.supplierState,
        placeOfSupply: prepared.placeOfSupply,
        subtotalPaise: BigInt(t.subtotalPaise),
        cgstPaise: BigInt(t.cgstPaise),
        sgstPaise: BigInt(t.sgstPaise),
        igstPaise: BigInt(t.igstPaise),
        totalPaise: BigInt(t.totalPaise),
        placement: { candidateName: j.candidateName, jobTitle: j.jobTitle, joinedOn: j.joinedOn },
        createdBy: j.actorId,
        items: {
          create: [
            {
              position: 0,
              description: prepared.description,
              sac: SAC_RECRUITMENT,
              amountPaise: BigInt(prepared.fee),
            },
          ],
        },
      },
    });
    return id;
  }
}
