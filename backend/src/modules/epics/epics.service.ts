import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { AiService } from '../../common/services/ai.service.js';
import {
  buildEntityText,
  EmbeddingsService,
} from '../../common/services/embeddings.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  CreateEpicDto,
  CreateEpicFeedbackDto,
  UpdateEpicDto,
  UpdateEpicFeedbackThreadDto,
} from './epics.dto.js';

@Injectable()
export class EpicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly aiService: AiService,
    @Optional() private readonly embeddings?: EmbeddingsService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  correctName(name: string, description?: string) {
    return this.aiService.correctEpicName(name, description);
  }

  async list(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.epic.findMany({
      where: { projectId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async create(dto: CreateEpicDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(dto.projectId, actor);
    const created = await this.prisma.epic.create({
      data: {
        projectId: dto.projectId,
        name: dto.name,
        description: dto.description ?? null,
        status: dto.status ?? 'active',
        priority: dto.priority ?? 'medium',
        sortOrder: dto.sortOrder ?? 0,
        createdById: actor.id,
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: created.projectId,
      entityType: 'epic',
      entityId: created.id,
      visibility: 'internal',
      text: buildEntityText('epic', {
        name: created.name,
        description: created.description,
      }),
    });
    this.realtime?.emitToProject(created.projectId, 'epic:updated', {
      projectId: created.projectId,
      epicId: created.id,
    });
    return created;
  }

  async update(id: string, dto: UpdateEpicDto, actor: AuthActor) {
    const epic = await this.prisma.epic.findUnique({ where: { id } });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    const updated = await this.prisma.epic.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        status: dto.status,
        priority: dto.priority,
        sortOrder: dto.sortOrder,
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: updated.projectId,
      entityType: 'epic',
      entityId: updated.id,
      visibility: 'internal',
      text: buildEntityText('epic', {
        name: updated.name,
        description: updated.description,
      }),
    });
    this.realtime?.emitToProject(updated.projectId, 'epic:updated', {
      projectId: updated.projectId,
      epicId: updated.id,
    });
    return updated;
  }

  async remove(id: string, actor: AuthActor) {
    const epic = await this.prisma.epic.findUnique({ where: { id } });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(epic.projectId, actor);
    await this.prisma.epic.delete({ where: { id } });
    this.embeddings?.deleteEntitySafe('epic', id);
    this.realtime?.emitToProject(epic.projectId, 'epic:updated', {
      projectId: epic.projectId,
      epicId: id,
    });
    return { deleted: true };
  }

  private normalizeEpicThread(t: any) {
    return {
      ...t,
      epic_id: t.epicId,
      section_type: 'general',
      created_by_type: t.createdByType,
      created_by_id: t.createdById,
      created_by_name: t.createdByName,
      created_at: t.createdAt,
      updated_at: t.updatedAt,
      messages: Array.isArray(t.messages)
        ? t.messages.map((m: any) => ({
            ...m,
            thread_id: m.threadId,
            author_type: m.authorType,
            author_id: m.authorId,
            author_name: m.authorName,
            created_at: m.createdAt,
          }))
        : [],
    };
  }

  async listFeedback(epicId: string, actor: AuthActor) {
    const epic = await this.prisma.epic.findUnique({ where: { id: epicId } });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    const rows = await this.prisma.epicFeedbackThread.findMany({
      where: { epicId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    return { threads: rows.map((t) => this.normalizeEpicThread(t)) };
  }

  async addFeedback(epicId: string, dto: CreateEpicFeedbackDto, actor: AuthActor) {
    const epic = await this.prisma.epic.findUnique({ where: { id: epicId } });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    const authorType =
      actor.actorType === 'client'
        ? 'client'
        : actor.actorType === 'team_user'
          ? 'team_user'
          : 'admin';

    if (dto.threadId) {
      const message = await this.prisma.epicFeedbackMessage.create({
        data: {
          threadId: dto.threadId,
          authorType,
          authorId: actor.id,
          authorName: actor.name,
          body: dto.body,
        },
      });
      const normalizedMsg = {
        ...message,
        thread_id: message.threadId,
        author_type: message.authorType,
        author_id: message.authorId,
        author_name: message.authorName,
        created_at: message.createdAt,
      };
      return { ...normalizedMsg, message: normalizedMsg };
    }

    const thread = await this.prisma.epicFeedbackThread.create({
      data: {
        epicId,
        createdByType: authorType,
        createdById: actor.id,
        createdByName: actor.name,
        messages: {
          create: {
            authorType,
            authorId: actor.id,
            authorName: actor.name,
            body: dto.body,
          },
        },
      },
      include: { messages: true },
    });
    const normalizedThread = this.normalizeEpicThread(thread);
    return { ...normalizedThread, thread: normalizedThread };
  }

  async updateFeedbackThread(
    epicId: string,
    threadId: string,
    dto: UpdateEpicFeedbackThreadDto,
    actor: AuthActor,
  ) {
    const epic = await this.prisma.epic.findUnique({ where: { id: epicId } });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    return this.prisma.epicFeedbackThread.update({
      where: { id: threadId },
      data: { status: dto.status },
    });
  }

  async deleteFeedbackMessage(epicId: string, messageId: string, actor: AuthActor) {
    const epic = await this.prisma.epic.findUnique({ where: { id: epicId } });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(epic.projectId, actor);
    await this.prisma.epicFeedbackMessage.delete({ where: { id: messageId } });
    return { deleted: true };
  }
}
