import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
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

  private normalizeStory<T extends Record<string, any>>(s: T) {
    return {
      ...s,
      project_id: s.projectId,
      epic_id: s.epicId ?? null,
      raw_requirement: s.rawRequirement ?? null,
      acceptance_criteria: s.acceptanceCriteria ?? [],
      story_type: s.storyType ?? 'feature',
      feature_branch: s.featureBranch ?? null,
      pull_request_url: s.pullRequestUrl ?? null,
      created_by_id: s.createdById ?? null,
      team_review_status: s.teamReviewStatus ?? 'pending',
      team_approved_by_id: s.teamApprovedById ?? null,
      team_approved_by_name: s.teamApprovedByName ?? null,
      team_approved_at: s.teamApprovedAt ?? null,
      client_review_status: s.clientReviewStatus ?? 'pending',
      client_approved_by_id: s.clientApprovedById ?? null,
      client_approved_by_name: s.clientApprovedByName ?? null,
      client_approved_at: s.clientApprovedAt ?? null,
      created_at: s.createdAt,
      updated_at: s.updatedAt,
    };
  }

  private normalizeThread(t: any) {
    return {
      ...t,
      story_id: t.storyId,
      section_type: t.sectionType,
      item_id: t.itemId ?? null,
      item_text: t.itemText ?? null,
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

  async list(projectId: string, actor: AuthActor, epicId?: string) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const rows = await this.prisma.story.findMany({
      where: { projectId, ...(epicId ? { epicId } : {}) },
      orderBy: { createdAt: 'asc' },
    });
    return { stories: rows.map((s) => this.normalizeStory(s)) };
  }

  private async syncEpicStatus(epicId: string | null | undefined): Promise<void> {
    if (!epicId) return;
    const stories = await this.prisma.story.findMany({
      where: { epicId },
      select: { status: true },
    });
    let nextStatus = 'backlog';
    if (stories.length > 0) {
      const statuses = stories.map((s) => (s.status || '').toLowerCase());
      if (statuses.every((st) => st === 'done' || st === 'completed')) {
        nextStatus = 'done';
      } else if (
        statuses.some(
          (st) =>
            st === 'active' ||
            st === 'in_development' ||
            st === 'review' ||
            st === 'changes_requested' ||
            st === 'done' ||
            st === 'completed',
        )
      ) {
        nextStatus = 'in_progress';
      } else {
        nextStatus = 'todo';
      }
    }
    await this.prisma.epic.updateMany({
      where: { id: epicId, status: { not: nextStatus } },
      data: { status: nextStatus },
    });
  }

  async create(dto: CreateStoryDto, actor: AuthActor) {
    const projectId = dto.projectId ?? dto.project_id;
    if (!projectId) {
      throw new BadRequestException('projectId must be a UUID');
    }
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const created = await this.prisma.story.create({
      data: {
        projectId,
        epicId: dto.epicId ?? dto.epic_id ?? null,
        rawRequirement: dto.rawRequirement ?? dto.raw_requirement ?? null,
        title: dto.title,
        description: dto.description ?? '',
        acceptanceCriteria: (dto.acceptanceCriteria ?? dto.acceptance_criteria ?? []) as Prisma.InputJsonValue,
        assumptions: (dto.assumptions ?? []) as Prisma.InputJsonValue,
        clarifications: (dto.clarifications ?? []) as Prisma.InputJsonValue,
        status: dto.status ?? 'new',
        storyType: dto.storyType ?? dto.story_type ?? 'feature',
        featureBranch: dto.featureBranch ?? dto.feature_branch ?? null,
        pullRequestUrl: dto.pullRequestUrl ?? dto.pull_request_url ?? null,
        createdById: actor.id,
      },
    });
    await this.syncEpicStatus(created.epicId);
    const normalized = this.normalizeStory(created);
    return { ...normalized, story: normalized };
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

    const epicId = dto.epicId !== undefined ? dto.epicId : dto.epic_id;
    const acceptanceCriteria =
      dto.acceptanceCriteria !== undefined ? dto.acceptanceCriteria : dto.acceptance_criteria;
    const storyType = dto.storyType !== undefined ? dto.storyType : dto.story_type;
    const featureBranch =
      dto.featureBranch !== undefined ? dto.featureBranch : dto.feature_branch;
    const pullRequestUrl =
      dto.pullRequestUrl !== undefined ? dto.pullRequestUrl : dto.pull_request_url;

    const [updated] = await this.prisma.$transaction([
      this.prisma.story.update({
        where: { id },
        data: {
          ...(epicId !== undefined ? { epicId } : {}),
          title: dto.title,
          description: dto.description,
          acceptanceCriteria: acceptanceCriteria as Prisma.InputJsonValue | undefined,
          assumptions: dto.assumptions as Prisma.InputJsonValue | undefined,
          clarifications: dto.clarifications as Prisma.InputJsonValue | undefined,
          status: dto.status,
          storyType,
          featureBranch,
          pullRequestUrl,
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
          snapshot: {
            title: existing.title,
            description: existing.description,
            epic_id: existing.epicId,
            acceptance_criteria: existing.acceptanceCriteria,
            assumptions: existing.assumptions,
            clarifications: existing.clarifications,
            status: existing.status,
            created_by: actor.id,
          } as Prisma.InputJsonValue,
          createdBy: actor.id,
        },
      }),
    ]);

    await this.syncEpicStatus(updated.epicId);
    if (existing.epicId && existing.epicId !== updated.epicId) {
      await this.syncEpicStatus(existing.epicId);
    }

    const normalized = this.normalizeStory(updated);
    return { ...normalized, story: normalized };
  }

  async remove(id: string, actor: AuthActor) {
    const existing = await this.prisma.story.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);
    await this.prisma.story.delete({ where: { id } });
    await this.syncEpicStatus(existing.epicId);
    return { deleted: true };
  }

  async listFeedback(storyId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const rows = await this.prisma.storyFeedbackThread.findMany({
      where: { storyId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    return { threads: rows.map((t) => this.normalizeThread(t)) };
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
      const message = await this.prisma.storyFeedbackMessage.create({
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

    const thread = await this.prisma.storyFeedbackThread.create({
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
    const normalizedThread = this.normalizeThread(thread);
    return { ...normalizedThread, thread: normalizedThread };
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
