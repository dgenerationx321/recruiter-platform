import { z } from 'zod';

// ── In-app notifications (FR-PLT-02) ──

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  /** A path in the reader's own portal, e.g. /account/applications. */
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationItem[];
  unread: number;
}

export const MarkNotificationsReadRequestSchema = z.union([
  z.object({ ids: z.array(z.string().length(26)).min(1).max(100) }),
  z.object({ all: z.literal(true) }),
]);
export type MarkNotificationsReadRequest = z.output<typeof MarkNotificationsReadRequestSchema>;
