import { Injectable } from '@nestjs/common';
import type { MarkNotificationsReadRequest, NotificationList } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { NotificationsRepository } from '../infra/notifications.repository';

const LIMIT = 30;

/** FR-PLT-02: the signed-in person's in-app notifications, in any portal. */
@Injectable()
export class MyNotificationsUseCase {
  constructor(private readonly repository: NotificationsRepository) {}

  async list(): Promise<NotificationList> {
    const { userId } = RequestContext.requireActor();
    const { items, unread } = await this.repository.list(userId, LIMIT);
    return {
      items: items.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        link: n.link,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
      unread,
    };
  }

  async markRead(input: MarkNotificationsReadRequest): Promise<NotificationList> {
    const { userId } = RequestContext.requireActor();
    await this.repository.markRead(userId, 'all' in input ? 'all' : input.ids);
    return this.list();
  }
}
