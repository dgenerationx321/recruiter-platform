import { Injectable } from '@nestjs/common';
import { newId } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { contactClash } from '../domain/candidate-rules';
import { type CandidateRecord, CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateWriter } from './candidate-writer.service';

/**
 * The signed-in candidate's own profile. It is created on first use, or, when our team already
 * holds a profile with the email or phone the candidate has verified, that profile is linked to
 * their login instead (they "claim" it), so nobody ends up with two profiles.
 */
@Injectable()
export class MyCandidate {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly directory: UserDirectory,
    private readonly writer: CandidateWriter,
    private readonly audit: AuditService,
  ) {}

  async load(): Promise<CandidateRecord> {
    const actor = this.access.actor('candidate');
    const orgId = await this.access.tenantId();
    const existing = await this.repository.findByUser(actor.userId, orgId);
    if (existing) return existing;
    try {
      return await this.provision(actor.userId, orgId);
    } catch (error) {
      // Two first requests at once: the other one created it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const row = await this.repository.findByUser(actor.userId, orgId);
        if (row) return row;
      }
      throw error;
    }
  }

  private async provision(userId: string, orgId: string): Promise<CandidateRecord> {
    const contact = (await this.directory.verifiedContact(userId)) ?? {
      fullName: null,
      email: null,
      phone: null,
    };
    return this.repository.transaction(async (tx) => {
      const claimable = await this.repository.findClaimable(
        orgId,
        contact.email,
        contact.phone,
        tx,
      );
      if (claimable) {
        await tx.candidate.updateMany({
          where: { id: claimable.id, userId: null },
          data: { userId, lastActiveAt: new Date(), version: { increment: 1 } },
        });
        await this.audit.record(
          {
            action: 'candidates.candidate.claimed',
            entityType: 'candidate',
            entityId: claimable.id,
            orgId,
          },
          tx,
        );
        return this.writer.finish(claimable.id, orgId, 'candidate.updated', tx);
      }

      // A contact another (linked) profile already uses stays off this one; dedupe flags it.
      const holders = await this.repository.contactHolders(orgId, contact, tx);
      const email =
        contact.email && !contactClash({ email: contact.email }, holders) ? contact.email : null;
      const phone =
        contact.phone && !contactClash({ phone: contact.phone }, holders) ? contact.phone : null;
      const id = newId();
      await this.repository.create(
        {
          id,
          orgId,
          userId,
          fullName: contact.fullName,
          email,
          phone,
          source: 'self',
          lastActiveAt: new Date(),
          createdBy: userId,
          updatedBy: userId,
        },
        tx,
      );
      await this.audit.record(
        { action: 'candidates.candidate.created', entityType: 'candidate', entityId: id, orgId },
        tx,
      );
      return this.writer.finish(id, orgId, 'candidate.created', tx);
    });
  }
}
