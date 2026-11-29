import { Injectable } from '@nestjs/common';
import type {
  AssignmentRole,
  InternalJobDetail,
  JobStatus,
  SetJobAssignmentsRequest,
} from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { PermissionService } from '../../iam';
import { OutboxService } from '../../../infra/outbox.service';
import { JobErrors } from '../domain/job-errors';
import { isTerminal } from '../domain/job-state-machine';
import { JobsRepository } from '../infra/jobs.repository';
import { JobLoader } from './job-loader.service';

/** Which system roles may take each job role. Super admins may take any. */
export const ASSIGNABLE_ROLES: Record<AssignmentRole, string[]> = {
  recruiter: ['recruiter', 'team_lead'],
  screener: ['screener', 'team_lead'],
  lead: ['team_lead', 'account_manager'],
};

/**
 * FR-REC-04: set who works a job. The request is the full list, so reassigning is one call;
 * people kept in the same role keep their original assignment date.
 */
@Injectable()
export class SetJobAssignmentsUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly loader: JobLoader,
    private readonly directory: UserDirectory,
    private readonly permissions: PermissionService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(id: string, input: SetJobAssignmentsRequest): Promise<InternalJobDetail> {
    const { job, rights } = await this.loader.load(id, 'internal');
    if (!rights.assign) throw JobErrors.forbidden('You cannot assign people to this job');
    if (isTerminal(job.status as JobStatus)) throw JobErrors.notEditable(job.status as JobStatus);
    await this.checkPeople(input.assignments);

    const before = job.assignments.map((a) => ({ userId: a.userId, role: a.role }));
    const after = await this.repository.transaction(async (tx) => {
      if (
        !(await this.repository.updateIfVersion(
          id,
          input.version,
          { updatedBy: rights.userId },
          tx,
        ))
      ) {
        throw JobErrors.versionConflict();
      }
      await this.repository.replaceAssignments(id, input.assignments, rights.userId, tx);
      const updated = await this.loader.reload(id, tx);
      await this.audit.record(
        {
          action: 'jobs.assignment.updated',
          entityType: 'job',
          entityId: id,
          before: { assignments: before },
          after: {
            assignments: updated.assignments.map((a) => ({ userId: a.userId, role: a.role })),
          },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'job.updated',
        aggregateType: 'job',
        aggregateId: id,
        payload: { v: 1, jobId: id },
      });
      return updated;
    });
    return this.loader.view(after, 'internal');
  }

  private async checkPeople(assignments: SetJobAssignmentsRequest['assignments']): Promise<void> {
    const ids = assignments.map((a) => a.userId);
    const [users, roles] = await Promise.all([
      this.directory.findMany(ids),
      this.permissions.rolesFor(ids),
    ]);
    for (const { userId, role } of assignments) {
      const user = users.get(userId);
      if (!user || user.userType !== 'internal' || user.status === 'disabled') {
        throw JobErrors.invalidField('assignments', 'Some selected people cannot be assigned');
      }
      const held = (roles.get(userId) ?? []).map((r) => r.key);
      if (
        !held.includes('super_admin') &&
        !held.some((key) => ASSIGNABLE_ROLES[role].includes(key))
      ) {
        throw JobErrors.invalidField(
          'assignments',
          `${user.fullName ?? user.email} cannot be the ${role} on a job`,
        );
      }
    }
  }
}
