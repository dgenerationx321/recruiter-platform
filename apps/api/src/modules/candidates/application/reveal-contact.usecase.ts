import { Injectable } from '@nestjs/common';
import type { RevealedContact } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { CandidateLoader } from './candidate-loader.service';

/**
 * Shows a candidate's email and phone to our team. Every reveal is logged with who and when
 * (NFR Audit: sensitive reads), which is what makes contact misuse traceable.
 */
@Injectable()
export class RevealContactUseCase {
  constructor(
    private readonly loader: CandidateLoader,
    private readonly audit: AuditService,
  ) {}

  async execute(candidateId: string): Promise<RevealedContact> {
    const candidate = await this.loader.load(candidateId);
    await this.audit.record({
      action: 'candidates.contact.revealed',
      entityType: 'candidate',
      entityId: candidate.id,
      after: { email: candidate.email !== null, phone: candidate.phone !== null },
    });
    return { email: candidate.email, phone: candidate.phone };
  }
}
