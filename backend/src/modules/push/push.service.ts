import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type { SubscribePushDto, UnsubscribePushDto } from './push.dto.js';

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

function sanitizeSameOriginPath(url?: string): string {
  if (!url || typeof url !== 'string') return '/';
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/';
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly publicKey: string;
  private readonly configured: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const publicKey = (this.config.get<string>('VAPID_PUBLIC_KEY') ?? '').trim();
    const privateKey = (this.config.get<string>('VAPID_PRIVATE_KEY') ?? '').trim();
    const subject =
      (this.config.get<string>('VAPID_SUBJECT') ?? '').trim() ||
      'mailto:admin@example.com';

    this.publicKey = publicKey;
    if (publicKey && privateKey) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.configured = true;
    } else {
      this.configured = false;
      this.logger.warn(
        'Web Push is disabled: VAPID_PUBLIC_KEY and/or VAPID_PRIVATE_KEY not set.',
      );
    }
  }

  getPublicKey() {
    return {
      enabled: this.configured,
      publicKey: this.configured ? this.publicKey : null,
    };
  }

  async subscribe(dto: SubscribePushDto, actor: AuthActor) {
    const existing = await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: {
        userId: actor.id,
        actorType: actor.actorType,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: dto.userAgent?.slice(0, 512) ?? null,
      },
      update: {
        userId: actor.id,
        actorType: actor.actorType,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: dto.userAgent?.slice(0, 512) ?? null,
      },
      select: { id: true, createdAt: true, updatedAt: true },
    });

    return { subscribed: true, subscriptionId: existing.id };
  }

  async unsubscribe(dto: UnsubscribePushDto, actor: AuthActor) {
    const deleted = await this.prisma.pushSubscription.deleteMany({
      where: {
        endpoint: dto.endpoint,
        userId: actor.id,
      },
    });
    return { unsubscribed: true, removed: deleted.count };
  }

  async status(actor: AuthActor) {
    const count = await this.prisma.pushSubscription.count({
      where: { userId: actor.id },
    });
    return { enabled: this.configured, subscribedDevices: count };
  }

  async sendToUser(userId: string, payload: PushNotificationPayload) {
    if (!this.configured) {
      return { sent: 0, pruned: 0, skipped: true };
    }

    const subscriptions = await this.prisma.pushSubscription.findMany({
      where: { userId },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (subscriptions.length === 0) {
      return { sent: 0, pruned: 0, skipped: false };
    }

    const body = JSON.stringify({
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 280),
      url: sanitizeSameOriginPath(payload.url),
      tag: payload.tag?.slice(0, 64),
    });

    let sent = 0;
    const staleIds: string[] = [];

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            body,
          );
          sent += 1;
        } catch (err: unknown) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id);
          } else {
            this.logger.warn(
              `Push delivery failed for subscription ${sub.id} (status ${statusCode || 'unknown'})`,
            );
          }
        }
      }),
    );

    if (staleIds.length > 0) {
      await this.prisma.pushSubscription.deleteMany({
        where: { id: { in: staleIds } },
      });
    }

    return { sent, pruned: staleIds.length, skipped: false };
  }
}
