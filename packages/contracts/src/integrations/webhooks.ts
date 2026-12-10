import { z } from 'zod';

/**
 * FR-BD-03, FR-PLT-09: events a CRM or partner system can subscribe to. The names are a public
 * contract: add new ones, never rename.
 */
export const WEBHOOK_EVENTS = [
  'lead.created',
  'lead.updated',
  'lead.converted',
  'job.published',
  'application.created',
  'application.stage_changed',
  'submission.created',
  'submission.decided',
  'offer.made',
  'joining.recorded',
  'invoice.issued',
  'payment.recorded',
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_EVENT_LABEL: Record<WebhookEvent, string> = {
  'lead.created': 'A lead came in or was added',
  'lead.updated': 'A lead changed (stage, owner, follow-up)',
  'lead.converted': 'A lead became a client',
  'job.published': 'A job went live',
  'application.created': 'Someone applied or was added to a job',
  'application.stage_changed': 'An application moved stage',
  'submission.created': 'A profile was sent to a client',
  'submission.decided': 'A client decided on a profile',
  'offer.made': 'An offer was made',
  'joining.recorded': 'A candidate joined or did not join',
  'invoice.issued': 'An invoice was issued',
  'payment.recorded': 'A payment was recorded',
};

/** Groups for the picker, so a CRM can take just the sales events. */
export const WEBHOOK_EVENT_GROUPS: { label: string; events: WebhookEvent[] }[] = [
  { label: 'Sales (CRM)', events: ['lead.created', 'lead.updated', 'lead.converted'] },
  {
    label: 'Recruitment',
    events: [
      'job.published',
      'application.created',
      'application.stage_changed',
      'submission.created',
      'submission.decided',
      'offer.made',
      'joining.recorded',
    ],
  },
  { label: 'Billing', events: ['invoice.issued', 'payment.recorded'] },
];

export const WEBHOOK_LIMITS = {
  endpoints: 20,
  /** Tries per delivery before it is marked failed. */
  maxAttempts: 6,
  timeoutMs: 10_000,
  /** Characters of a receiver's reply kept for the delivery log. */
  responseChars: 500,
} as const;

/** Wait before retry `attempt` (1-based count of tries so far): 1 min, 5 min, 30 min, 2 h, 12 h. */
export function webhookRetryDelayMs(attempt: number): number {
  const minutes = [1, 5, 30, 120, 720];
  return (minutes[Math.min(attempt, minutes.length) - 1] ?? 720) * 60_000;
}

export const WEBHOOK_DELIVERY_STATUSES = ['pending', 'succeeded', 'failed'] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

const unique = <T>(values: T[]) => new Set(values).size === values.length;

export const WebhookEndpointRequestSchema = z.object({
  name: z.string().trim().min(2).max(80),
  url: z
    .string()
    .trim()
    .max(500)
    .url()
    .refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) address'),
  events: z
    .array(z.enum(WEBHOOK_EVENTS))
    .min(1, 'Pick at least one event')
    .refine(unique, 'Each event once'),
  active: z.boolean().default(true),
});
export type WebhookEndpointRequest = z.output<typeof WebhookEndpointRequestSchema>;
export type WebhookEndpointInput = z.input<typeof WebhookEndpointRequestSchema>;

export const UpdateWebhookEndpointSchema = WebhookEndpointRequestSchema.extend({
  version: z.number().int().positive(),
});
export type UpdateWebhookEndpointRequest = z.output<typeof UpdateWebhookEndpointSchema>;

export interface WebhookEndpointItem {
  id: string;
  name: string;
  url: string;
  events: WebhookEvent[];
  active: boolean;
  /** Last four characters of the signing secret, to tell secrets apart. */
  secretHint: string;
  failureCount: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  createdAt: string;
  version: number;
}

/** Returned once, when the endpoint is made or its secret rotated. */
export interface WebhookSecret {
  endpoint: WebhookEndpointItem;
  secret: string;
}

export interface WebhookDeliveryItem {
  id: string;
  eventType: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  createdAt: string;
  deliveredAt: string | null;
  nextAttemptAt: string | null;
}

/**
 * What every webhook body looks like. `data` depends on `type`; `id` is the delivery id, the
 * same on every retry, so receivers can ignore repeats.
 */
export interface WebhookEnvelope<T = Record<string, unknown>> {
  id: string;
  type: WebhookEvent | 'ping';
  createdAt: string;
  data: T;
}

/** Header carrying `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`. */
export const WEBHOOK_SIGNATURE_HEADER = 'Recruit-Signature';
