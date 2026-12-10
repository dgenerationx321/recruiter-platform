import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── Message templates and outbound messages (FR-REC-14, FR-ADM-07, FR-CAN-09) ──

export const MESSAGE_CHANNELS = ['email', 'whatsapp', 'sms'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
export const MESSAGE_CHANNEL_LABEL: Record<MessageChannel, string> = {
  email: 'Email',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
};

/** Placeholders a template may use; filled per candidate when the message is sent. */
export const TEMPLATE_VARIABLES = {
  first_name: 'Candidate first name',
  candidate_name: 'Candidate full name',
  job_title: 'Job title',
  company: 'Company (or "our client" for confidential jobs)',
  recruiter_name: 'Your name',
} as const;
export type TemplateVariable = keyof typeof TEMPLATE_VARIABLES;

/** Longest body per channel: an email, a WhatsApp text, three SMS segments. */
export const TEMPLATE_BODY_LIMIT: Record<MessageChannel, number> = {
  email: 5_000,
  whatsapp: 1_024,
  sms: 480,
};

const VARIABLE = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Variables used in a text that are not in TEMPLATE_VARIABLES. */
export function unknownVariables(text: string): string[] {
  const out = new Set<string>();
  for (const match of text.matchAll(VARIABLE)) {
    const name = match[1] ?? '';
    if (!(name in TEMPLATE_VARIABLES)) out.add(name);
  }
  return [...out];
}

/** Fills `{{variable}}` placeholders; a missing value becomes an empty string. */
export function renderTemplate(
  text: string,
  values: Partial<Record<TemplateVariable, string | null>>,
): string {
  return text.replace(VARIABLE, (_, name: string) => values[name as TemplateVariable] ?? '');
}

export const MessageTemplateRequestSchema = z
  .object({
    name: z.string().trim().min(3, 'Name the template').max(80),
    channel: z.enum(MESSAGE_CHANNELS),
    subject: z
      .string()
      .trim()
      .max(150)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .default(null),
    body: z.string().trim().min(1, 'Write the message'),
  })
  .superRefine((t, ctx) => {
    if (t.channel === 'email' && !t.subject) {
      ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Emails need a subject' });
    }
    if (t.body.length > TEMPLATE_BODY_LIMIT[t.channel]) {
      ctx.addIssue({
        code: 'custom',
        path: ['body'],
        message: `Keep it under ${TEMPLATE_BODY_LIMIT[t.channel]} characters`,
      });
    }
    for (const [path, text] of [
      ['body', t.body],
      ['subject', t.subject ?? ''],
    ] as const) {
      const unknown = unknownVariables(text);
      if (unknown.length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: [path],
          message: `Unknown placeholder: ${unknown.map((u) => `{{${u}}}`).join(', ')}`,
        });
      }
    }
  });
export type MessageTemplateRequest = z.output<typeof MessageTemplateRequestSchema>;
export type MessageTemplateInput = z.input<typeof MessageTemplateRequestSchema>;

export interface MessageTemplate {
  id: string;
  name: string;
  channel: MessageChannel;
  subject: string | null;
  body: string;
  isActive: boolean;
  updatedBy: PersonRef | null;
  updatedAt: string;
}

export const ListTemplatesQuerySchema = z.object({
  channel: z.enum(MESSAGE_CHANNELS).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListTemplatesQuery = z.output<typeof ListTemplatesQuerySchema>;

/** FR-REC-14: send one template to candidates on a job. Each is sent or skipped alone. */
export const SendMessagesRequestSchema = z.object({
  templateId: z.string().length(26),
  applicationIds: z
    .array(z.string().length(26))
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Each candidate once'),
});
export type SendMessagesRequest = z.output<typeof SendMessagesRequestSchema>;

export const MESSAGE_SKIP_REASONS = ['no_address', 'opted_out', 'not_found', 'closed'] as const;
export type MessageSkipReason = (typeof MESSAGE_SKIP_REASONS)[number];
export const MESSAGE_SKIP_LABEL: Record<MessageSkipReason, string> = {
  no_address: 'No email or phone on file for this channel',
  opted_out: 'The candidate turned this channel off',
  not_found: 'Not on this job',
  closed: 'The application is closed',
};

export interface SendMessagesResult {
  queued: string[];
  skipped: { applicationId: string; reason: MessageSkipReason }[];
}

export const MESSAGE_STATUSES = ['queued', 'sent', 'delivered', 'failed', 'skipped'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
export const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = {
  queued: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  failed: 'Failed',
  skipped: 'Not sent',
};

/** One outbound message in an application's communication log. */
export interface MessageItem {
  id: string;
  channel: MessageChannel;
  templateName: string | null;
  subject: string | null;
  body: string;
  /** Masked: "a****@gmail.com", "+91******78". */
  to: string | null;
  status: MessageStatus;
  error: string | null;
  sentBy: PersonRef | null;
  createdAt: string;
  sentAt: string | null;
}

/** "a****@gmail.com" / "+91******78". */
export function maskAddress(value: string): string {
  const at = value.indexOf('@');
  if (at > 0) return `${value[0]}****${value.slice(at)}`;
  return value.length > 5 ? `${value.slice(0, 3)}******${value.slice(-2)}` : '*****';
}

// ── Notification preferences (FR-CAN-09) ──

/** Channels besides in-app (always on). */
export const NotificationPreferencesSchema = z.object({
  email: z.boolean(),
  whatsapp: z.boolean(),
  sms: z.boolean(),
});
export type NotificationPreferences = z.output<typeof NotificationPreferencesSchema>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email: true,
  whatsapp: true,
  sms: false,
};
