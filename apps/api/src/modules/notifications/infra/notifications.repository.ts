import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma.service';

interface PreferenceRow {
  userId: string;
  email: boolean;
  whatsapp: boolean;
  sms: boolean;
}

/** A user's own in-app notifications; every query is scoped to that user. */
@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, limit: number) {
    const [items, unread] = await Promise.all([
      this.prisma.client.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
      this.prisma.client.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unread };
  }

  async markRead(userId: string, ids: string[] | 'all'): Promise<number> {
    const { count } = await this.prisma.client.notification.updateMany({
      where: { userId, readAt: null, ...(ids === 'all' ? {} : { id: { in: ids } }) },
      data: { readAt: new Date() },
    });
    return count;
  }

  preferences(userIds: string[]): Promise<PreferenceRow[]> {
    return this.prisma.client.notificationPreference.findMany({
      where: { userId: { in: userIds } },
    });
  }

  savePreferences(
    userId: string,
    prefs: { email: boolean; whatsapp: boolean; sms: boolean },
  ): Promise<PreferenceRow> {
    return this.prisma.client.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...prefs },
      update: prefs,
    });
  }
}
