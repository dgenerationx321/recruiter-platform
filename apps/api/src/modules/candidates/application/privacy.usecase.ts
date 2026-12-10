import { Injectable } from '@nestjs/common';
import type { MyDataExport } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateViews } from './candidate-views.service';
import { MyCandidate } from './my-candidate.service';

const REDACTED = '[removed at the candidate’s request]';

/**
 * FR-ADM-13, DPDP Act 2023: the candidate can download everything we hold about them, and erase
 * their account. Reading spans several tables (read-only, as reports do); erasure anonymises
 * the profile and login in one transaction, and the worker closes anything still open.
 */
@Injectable()
export class PrivacyUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly mine: MyCandidate,
    private readonly views: CandidateViews,
    private readonly users: UserDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async export(): Promise<MyDataExport> {
    const { userId } = RequestContext.requireActor();
    const me = await this.mine.load();
    const db = this.repository.db;
    const [profile, documents, applications, consents, messages, saved, alerts, resumes, prefs] =
      await Promise.all([
        this.views.profile(me),
        db.candidateDocument.findMany({
          where: { candidateId: me.id, deletedAt: null },
          include: { file: { select: { originalName: true } } },
        }),
        db.application.findMany({
          where: { candidateId: me.id },
          include: {
            job: {
              select: { title: true, visibility: true, clientOrg: { select: { name: true } } },
            },
          },
        }),
        db.consent.findMany({
          where: { candidateId: me.id },
          include: {
            application: { select: { job: { select: { clientOrg: { select: { name: true } } } } } },
          },
        }),
        db.conversationMessage.findMany({
          where: { candidateId: me.id },
          orderBy: { createdAt: 'asc' },
        }),
        db.savedJob.count({ where: { userId } }),
        db.jobAlert.findMany({ where: { userId } }),
        db.resumeBuilderDoc.findMany({ where: { candidateId: me.id, deletedAt: null } }),
        db.notificationPreference.findUnique({ where: { userId } }),
      ]);
    await this.audit.record({
      action: 'privacy.data_exported',
      entityType: 'candidate',
      entityId: me.id,
      orgId: me.orgId,
    });
    return {
      exportedAt: new Date().toISOString(),
      profile: profile as unknown as Record<string, unknown>,
      documents: documents.map((d) => ({
        name: d.file.originalName,
        type: d.docType,
        uploadedAt: d.createdAt.toISOString(),
      })),
      applications: applications.map((a) => ({
        job: a.job.title,
        company: a.job.visibility === 'public' ? a.job.clientOrg.name : null,
        stage: a.stage,
        status: a.status,
        appliedAt: a.appliedAt.toISOString(),
      })),
      consents: consents.map((c) => ({
        company: c.application.job.clientOrg.name,
        status: c.status,
        requestedAt: c.requestedAt.toISOString(),
        respondedAt: c.respondedAt?.toISOString() ?? null,
      })),
      messages: messages.map((m) => ({
        from: m.authorType === 'candidate' ? 'you' : 'recruiter',
        body: m.body,
        at: m.createdAt.toISOString(),
      })),
      savedJobs: saved,
      jobAlerts: alerts.map((a) => ({ criteria: a.criteria, frequency: a.frequency })),
      builtResumes: resumes.map((r) => ({ name: r.name, updatedAt: r.updatedAt.toISOString() })),
      notificationPreferences: prefs
        ? { email: prefs.email, whatsapp: prefs.whatsapp, sms: prefs.sms }
        : null,
    };
  }

  /** The right to erasure. Applications stay as anonymised records for the clients' files. */
  async erase(): Promise<void> {
    const { userId } = RequestContext.requireActor();
    const me = await this.mine.load();
    const now = new Date();
    await this.repository.transaction(async (tx) => {
      await tx.candidateSkill.deleteMany({ where: { candidateId: me.id } });
      await tx.candidateExperience.deleteMany({ where: { candidateId: me.id } });
      await tx.candidateEducation.deleteMany({ where: { candidateId: me.id } });
      await tx.candidatePreferredLocation.deleteMany({ where: { candidateId: me.id } });
      const docs = await tx.candidateDocument.findMany({
        where: { candidateId: me.id, deletedAt: null },
        select: { fileId: true },
      });
      await tx.candidateDocument.updateMany({
        where: { candidateId: me.id },
        data: { deletedAt: now, textContent: null, textHash: null, parsedData: Prisma.DbNull },
      });
      await tx.storedFile.updateMany({
        where: { id: { in: docs.map((d) => d.fileId) } },
        data: { deletedAt: now },
      });
      await tx.candidate.update({
        where: { id: me.id },
        data: {
          userId: null,
          fullName: null,
          email: null,
          phone: null,
          dob: null,
          headline: null,
          currentTitle: null,
          currentCompany: null,
          currentCtcPaise: null,
          expectedCtcPaise: null,
          noticeDays: null,
          currentLocationId: null,
          workModes: [],
          summary: null,
          dedupeKey: null,
          visibility: 'hidden',
          deletedAt: now,
          version: { increment: 1 },
        },
      });
      await tx.resumeBuilderDoc.deleteMany({ where: { candidateId: me.id } });
      await tx.conversationMessage.updateMany({
        where: { candidateId: me.id, authorType: 'candidate' },
        data: { body: REDACTED },
      });
      await tx.savedJob.deleteMany({ where: { userId } });
      await tx.jobAlert.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await this.users.erase(userId, tx);
      await this.audit.record(
        {
          action: 'privacy.erased',
          entityType: 'candidate',
          entityId: me.id,
          orgId: me.orgId,
          actorId: userId,
        },
        tx,
      );
      // The index drops the profile; the worker closes open applications and purges files.
      await this.outbox.enqueue(tx, {
        type: 'candidate.updated',
        aggregateType: 'candidate',
        aggregateId: me.id,
        payload: { v: 1, candidateId: me.id },
      });
      await this.outbox.enqueue(tx, {
        type: 'candidate.erased',
        aggregateType: 'candidate',
        aggregateId: me.id,
        payload: { v: 1, candidateId: me.id },
      });
    });
    await this.users.endSessions(userId, 'account_erased');
  }
}
