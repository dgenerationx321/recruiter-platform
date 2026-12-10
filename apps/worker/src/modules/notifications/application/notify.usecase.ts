import { Inject, Injectable, Logger } from '@nestjs/common';
import { newId, type OutboxJobData } from '@recruit/contracts';
import { InjectEnv, type SecretBox } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import {
  applicationCreated,
  consentRequested,
  commentPosted,
  consentResponded,
  conversationPosted,
  preScreenCompleted,
  preScreenSent,
  voiceCompleted,
  voiceSent,
  feedbackAdded,
  interviewCancelled,
  interviewScheduled,
  joiningExited,
  joiningRecorded,
  offerMade,
  offerUpdated,
  type PlannedMessage,
  type Recipient,
  rescheduleRequested,
  taskMessage,
  submissionCreated,
  submissionDecided,
  uniqueRecipients,
  WHATSAPP_KINDS,
} from '../domain/notification-plan';
import { EmailSender } from '../infra/email.sender';
import { PlatformSettings, SECRET_BOX } from '../../../infra/infra.module';
import { NotifyRepository } from '../infra/notify-repository';
import { WHATSAPP_SENDER, type WhatsAppSender } from '../infra/whatsapp.sender';
import { activityEmail } from '../templates/activity-emails';

export const ACTIVITY_EVENTS = [
  'application.created',
  'consent.requested',
  'consent.responded',
  'submission.created',
  'submission.decided',
  'interview.scheduled',
  'interview.cancelled',
  'interview.reschedule_requested',
  'interview.feedback_added',
  'offer.made',
  'offer.updated',
  'joining.recorded',
  'joining.exited',
  'conversation.posted',
  'task.assigned',
  'comment.posted',
  'prescreen.sent',
  'prescreen.completed',
  'voice.sent',
  'voice.completed',
] as const;
export type ActivityEvent = (typeof ACTIVITY_EVENTS)[number];

/**
 * FR-PLT-02: turns hiring events into in-app notifications and emails for the people involved.
 * Each event notifies each person once, however often the job is retried.
 */
@Injectable()
export class NotifyUseCase {
  private readonly logger = new Logger(NotifyUseCase.name);

