import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  AddFeedbackMessageDto,
  CreateStoryDto,
  CreateStoryFeedbackDto,
  UpdateFeedbackThreadDto,
  UpdateStoryDto,
} from './stories.dto.js';

@Injectable()
export class StoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async list(projectId: string, actor: AuthActor, epicId?: string) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.story.findMany({
      where: { projectId, ...(epicId ? { epicId } : {}) },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(dto: CreateStoryDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(dto.projectId, actor);
    return this.prisma.story.create({
      data: {
        projectId: dto.projectId,
        epicId: dto.epicId ?? null,
        rawRequirement: dto.rawRequirement ?? null,
        title: dto.title,
        description: dto.description ?? '',
        acceptanceCriteria: (dto.acceptanceCriteria ?? []) as Prisma.InputJsonValue,
        assumptions: (dto.assumptions ?? []) as Prisma.InputJsonValue,
        clarifications: (dto.clarifications ?? []) as Prisma.InputJsonValue,
        status: dto.status ?? 'new',
        storyType: dto.storyType ?? 'feature',
        featureBranch: dto.featureBranch ?? null,
        pullRequestUrl: dto.pullRequestUrl ?? null,
        createdById: actor.id,
      },
    });
  }

  async findOne(id: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({
      where: { id },
      include: {
        comments: { orderBy: { createdAt: 'asc' } },
        reviewers: {
          include: { teamUser: { select: { id: true, name: true, username: true } } },
        },
      },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);
    return story;
  }

  async update(id: string, dto: UpdateStoryDto, actor: AuthActor) {
    const existing = await this.prisma.story.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    const latestRev = await this.prisma.storyRevision.findFirst({
      where: { storyId: id },
      orderBy: { revisionNumber: 'desc' },
    });

    const [updated] = await this.prisma.$transaction([
      this.prisma.story.update({
        where: { id },
        data: {
          epicId: dto.epicId,
          title: dto.title,
          description: dto.description,
          acceptanceCriteria: dto.acceptanceCriteria as Prisma.InputJsonValue | undefined,
          assumptions: dto.assumptions as Prisma.InputJsonValue | undefined,
          clarifications: dto.clarifications as Prisma.InputJsonValue | undefined,
          status: dto.status,
          storyType: dto.storyType,
          featureBranch: dto.featureBranch,
          pullRequestUrl: dto.pullRequestUrl,
        },
      }),
      this.prisma.storyRevision.create({
        data: {
          storyId: id,
          revisionNumber: (latestRev?.revisionNumber ?? 0) + 1,
          title: existing.title,
          description: existing.description,
          epicId: existing.epicId,
          acceptanceCriteria: existing.acceptanceCriteria as Prisma.InputJsonValue,
          assumptions: existing.assumptions as Prisma.InputJsonValue,
          clarifications: existing.clarifications as Prisma.InputJsonValue,
          status: existing.status,
          createdBy: actor.id,
        },
      }),
    ]);

    return updated;
  }

  async remove(id: string, actor: AuthActor) {
    const existing = await this.prisma.story.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);
    await this.prisma.story.delete({ where: { id } });
    return { deleted: true };
  }

  async listFeedback(storyId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    return this.prisma.storyFeedbackThread.findMany({
      where: { storyId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addFeedback(storyId: string, dto: CreateStoryFeedbackDto, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const authorType =
      actor.actorType === 'client'
        ? 'client'
        : actor.actorType === 'team_user'
          ? 'team_user'
          : 'freelancer';

    if (dto.threadId) {
      return this.prisma.storyFeedbackMessage.create({
        data: {
          threadId: dto.threadId,
          authorType,
          authorId: actor.id,
          authorName: actor.name,
          body: dto.body,
        },
      });
    }

    return this.prisma.storyFeedbackThread.create({
      data: {
        storyId,
        sectionType: dto.sectionType ?? 'general',
        itemId: dto.itemId ?? null,
        itemText: dto.itemText ?? null,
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
  }

  async deleteFeedbackMessage(storyId: string, messageId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(story.projectId, actor);
    await this.prisma.storyFeedbackMessage.delete({ where: { id: messageId } });
    return { deleted: true };
  }

  async listReviewers(storyId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);
    return this.prisma.storyReviewer.findMany({
      where: { storyId },
      include: {
        teamUser: { select: { id: true, name: true, username: true, role: true } },
      },
    });
  }

  async assignReviewer(storyId: string, teamUserId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(story.projectId, actor);
    return this.prisma.storyReviewer.upsert({
      where: { storyId_teamUserId: { storyId, teamUserId } },
      create: { storyId, teamUserId, assignedBy: actor.id },
      update: {},
    });
  }

  async removeReviewer(storyId: string, teamUserId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(story.projectId, actor);
    await this.prisma.storyReviewer.deleteMany({ where: { storyId, teamUserId } });
    return { removed: true };
  }

  async getFeedbackThread(threadId: string, actor: AuthActor) {
    const thread = await this.prisma.storyFeedbackThread.findUnique({
      where: { id: threadId },
      include: {
        story: { select: { projectId: true } },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!thread) throw new NotFoundException('Feedback thread not found');
    await this.projectAccess.assertProjectAccess(thread.story.projectId, actor);
    return thread;
  }

  async updateFeedbackThread(threadId: string, dto: UpdateFeedbackThreadDto, actor: AuthActor) {
    const thread = await this.prisma.storyFeedbackThread.findUnique({
      where: { id: threadId },
      include: { story: { select: { projectId: true } } },
    });
    if (!thread) throw new NotFoundException('Feedback thread not found');
    await this.projectAccess.assertProjectAccess(thread.story.projectId, actor);

    return this.prisma.storyFeedbackThread.update({
      where: { id: threadId },
      data: { status: dto.status },
    });
  }

  async addFeedbackMessage(threadId: string, dto: AddFeedbackMessageDto, actor: AuthActor) {
    const thread = await this.prisma.storyFeedbackThread.findUnique({
      where: { id: threadId },
      include: { story: { select: { projectId: true } } },
    });
    if (!thread) throw new NotFoundException('Feedback thread not found');
    await this.projectAccess.assertProjectAccess(thread.story.projectId, actor);

    const authorType =
      actor.actorType === 'client'
        ? 'client'
        : actor.actorType === 'team_user'
          ? 'team_user'
          : 'freelancer';

    return this.prisma.storyFeedbackMessage.create({
      data: {
        threadId,
        authorType,
        authorId: actor.id,
        authorName: actor.name,
        body: dto.body,
      },
    });
  }
}
