import { Injectable } from '@nestjs/common';
import type { JobSkillInput, MasterType, ScreeningQuestionInput } from '@recruit/contracts';
import { MasterRefs } from '../../masters';
import { ClientDirectory, type ClientRef } from '../../organizations';
import { JobErrors } from '../domain/job-errors';
import type { JobLinks, JobRecord } from '../infra/jobs.repository';

interface LinkInput {
  skills?: JobSkillInput[] | undefined;
  locationIds?: string[] | undefined;
  questions?: ScreeningQuestionInput[] | undefined;
}

/**
 * Checks the references in a job request against master data and organizations, and turns the
 * request into rows. A deactivated skill or city may stay on a job that already has it but
 * cannot be newly added.
 */
@Injectable()
export class JobInputs {
  constructor(
    private readonly masters: MasterRefs,
    private readonly clients: ClientDirectory,
  ) {}

  async links(input: LinkInput, existing?: JobRecord): Promise<Partial<JobLinks>> {
    const links: Partial<JobLinks> = {};
    if (input.skills) {
      await this.checkMasters(
        'skills',
        'skills',
        input.skills.map((s) => s.skillId),
        existing?.skills.map((s) => s.skillId.toString()),
      );
      links.skills = input.skills.map((s) => ({
        skillId: BigInt(s.skillId),
        isMustHave: s.isMustHave,
        weight: s.weight,
      }));
    }
    if (input.locationIds) {
      await this.checkMasters(
        'locations',
        'locationIds',
        input.locationIds,
        existing?.locations.map((l) => l.locationId.toString()),
      );
      links.locationIds = input.locationIds.map(BigInt);
    }
    if (input.questions) {
      links.questions = input.questions.map((q) => ({
        prompt: q.prompt,
        type: q.type,
        options: q.type === 'choice' ? (q.options ?? []) : null,
        isRequired: q.isRequired,
        isKnockout: q.isKnockout,
        expectedAnswer: !q.isKnockout
          ? null
          : Array.isArray(q.expectedAnswer)
            ? JSON.stringify(q.expectedAnswer)
            : (q.expectedAnswer ?? null),
      }));
    }
    return links;
  }

  /** Deadlines are dates in the future; clearing one is always allowed. */
  closesAt(value: string | null): Date | null {
    if (value === null) return null;
    const date = new Date(value);
    if (date.getTime() <= Date.now()) {
      throw JobErrors.invalidField('closesAt', 'Pick a date in the future');
    }
    return date;
  }

  /** New jobs can be raised for any client that is not archived. */
  async client(id: string): Promise<ClientRef> {
    const client = await this.clients.find(id);
    if (!client || client.deleted) throw JobErrors.invalidField('clientOrgId', 'Choose the client');
    if (client.status === 'archived') {
      throw JobErrors.invalidField('clientOrgId', `${client.name} is archived`);
    }
    return client;
  }

  async closeReason(id: string): Promise<bigint> {
    const reason = (await this.masters.resolve('reason-codes', [id])).get(id);
    if (!reason || reason.category !== 'job_closure' || !reason.isActive) {
      throw JobErrors.invalidField('reasonCodeId', 'Choose why the job is closing');
    }
    return BigInt(id);
  }

  private async checkMasters(
    type: MasterType,
    field: string,
    ids: string[],
    already: string[] = [],
  ): Promise<void> {
    const found = await this.masters.resolve(type, ids);
    for (const id of ids) {
      const ref = found.get(id);
      if (!ref) throw JobErrors.invalidField(field, 'Choose from the list');
      if (!ref.isActive && !already.includes(id)) {
        throw JobErrors.invalidField(field, `${ref.name} is no longer available`);
      }
    }
  }
}