  constructor(
    private readonly repository: NotifyRepository,
    private readonly email: EmailSender,
    @Inject(WHATSAPP_SENDER) private readonly whatsapp: WhatsAppSender,
    @InjectEnv() private readonly env: WorkerEnv,
    private readonly settings: PlatformSettings,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async execute(job: OutboxJobData<ActivityEvent>): Promise<'sent' | 'skipped'> {
    return this.send(await this.plan(job), `${job.eventType}:${job.outboxId}`);
  }

  /**
   * Delivers planned messages once per person and `dedupeKey`: in-app always, email and
   * WhatsApp by each candidate's choice. Also used by the reminder sweep.
   */
  async send(planned: PlannedMessage[], dedupeKey: string): Promise<'sent' | 'skipped'> {
    const messages = uniqueRecipients(planned);
    if (messages.length === 0) return 'skipped';
    // Candidates choose their channels (FR-CAN-09); staff always get email when there is one.
    // An admin can switch WhatsApp off platform-wide (FR-ADM-12).
    const whatsappOn = (await this.settings.features()).whatsapp;
    const prefs = await this.repository.preferences(
      messages.flatMap((m) => (m.to.portal === 'candidate' && m.to.userId ? [m.to.userId] : [])),
    );
    for (const m of messages) {
      const pref = m.to.userId ? prefs.get(m.to.userId) : undefined;
      await this.deliver(m, dedupeKey, {
        email: m.to.portal !== 'candidate' || (pref?.email ?? true),
        whatsapp: whatsappOn && m.to.portal === 'candidate' && (pref?.whatsapp ?? true),
      });
    }
    return 'sent';
  }

  private async plan(job: OutboxJobData<ActivityEvent>): Promise<PlannedMessage[]> {
    switch (job.eventType) {
      case 'application.created': {
        const { applicationId } = (job as OutboxJobData<'application.created'>).payload;
        const ctx = await this.repository.application(applicationId);
        return ctx ? applicationCreated(ctx) : [];
      }
      case 'consent.requested':
      case 'consent.responded': {
        const { consentId } = (job as OutboxJobData<'consent.requested'>).payload;
        const consent = await this.repository.consent(consentId);
        const ctx = consent ? await this.repository.application(consent.applicationId) : null;
        if (!consent || !ctx) return [];
        if (job.eventType === 'consent.requested') return consentRequested(ctx);
        const [requester] = await this.repository.users([consent.requestedBy]);
        return consentResponded(ctx, requester ?? null, consent.status === 'accepted');
      }
      case 'submission.created':
      case 'submission.decided': {
        const { submissionId } = (job as OutboxJobData<'submission.created'>).payload;
        const submission = await this.repository.submission(submissionId);
        const ctx = submission ? await this.repository.application(submission.applicationId) : null;
        if (!submission || !ctx) return [];
        if (job.eventType === 'submission.created') {
          return submissionCreated(
            ctx,
            await this.repository.clientReviewers(submission.clientOrgId),
          );
        }
        const team = await this.repository.users(
          [submission.submittedBy, submission.ownerRecruiterId].filter((v): v is string =>
            Boolean(v),
          ),
        );
        // A client question becomes a task for whoever owns the candidate (docs/lld-api.md §11.3).
        if (submission.clientStatus === 'info_requested') {
          await this.repository.createSystemTask({
            id: newId(),
            orgId: submission.orgId,
            title: `Answer ${ctx.clientName}'s question about ${ctx.candidateName ?? 'a candidate'}`,
            kind: 'client',
            dueAt: new Date(Date.now() + 24 * 3_600_000),
            assigneeId: submission.ownerRecruiterId ?? submission.submittedBy,
            subjectType: 'application',
            subjectId: submission.applicationId,
            sourceKey: `submission-info:${job.outboxId}`,
            note: submission.clientFeedback,
          });
        }
        return submissionDecided(ctx, submission.clientStatus, [...team, ...ctx.recruiters]);
      }
      case 'interview.scheduled':
      case 'interview.cancelled':
      case 'interview.reschedule_requested':
      case 'interview.feedback_added': {
        const { interviewId } = (job as OutboxJobData<'interview.cancelled'>).payload;
        const iv = await this.repository.interview(interviewId);
        const ctx = iv ? await this.repository.application(iv.applicationId) : null;
        if (!iv || !ctx) return [];
        if (job.eventType === 'interview.scheduled') {
          const { kind } = (job as OutboxJobData<'interview.scheduled'>).payload;
          return interviewScheduled(ctx, iv, kind, await this.repository.users(iv.panelIds));
        }
        if (job.eventType === 'interview.cancelled') {
          return interviewCancelled(ctx, iv, await this.repository.users(iv.panelIds));
        }
        if (job.eventType === 'interview.reschedule_requested') {
          // A client-arranged round goes back to the client who set it up.
          return rescheduleRequested(ctx, iv, await this.repository.users([iv.createdBy]));
        }
        const { feedbackId } = (job as OutboxJobData<'interview.feedback_added'>).payload;
        const fb = await this.repository.feedback(feedbackId);
        if (!fb) return [];
        const [by] = await this.repository.users([fb.userId]);
        return feedbackAdded(ctx, iv, by?.fullName ?? null, fb.recommendation);
      }
      case 'offer.made':
      case 'offer.updated': {
        const { offerId } = (job as OutboxJobData<'offer.made'>).payload;
        const offer = await this.repository.offer(offerId);
        const ctx = offer ? await this.repository.application(offer.applicationId) : null;
        if (!offer || !ctx) return [];
        const clients = await this.repository.clientReviewers(offer.clientOrgId);
        if (job.eventType === 'offer.made') return offerMade(ctx, offer, clients);
        const { status } = (job as OutboxJobData<'offer.updated'>).payload;
        return offerUpdated(ctx, status, clients);
      }
      case 'task.assigned': {
        const { taskId } = (job as OutboxJobData<'task.assigned'>).payload;
        const task = await this.repository.task(taskId);
        if (!task) return [];
        const [to] = await this.repository.users([task.assigneeId]);
        const [by] = task.createdBy ? await this.repository.users([task.createdBy]) : [];
        const subject =
          task.subjectType && task.subjectId
            ? await this.repository.subject(task.subjectType, task.subjectId)
            : null;
        return to
          ? [
              taskMessage(
                to,
                { title: task.title, dueAt: task.dueAt, link: subject?.internal ?? null },
                'task.assigned',
                by?.fullName ?? null,
              ),
            ]
          : [];
      }
      case 'comment.posted': {
        const { commentId } = (job as OutboxJobData<'comment.posted'>).payload;
        const comment = await this.repository.comment(commentId);
        if (!comment) return [];
        const subject = await this.repository.subject(comment.subjectType, comment.subjectId);
        if (!subject) return [];
        const [author] = await this.repository.users([comment.authorId]);
        const mentionIds = Array.isArray(comment.mentions)
          ? comment.mentions.filter((m): m is string => typeof m === 'string')
          : [];
        const mentioned = (await this.repository.users(mentionIds)).filter(
          (r) => r.userId !== comment.authorId,
        );
        // A shared comment reaches the other side of the client line.
        let watchers: Recipient[] = [];
        if (comment.visibility === 'shared') {
          watchers =
            comment.authorType === 'client'
              ? subject.jobId
                ? await this.repository.jobTeam(subject.jobId)
                : []
              : comment.clientOrgId
                ? await this.repository.clientReviewers(comment.clientOrgId)
                : [];
        }
        const mentionedIds = new Set(mentioned.map((r) => r.userId));
        return commentPosted(
          { author: author?.fullName ?? null, body: comment.body, subjectLabel: subject.label },
          mentioned,
          watchers.filter((r) => r.userId !== comment.authorId && !mentionedIds.has(r.userId)),
          { internal: subject.internal, client: subject.client },
        );
      }
      case 'prescreen.sent':
      case 'prescreen.completed': {
        const { preScreenId } = (job as OutboxJobData<'prescreen.sent'>).payload;
        const pre = await this.repository.preScreen(preScreenId);
        const ctx = pre ? await this.repository.application(pre.applicationId) : null;
        if (!pre || !ctx) return [];
        if (job.eventType === 'prescreen.sent') {
          // A newer link replaced this one before it went out: send nothing.
          if (pre.status !== 'sent') return [];
          return preScreenSent(ctx, `/prescreen/${this.secretBox.decrypt(pre.tokenEnc)}`);
        }
        const people = await this.repository.users(
          [pre.createdBy, pre.ownerRecruiterId].filter((x): x is string => x !== null),
        );
        return preScreenCompleted(ctx, [...people, ...ctx.recruiters], pre.knockoutFailed);
      }
      case 'voice.sent':
      case 'voice.completed': {
        const { voiceInterviewId } = (job as OutboxJobData<'voice.sent'>).payload;
        const voice = await this.repository.voiceInterview(voiceInterviewId);
        const ctx = voice ? await this.repository.application(voice.applicationId) : null;
        if (!voice || !ctx) return [];
        if (job.eventType === 'voice.sent') {
          // A newer link replaced this one before it went out: send nothing.
          if (voice.status !== 'sent') return [];
          return voiceSent(ctx, `/voice/${this.secretBox.decrypt(voice.tokenEnc)}`);
        }
        const people = await this.repository.users(
          [voice.createdBy, voice.ownerRecruiterId].filter((x): x is string => x !== null),
        );
        return voiceCompleted(ctx, [...people, ...ctx.recruiters]);
      }
      case 'conversation.posted': {
        const { messageId } = (job as OutboxJobData<'conversation.posted'>).payload;
        const post = await this.repository.conversationPost(messageId);
        const ctx = post ? await this.repository.application(post.applicationId) : null;
        if (!post || !ctx) return [];
        const fromCandidate = post.authorType === 'candidate';
        const [author] = fromCandidate ? [] : await this.repository.users([post.authorId]);
        const owner = post.ownerRecruiterId
          ? await this.repository.users([post.ownerRecruiterId])
          : [];
        return conversationPosted(
          ctx,
          { fromCandidate, author: author?.fullName ?? null, preview: post.body },
          // Our team: the owner and the job's recruiters, never the person who wrote it.
          [...owner, ...ctx.recruiters].filter((r) => r.userId !== post.authorId),
        );
      }
      case 'joining.recorded':
      case 'joining.exited': {
        const { joiningId } = (job as OutboxJobData<'joining.recorded'>).payload;
        const joining = await this.repository.joining(joiningId);
        const ctx = joining ? await this.repository.application(joining.applicationId) : null;
        if (!joining || !ctx) return [];
        const manager = joining.accountManagerId
          ? await this.repository.users([joining.accountManagerId])
          : [];
        if (job.eventType === 'joining.recorded') {
          const clients = await this.repository.clientReviewers(joining.clientOrgId);
          return joiningRecorded(ctx, joining, [...manager, ...clients]);
        }
        const { replacementDue } = (job as OutboxJobData<'joining.exited'>).payload;
        return joiningExited(ctx, replacementDue, manager);
      }
    }
  }

  private async deliver(
    m: PlannedMessage,
    dedupeKey: string,
    wants: { email: boolean; whatsapp: boolean },
  ): Promise<void> {
    // Without an account there is no inbox; the email (if any) still goes, once per attempt.
    const fresh = m.to.userId
      ? await this.repository.add({
          userId: m.to.userId,
          kind: m.kind,
          title: m.title,
          body: m.body,
          link: m.link,
          dedupeKey,
        })
      : true;
    if (!fresh) return;
    const base = {
      candidate: this.env.CANDIDATE_APP_URL,
      client: this.env.CLIENT_APP_URL,
      internal: this.env.INTERNAL_APP_URL,
    }[m.to.portal];
    const link = new URL(m.link, base).toString();
    if (wants.whatsapp && m.to.phone && WHATSAPP_KINDS.has(m.kind)) {
      await this.whatsapp.send(m.to.phone, `${m.title}\n${m.body ? `${m.body}\n` : ''}${link}`);
    }
    if (!m.email || !m.to.email || !wants.email) return;
    await this.email.send(
      m.to.email,
      activityEmail({ fullName: m.to.fullName, ...m.email, link }),
      { Event: m.kind },
    );
    this.logger.debug({ kind: m.kind, to: m.to.userId ?? 'guest' }, 'Activity email sent');
  }
}
