import { vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

const mockSetVapidDetails = vi.fn();
const mockSendNotification = vi.fn();

vi.mock('web-push', () => ({
  setVapidDetails: (...args: unknown[]) => mockSetVapidDetails(...args),
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
}));

import { PushService } from './push.service.js';

describe('PushService', () => {
  const actor: AuthActor = {
    id: '11111111-2222-4333-8444-555555555555',
    actorType: 'freelancer',
    role: 'freelancer',
    email: 'dev@example.com',
    name: 'Dev User',
  };

  function makePrismaMock() {
    return {
      pushSubscription: {
        upsert: vi.fn().mockResolvedValue({
          id: 'sub-1',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        count: vi.fn().mockResolvedValue(2),
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;
  }

  function makeConfig(values: Record<string, string>) {
    return {
      get: (key: string) => values[key],
    } as unknown as ConfigService;
  }

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('reports disabled when VAPID keys are missing', () => {
    const service = new PushService(makePrismaMock(), makeConfig({}));
    expect(service.getPublicKey()).toEqual({ enabled: false, publicKey: null });
  });

  it('scopes subscribe upsert to the authenticated actor', async () => {
    const prisma = makePrismaMock();
    const service = new PushService(prisma, makeConfig({}));
    const res = await service.subscribe(
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: 'key-p256dh', auth: 'key-auth' },
        userAgent: 'Chrome',
      },
      actor,
    );
    expect(res).toEqual({ subscribed: true, subscriptionId: 'sub-1' });
    expect(prisma.pushSubscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' },
        create: expect.objectContaining({ userId: actor.id, actorType: actor.actorType }),
        update: expect.objectContaining({ userId: actor.id, actorType: actor.actorType }),
      }),
    );
  });

  it('scopes unsubscribe delete strictly to endpoint + actor.id', async () => {
    const prisma = makePrismaMock();
    const service = new PushService(prisma, makeConfig({}));
    const res = await service.unsubscribe(
      { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' },
      actor,
    );
    expect(res).toEqual({ unsubscribed: true, removed: 1 });
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        userId: actor.id,
      },
    });
  });

  it('sends push notifications and prunes stale 410 subscriptions', async () => {
    const prisma = makePrismaMock();
    (prisma.pushSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 'sub-ok', endpoint: 'https://push.example/ok', p256dh: 'p1', auth: 'a1' },
      { id: 'sub-gone', endpoint: 'https://push.example/gone', p256dh: 'p2', auth: 'a2' },
    ]);

    mockSendNotification
      .mockResolvedValueOnce({ statusCode: 201 })
      .mockRejectedValueOnce({ statusCode: 410 });

    const service = new PushService(
      prisma,
      makeConfig({
        VAPID_PUBLIC_KEY: 'pub-test',
        VAPID_PRIVATE_KEY: 'priv-test',
        VAPID_SUBJECT: 'mailto:admin@example.com',
      }),
    );

    const res = await service.sendToUser(actor.id, {
      title: 'Task Assigned',
      body: 'Review PR #42',
      url: 'https://evil.example/phish',
    });

    expect(mockSetVapidDetails).toHaveBeenCalledWith(
      'mailto:admin@example.com',
      'pub-test',
      'priv-test',
    );
    expect(res).toEqual({ sent: 1, pruned: 1, skipped: false });
    // External URLs must be sanitized back to same-origin "/"
    const sentPayload = JSON.parse(mockSendNotification.mock.calls[0][1] as string);
    expect(sentPayload.url).toBe('/');
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['sub-gone'] } },
    });
  });
});
