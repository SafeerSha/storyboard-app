import { Injectable, Logger, Optional } from '@nestjs/common';
import type { Server } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PushService } from '../push/push.service.js';

export interface NotifyUserInput {
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string | null;
}

@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly pushService?: PushService,
  ) {}

  setServer(server: Server): void {
    this.server = server;
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    if (!this.server || !userId) return;
    this.server.to(`user:${userId}`).emit(event, payload);
  }

  emitToProject(projectId: string, event: string, payload: unknown): void {
    if (!this.server || !projectId) return;
    this.server.to(`project:${projectId}`).emit(event, payload);
  }

  async notifyUser(input: NotifyUserInput) {
    try {
      const created = await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          message: input.message,
          linkUrl: input.link ?? null,
          isRead: false,
        },
      });
      const unreadCount = await this.prisma.notification.count({
        where: { userId: input.userId, isRead: false },
      });
      const normalized = {
        ...created,
        user_id: created.userId,
        link_url: created.linkUrl ?? null,
        is_read: created.isRead,
        created_at: created.createdAt,
      };
      this.emitToUser(input.userId, 'notification:new', {
        notification: normalized,
        unreadCount,
      });
      if (this.pushService) {
        void this.pushService
          .sendToUser(input.userId, {
            title: input.title,
            body: input.message,
            url: input.link ?? '/',
            tag: input.type,
          })
          .catch((err) => {
            this.logger.warn(
              `Web Push send failed for user ${input.userId}: ${err instanceof Error ? err.message : 'unknown'}`,
            );
          });
      }
      return normalized;
    } catch (err) {
      this.logger.warn(
        `Failed to create/emit notification for user ${input.userId}: ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return null;
    }
  }
}
