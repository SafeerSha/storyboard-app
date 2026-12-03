import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  BatchTasksDto,
  CreateTaskAttachmentDto,
  CreateTaskDto,
  CreateTaskNoteDto,
  UpdateTaskDto,
} from './tasks.dto.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async list(actor: AuthActor, projectId?: string) {
    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
      return this.prisma.task.findMany({
        where: { projectId },
        orderBy: { updatedAt: 'desc' },
      });
    }

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    return this.prisma.task.findMany({
      where: isAdmin
        ? undefined
        : {
            OR: [
              { project: { ownerId: actor.id } },
              { project: { projectTeamMembers: { some: { teamUserId: actor.id } } } },
            ],
          },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async create(dto: CreateTaskDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(dto.projectId, actor);
    return this.prisma.task.create({
      data: {
        projectId: dto.projectId,
        storyId: dto.storyId ?? null,
        title: dto.title,
        description: dto.description ?? '',
        status: dto.status ?? 'todo',
        priority: dto.priority ?? 'medium',
        category: dto.category ?? null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        assigneeId: dto.assigneeId ?? null,
        assigneeType: dto.assigneeType ?? null,
        assigneeName: dto.assigneeName ?? null,
        assignees: (dto.assignees ?? []) as Prisma.InputJsonValue,
        createdById: actor.id,
        createdByType: actor.actorType === 'super_admin' ? 'freelancer' : actor.actorType,
        createdByName: actor.name,
      },
    });
  }

  async findOne(id: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: {
        notes: { orderBy: { createdAt: 'asc' } },
        attachments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    return task;
  }

  async update(id: string, dto: UpdateTaskDto, actor: AuthActor) {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    return this.prisma.task.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        status: dto.status,
        priority: dto.priority,
        category: dto.category,
        dueDate:
          dto.dueDate === null
            ? null
            : dto.dueDate
              ? new Date(dto.dueDate)
              : undefined,
        assignees: dto.assignees as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async remove(id: string, actor: AuthActor) {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);
    await this.prisma.task.delete({ where: { id } });
    return { deleted: true };
  }

  async batchUpdate(dto: BatchTasksDto, actor: AuthActor) {
    const tasks = await this.prisma.task.findMany({
      where: { id: { in: dto.taskIds } },
      select: { id: true, projectId: true },
    });
    for (const projectId of new Set(tasks.map((t) => t.projectId))) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
    }

    const result = await this.prisma.task.updateMany({
      where: { id: { in: dto.taskIds } },
      data: {
        status: dto.status,
        priority: dto.priority,
      },
    });
    return { updatedCount: result.count };
  }

  async listNotes(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    return this.prisma.taskNote.findMany({
      where: { taskId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addNote(taskId: string, dto: CreateTaskNoteDto, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    return this.prisma.taskNote.create({
      data: {
        taskId,
        authorId: actor.id,
        authorType: actor.actorType === 'super_admin' ? 'freelancer' : actor.actorType,
        authorName: actor.name,
        content: dto.content,
      },
    });
  }

  async listAttachments(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    return this.prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addAttachment(taskId: string, dto: CreateTaskAttachmentDto, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    return this.prisma.taskAttachment.create({
      data: {
        taskId,
        name: dto.name,
        fileUrl: dto.fileUrl,
        fileKey: dto.fileKey ?? null,
        fileType: dto.fileType ?? null,
        fileSize: dto.fileSize !== undefined ? BigInt(dto.fileSize) : null,
        uploadedById: actor.id,
        uploadedByName: actor.name,
      },
    });
  }

  async removeAttachment(taskId: string, attachmentId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    await this.prisma.taskAttachment.deleteMany({ where: { id: attachmentId, taskId } });
    return { deleted: true };
  }

  async listAllMeetings(actor: AuthActor) {
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    return this.prisma.projectMeeting.findMany({
      where: isAdmin
        ? undefined
        : {
            OR: [
              { project: { ownerId: actor.id } },
              { project: { projectTeamMembers: { some: { teamUserId: actor.id } } } },
            ],
          },
      orderBy: { startAt: 'asc' },
    });
  }
}
