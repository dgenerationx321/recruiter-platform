import { Injectable } from '@nestjs/common';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences as Preferences,
} from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { NotificationsRepository } from '../infra/notifications.repository';

/**
 * FR-CAN-09: which channels people want besides in-app. Other modules ask through this
 * service before sending; people change their own here.
 */
@Injectable()
export class NotificationPreferences {
  constructor(private readonly repository: NotificationsRepository) {}

  /** Each user's channels; users who never chose get the defaults. */
  async forUsers(userIds: string[]): Promise<Map<string, Preferences>> {
    const unique = [...new Set(userIds)];
    const rows = unique.length > 0 ? await this.repository.preferences(unique) : [];
    const found = new Map(
      rows.map((r) => [r.userId, { email: r.email, whatsapp: r.whatsapp, sms: r.sms }]),
    );
    return new Map(unique.map((id) => [id, found.get(id) ?? DEFAULT_NOTIFICATION_PREFERENCES]));
  }

  async mine(): Promise<Preferences> {
    const { userId } = RequestContext.requireActor();
    return (await this.forUsers([userId])).get(userId) ?? DEFAULT_NOTIFICATION_PREFERENCES;
  }

  async saveMine(prefs: Preferences): Promise<Preferences> {
    const { userId } = RequestContext.requireActor();
    const saved = await this.repository.savePreferences(userId, prefs);
    return { email: saved.email, whatsapp: saved.whatsapp, sms: saved.sms };
  }
}
