import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { StorageService } from '../../common/services/storage.service.js';
import {
  deleteAttachmentFile,
  readAttachmentFile,
  sanitizeAttachmentFileName,
  serializeAttachment,
  storeAttachmentFile,
  validateAttachmentUrl,
  validateUploadedAttachment,
  type UploadedAttachmentFile,
} from '../../common/utils/attachments.js';
import {
  diffFieldChanges,
  recordAuditEvent,
  serializeAuditEntry,
} from '../../common/utils/audit.js';
import {
  buildEntityText,
  EmbeddingsService,
} from '../../common/services/embeddings.service.js';
import { generateUniqueTrackingCode } from '../../common/utils/tracking-code.js';
import {
  buildCursorPage,
  type ParsedCursorPagination,
} from '../../common/utils/pagination.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  AddFeedbackMessageDto,
  CreateStoryAttachmentDto,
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
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly embeddings?: EmbeddingsService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  private readonly reviewerInclude = {
    reviewers: {
      include: {
        teamUser: { select: { id: true, name: true, username: true, email: true, role: true } },
      },
      orderBy: { createdAt: 'asc' as const },
    },
  };

  private async getActiveOrgReviewerMatcher(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true, organizationId: true },
    });
    if (!project?.organizationId) return null;

    const orgMembers = await this.prisma.organizationMember.findMany({
      where: { organizationId: project.organizationId, status: 'active' },
      select: {
        user: { select: { id: true, email: true, reqlyId: true } },
      },
    });
    const emails = new Set<string>();
    const usernames = new Set<string>();
    for (const m of orgMembers) {
      if (m.user.email) emails.add(m.user.email.toLowerCase().trim());
      if (m.user.reqlyId) usernames.add(m.user.reqlyId.toLowerCase().trim());
    }
    if (project.ownerId) {
      const owner = await this.prisma.freelancerProfile.findUnique({
        where: { id: project.ownerId },
        select: { email: true, reqlyId: true },
      });
      if (owner?.email) emails.add(owner.email.toLowerCase().trim());
      if (owner?.reqlyId) usernames.add(owner.reqlyId.toLowerCase().trim());
    }

    return (reviewer: any) => {
      const tu = reviewer?.teamUser;
      if (!tu) return false;
      const email = String(tu.email ?? '').toLowerCase().trim();
      const username = String(tu.username ?? '').toLowerCase().trim();
      return Boolean((email && emails.has(email)) || (username && usernames.has(username)));
    };
  }

  private normalizeStory<T extends Record<string, any>>(s: T) {
    const reviewers = Array.isArray(s.reviewers)
      ? s.reviewers
          .map((r: any) => {
            const tu = r.teamUser;
            if (tu) {
              return {
                id: tu.id,
                team_user_id: tu.id,
                name: tu.name || tu.username || 'Member',
                username: tu.username || '',
                role: tu.role || 'member',
              };
            }
            if (r.teamUserId) {
              return {
                id: r.teamUserId,
                team_user_id: r.teamUserId,
                name: r.name || r.username || 'Member',
                username: r.username || '',
                role: r.role || 'member',
              };
            }
            return null;
          })
          .filter(Boolean)
      : undefined;

    return {
      ...s,
      tracking_code: s.trackingCode ?? null,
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
      ...(reviewers !== undefined
        ? {
            reviewers,
            reviewer_ids: reviewers.map((r: any) => r.team_user_id),
          }
        : {}),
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

  async list(
    projectId: string,
    actor: AuthActor,
    epicId?: string,
    pagination?: ParsedCursorPagination,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const queryLimit = pagination?.limit;
    const [rawRows, isAllowedReviewer] = await Promise.all([
      this.prisma.story.findMany({
        where: { projectId, ...(epicId ? { epicId } : {}) },
        include: this.reviewerInclude,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        ...(queryLimit !== undefined ? { take: queryLimit + 1 } : {}),
        ...(pagination?.cursor ? { cursor: { id: pagination.cursor }, skip: 1 } : {}),
      }),
      this.getActiveOrgReviewerMatcher(projectId),
    ]);
    const page =
      queryLimit !== undefined ? buildCursorPage(rawRows, queryLimit) : null;
    const rows = page ? page.items : rawRows;
    const stories = rows.map((s) =>
      this.normalizeStory(
        isAllowedReviewer && Array.isArray(s.reviewers)
          ? { ...s, reviewers: s.reviewers.filter(isAllowedReviewer) }
          : s,
      ),
    );
    return page ? { stories, pagination: page.pagination } : { stories };
  }

  private async syncEpicStatus(epicId: string | null | undefined): Promise<void> {
    if (!epicId) return;
    const [epic, stories] = await Promise.all([
      this.prisma.epic.findUnique({
        where: { id: epicId },
        select: { status: true, projectId: true },
      }),
      this.prisma.story.findMany({
        where: { epicId },
        select: { status: true },
      }),
    ]);
    if (!epic) return;

    let nextStatus = 'backlog';
    if (stories.length > 0) {
      const statuses = stories.map((s) => (s.status || '').toLowerCase());
      if (
        statuses.every(
          (st) => st === 'done' || st === 'completed' || st === 'not_a_bug',
        )
      ) {
        // Move to QA once all stories complete or marked not a bug; preserve 'done' if QA already signed off.
        nextStatus = epic.status === 'done' ? 'done' : 'qa_review';
      } else if (
        statuses.some(
          (st) =>
            st === 'active' ||
            st === 'in_development' ||
            st === 'review' ||
            st === 'changes_requested' ||
            st === 'done' ||
            st === 'completed' ||
            st === 'not_a_bug',
        )
      ) {
        nextStatus = 'in_progress';
      } else {
        nextStatus = 'backlog';
      }
    }
    if (epic.status !== nextStatus) {
      await this.prisma.epic.update({
        where: { id: epicId },
        data: { status: nextStatus },
      });
      this.realtime?.emitToProject(epic.projectId, 'epic:updated', {
        projectId: epic.projectId,
        epicId,
        status: nextStatus,
      });
    }
  }

  async create(dto: CreateStoryDto, actor: AuthActor) {
    const projectId = dto.projectId ?? dto.project_id;
    if (!projectId) {
      throw new BadRequestException('projectId must be a UUID');
    }
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const trackingCode = await generateUniqueTrackingCode(async (code) =>
      Boolean(await this.prisma.story.findUnique({ where: { trackingCode: code }, select: { id: true } })),
    );
    const created = await this.prisma.story.create({
      data: {
        projectId,
        trackingCode,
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
    this.embeddings?.syncEntitySafe({
      projectId: created.projectId,
      entityType: 'story',
      entityId: created.id,
      visibility: 'internal',
      text: buildEntityText('story', {
        title: created.title,
        rawRequirement: created.rawRequirement,
        description: created.description,
        acceptanceCriteria: created.acceptanceCriteria,
        assumptions: created.assumptions,
        clarifications: created.clarifications,
      }),
    });
    const normalized = this.normalizeStory(created);
    this.realtime?.emitToProject(created.projectId, 'story:created', {
      projectId: created.projectId,
      storyId: created.id,
      story: normalized,
    });
    await recordAuditEvent(this.prisma, {
      action: 'story.created',
      actor,
      targetType: 'story',
      targetId: created.id,
      details: {
        projectId: created.projectId,
        title: created.title,
        status: created.status,
        storyType: created.storyType,
        epicId: created.epicId ?? null,
        trackingCode: created.trackingCode ?? null,
      },
    });
    if (this.realtime && created.storyType === 'bug') {
      const proj = await this.prisma.project.findUnique({
        where: { id: created.projectId },
        select: { ownerId: true },
      });
      if (proj?.ownerId && proj.ownerId !== actor.id) {
        const codePrefix = created.trackingCode ? `#${created.trackingCode} ` : '';
        await this.realtime.notifyUser({
          userId: proj.ownerId,
          type: 'bug_raised',
          title: 'Bug Raised',
          message: `${actor.name} raised bug ${codePrefix}"${created.title}".`,
          link: `/project/${created.projectId}/stories/${created.id}`,
        });
      }
    }
    return { ...normalized, story: normalized };
  }

  async findOne(id: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({
      where: { id },
      include: {
        comments: { orderBy: { createdAt: 'asc' } },
        ...this.reviewerInclude,
      },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);
    const isAllowedReviewer = await this.getActiveOrgReviewerMatcher(story.projectId);
    const filteredStory =
      isAllowedReviewer && Array.isArray(story.reviewers)
        ? { ...story, reviewers: story.reviewers.filter(isAllowedReviewer) }
        : story;
    return this.normalizeStory(filteredStory);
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
        include: this.reviewerInclude,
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
    this.embeddings?.syncEntitySafe({
      projectId: updated.projectId,
      entityType: 'story',
      entityId: updated.id,
      visibility: 'internal',
      text: buildEntityText('story', {
        title: updated.title,
        rawRequirement: updated.rawRequirement,
        description: updated.description,
        acceptanceCriteria: updated.acceptanceCriteria,
        assumptions: updated.assumptions,
        clarifications: updated.clarifications,
      }),
    });

    const normalized = this.normalizeStory(updated);
    const changes = diffFieldChanges(
      existing as unknown as Record<string, unknown>,
      updated as unknown as Record<string, unknown>,
      [
        { key: 'title', label: 'Title' },
        { key: 'description', label: 'Description' },
        { key: 'status', label: 'Status' },
        { key: 'storyType', label: 'Type' },
        { key: 'epicId', label: 'Module / Epic' },
        { key: 'acceptanceCriteria', label: 'Acceptance Criteria' },
        { key: 'assumptions', label: 'Assumptions' },
        { key: 'clarifications', label: 'Clarifications' },
        { key: 'featureBranch', label: 'Feature Branch' },
        { key: 'pullRequestUrl', label: 'Pull Request URL' },
      ],
    );
    if (changes.length > 0) {
      await recordAuditEvent(this.prisma, {
        action: 'story.updated',
        actor,
        targetType: 'story',
        targetId: updated.id,
        details: {
          projectId: existing.projectId,
          title: updated.title,
          changes,
        },
      });
    }
    this.realtime?.emitToProject(existing.projectId, 'story:updated', {
      projectId: existing.projectId,
      storyId: updated.id,
      story: normalized,
    });
    if (
      this.realtime &&
      updated.status !== existing.status &&
      (updated.status === 'review' ||
        updated.status === 'done' ||
        updated.status === 'not_a_bug')
    ) {
      const proj = await this.prisma.project.findUnique({
        where: { id: existing.projectId },
        select: { ownerId: true },
      });
      if (proj?.ownerId && proj.ownerId !== actor.id) {
        const isBug = updated.storyType === 'bug';
        const codePrefix = updated.trackingCode ? `#${updated.trackingCode} ` : '';
        const statusText =
          updated.status === 'done'
            ? 'Done'
            : updated.status === 'not_a_bug'
              ? 'Not a Bug'
              : 'Review';
        await this.realtime.notifyUser({
          userId: proj.ownerId,
          type: isBug ? 'bug_status_updated' : 'story_status_updated',
          title: isBug
            ? `Bug Marked ${statusText}`
            : `Story Marked ${statusText}`,
          message: `${actor.name} moved ${codePrefix}"${updated.title}" to ${statusText}.`,
          link: `/project/${existing.projectId}/stories/${updated.id}`,
        });
      }
    }
    return { ...normalized, story: normalized };
  }

  async remove(id: string, actor: AuthActor) {
    const existing = await this.prisma.story.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);
    await this.prisma.story.delete({ where: { id } });
    await recordAuditEvent(this.prisma, {
      action: 'story.deleted',
      actor,
      targetType: 'story',
      targetId: id,
      details: {
        projectId: existing.projectId,
        title: existing.title,
        trackingCode: existing.trackingCode ?? null,
      },
    });
    this.embeddings?.deleteEntitySafe('story', id);
    await this.syncEpicStatus(existing.epicId);
    this.realtime?.emitToProject(existing.projectId, 'story:deleted', {
      projectId: existing.projectId,
      storyId: id,
    });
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
      await recordAuditEvent(this.prisma, {
        action: 'story.note_added',
        actor,
        targetType: 'story',
        targetId: storyId,
        details: {
          projectId: story.projectId,
          preview: dto.body.trim().slice(0, 140),
        },
      });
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
    await recordAuditEvent(this.prisma, {
      action: 'story.note_added',
      actor,
      targetType: 'story',
      targetId: storyId,
      details: {
        projectId: story.projectId,
        sectionType: dto.sectionType ?? 'general',
        preview: dto.body.trim().slice(0, 140),
      },
    });
    return { ...normalizedThread, thread: normalizedThread };
  }

  async deleteFeedbackMessage(storyId: string, messageId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(story.projectId, actor);
    const existing = await this.prisma.storyFeedbackMessage.findUnique({
      where: { id: messageId },
      select: { id: true, body: true },
    });
    await this.prisma.storyFeedbackMessage.delete({ where: { id: messageId } });
    await recordAuditEvent(this.prisma, {
      action: 'story.note_deleted',
      actor,
      targetType: 'story',
      targetId: storyId,
      details: {
        projectId: story.projectId,
        preview: existing?.body ? existing.body.trim().slice(0, 140) : undefined,
      },
    });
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

  private async resolveTeamUserForStory(projectId: string, candidateId: string) {
    const direct = await this.prisma.teamUser.findUnique({
      where: { id: candidateId },
      select: { id: true, name: true, username: true, email: true, role: true },
    });
    if (direct) return direct;

    // Fallback: candidateId may be a freelancer_profiles.id from project_members / org owner
    const profile = await this.prisma.freelancerProfile.findUnique({
      where: { id: candidateId },
      select: { id: true, name: true, reqlyId: true, email: true, role: true },
    });
    if (!profile) {
      throw new NotFoundException('User not found for story assignment');
    }

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true, organizationId: true },
    });
    const isOwner = project?.ownerId === profile.id;
    const isProjectMember = isOwner
      ? true
      : Boolean(
          await this.prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: profile.id } },
            select: { id: true },
          }),
        );
    const isOrgMember =
      isProjectMember || !project?.organizationId
        ? false
        : Boolean(
            await this.prisma.organizationMember.findFirst({
              where: {
                organizationId: project.organizationId,
                userId: profile.id,
                status: 'active',
              },
              select: { id: true },
            }),
          );

    if (!isOwner && !isProjectMember && !isOrgMember) {
      throw new BadRequestException(
        'Only members assigned to this project or its organization can be assigned to a story.',
      );
    }

    const existing = await this.prisma.teamUser.findFirst({
      where: {
        OR: [
          ...(profile.email
            ? [{ email: { equals: profile.email, mode: 'insensitive' as const } }]
            : []),
          ...(profile.reqlyId ? [{ username: profile.reqlyId }] : []),
        ],
      },
      select: { id: true, name: true, username: true, email: true, role: true },
    });
    if (existing) return existing;

    const baseUsername =
      (profile.reqlyId || profile.email?.split('@')[0] || 'member')
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '') || 'member';
    const usernameTaken = await this.prisma.teamUser.findUnique({
      where: { username: baseUsername },
      select: { id: true },
    });
    const username = usernameTaken
      ? `${baseUsername}-${profile.id.slice(0, 6)}`
      : baseUsername;

    // Synced shadow team_user row with an unusable random password hash.
    // Live Postgres requires team_users.owner_id (NOT NULL FK -> auth.users.id),
    // which NestJS-registered freelancer_profiles users may not have in auth.users.
    const candidateOwnerId = project?.ownerId || profile.id;
    const ownerCheck = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM auth.users WHERE id = ${candidateOwnerId}::uuid LIMIT 1
    `;
    let ownerIdForRow = ownerCheck[0]?.id;
    if (!ownerIdForRow) {
      const profileCheck = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM auth.users WHERE id = ${profile.id}::uuid LIMIT 1
      `;
      ownerIdForRow = profileCheck[0]?.id;
    }
    if (!ownerIdForRow) {
      const fallbackOwner = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1
      `;
      ownerIdForRow = fallbackOwner[0]?.id;
    }
    if (!ownerIdForRow) {
      throw new BadRequestException(
        'Cannot assign member: no legacy auth.users record available for team_users.owner_id.',
      );
    }

    const passwordHash = `synced-disabled:${randomBytes(32).toString('hex')}`;
    const roleForRow = profile.role === 'super_admin' ? 'admin' : 'member';
    const inserted = await this.prisma.$queryRaw<
      Array<{ id: string; name: string; username: string; email: string | null; role: string }>
    >`
      INSERT INTO public.team_users (name, username, email, role, password_hash, status, owner_id, project_id)
      VALUES (
        ${profile.name || username},
        ${username},
        ${profile.email || null},
        ${roleForRow},
        ${passwordHash},
        'active',
        ${ownerIdForRow}::uuid,
        ${projectId}::uuid
      )
      RETURNING id, name, username, email, role
    `;
    if (!inserted[0]) {
      throw new BadRequestException('Failed to create synced team member for story assignment.');
    }
    return inserted[0];
  }

  private async assertCanManageStoryAssignee(
    story: { projectId: string; createdById: string | null },
    actor: AuthActor,
  ) {
    if (story.createdById && story.createdById === actor.id) {
      await this.projectAccess.assertProjectAccess(story.projectId, actor);
      return;
    }
    await this.projectAccess.assertProjectOwnerOrAdmin(story.projectId, actor);
  }

  async assignReviewer(storyId: string, teamUserId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.assertCanManageStoryAssignee(story, actor);
    const resolvedTeamUser = await this.resolveTeamUserForStory(story.projectId, teamUserId);
    const row = await this.prisma.$transaction(async (tx) => {
      // Enforce single assignee per story
      await tx.storyReviewer.deleteMany({
        where: { storyId, teamUserId: { not: resolvedTeamUser.id } },
      });
      return tx.storyReviewer.upsert({
        where: { storyId_teamUserId: { storyId, teamUserId: resolvedTeamUser.id } },
        create: { storyId, teamUserId: resolvedTeamUser.id, assignedBy: actor.id },
        update: {},
      });
    });

    const publicReviewer = {
      id: resolvedTeamUser.id,
      team_user_id: resolvedTeamUser.id,
      name: resolvedTeamUser.name || resolvedTeamUser.username || 'Member',
      username: resolvedTeamUser.username || '',
      role: resolvedTeamUser.role || 'member',
    };

    // Realtime project room broadcast (no email leaked)
    this.realtime?.emitToProject(story.projectId, 'story:assigned', {
      projectId: story.projectId,
      storyId: story.id,
      reviewers: [publicReviewer],
      reviewer_ids: [resolvedTeamUser.id],
    });
    await recordAuditEvent(this.prisma, {
      action: 'story.reviewer_assigned',
      actor,
      targetType: 'story',
      targetId: story.id,
      details: {
        projectId: story.projectId,
        assigneeName: publicReviewer.name,
        assigneeUsername: publicReviewer.username,
      },
    });

    // Resolve assignee's real freelancer_profiles.id for in-app notification
    if (this.realtime) {
      const targetProfile = await this.prisma.freelancerProfile.findFirst({
        where: {
          OR: [
            { id: teamUserId },
            ...(resolvedTeamUser.email
              ? [{ email: { equals: resolvedTeamUser.email, mode: 'insensitive' as const } }]
              : []),
            ...(resolvedTeamUser.username
              ? [{ reqlyId: resolvedTeamUser.username }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (targetProfile && targetProfile.id !== actor.id) {
        const isBug = story.storyType === 'bug';
        const codePrefix = story.trackingCode ? `#${story.trackingCode} ` : '';
        await this.realtime.notifyUser({
          userId: targetProfile.id,
          type: isBug ? 'bug_assigned' : 'story_assigned',
          title: isBug ? 'Bug Assigned to You' : 'Story Assigned to You',
          message: `${actor.name} assigned you to ${codePrefix}"${story.title}".`,
          link: `/project/${story.projectId}/stories/${story.id}`,
        });
      }
    }

    return { ...row, teamUser: publicReviewer };
  }

  async removeReviewer(storyId: string, teamUserId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.assertCanManageStoryAssignee(story, actor);
    const deleted = await this.prisma.storyReviewer.deleteMany({
      where: { storyId, teamUserId },
    });
    if (deleted.count === 0) {
      const profile = await this.prisma.freelancerProfile.findUnique({
        where: { id: teamUserId },
        select: { email: true, reqlyId: true },
      });
      if (profile) {
        const synced = await this.prisma.teamUser.findFirst({
          where: {
            OR: [
              ...(profile.email
                ? [{ email: { equals: profile.email, mode: 'insensitive' as const } }]
                : []),
              ...(profile.reqlyId ? [{ username: profile.reqlyId }] : []),
            ],
          },
          select: { id: true },
        });
        if (synced) {
          await this.prisma.storyReviewer.deleteMany({
            where: { storyId, teamUserId: synced.id },
          });
        }
      }
    }
    this.realtime?.emitToProject(story.projectId, 'story:assigned', {
      projectId: story.projectId,
      storyId: story.id,
      reviewers: [],
      reviewer_ids: [],
    });
    await recordAuditEvent(this.prisma, {
      action: 'story.reviewer_removed',
      actor,
      targetType: 'story',
      targetId: story.id,
      details: {
        projectId: story.projectId,
        teamUserId,
      },
    });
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

    const updated = await this.prisma.storyFeedbackThread.update({
      where: { id: threadId },
      data: { status: dto.status },
    });
    await recordAuditEvent(this.prisma, {
      action:
        dto.status === 'resolved'
          ? 'story.feedback_resolved'
          : 'story.feedback_reopened',
      actor,
      targetType: 'story',
      targetId: thread.storyId,
      details: {
        projectId: thread.story.projectId,
        threadId,
      },
    });
    return updated;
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

    const message = await this.prisma.storyFeedbackMessage.create({
      data: {
        threadId,
        authorType,
        authorId: actor.id,
        authorName: actor.name,
        body: dto.body,
      },
    });
    await recordAuditEvent(this.prisma, {
      action: 'story.note_added',
      actor,
      targetType: 'story',
      targetId: thread.storyId,
      details: {
        projectId: thread.story.projectId,
        threadId,
        preview: dto.body.trim().slice(0, 140),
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

  async listAttachments(storyId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);
    const rows = await this.prisma.storyAttachment.findMany({
      where: { storyId },
      orderBy: { createdAt: 'desc' },
    });
    return { attachments: rows.map((a) => serializeAttachment(a)) };
  }

  async addAttachment(
    storyId: string,
    dto: CreateStoryAttachmentDto,
    actor: AuthActor,
    file?: UploadedAttachmentFile,
  ) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    if (file) {
      const validated = validateUploadedAttachment(file);
      const storageKey = await storeAttachmentFile(
        'stories',
        storyId,
        validated.ext,
        validated.buffer,
        validated.mimeType,
        this.storage,
      );
      const attachmentId = randomUUID();
      const downloadUrl = `/api/stories/${storyId}/attachments/${attachmentId}/download`;
      const created = await this.prisma.storyAttachment.create({
        data: {
          id: attachmentId,
          storyId,
          name: validated.fileName,
          fileUrl: downloadUrl,
          fileKey: storageKey,
          fileType: validated.mimeType,
          fileSize: BigInt(validated.buffer.length),
          uploadedById: actor.id,
          uploadedByName: actor.name,
        },
      });
      const serialized = serializeAttachment(created);
      await recordAuditEvent(this.prisma, {
        action: 'story.attachment_added',
        actor,
        targetType: 'story',
        targetId: storyId,
        details: {
          projectId: story.projectId,
          fileName: validated.fileName,
          fileType: validated.mimeType,
          fileSize: validated.buffer.length,
        },
      });
      return { ...serialized, attachment: serialized };
    }

    if (!dto.name || !dto.name.trim()) {
      throw new BadRequestException('name must be a string');
    }
    if (!dto.fileUrl || !dto.fileUrl.trim()) {
      throw new BadRequestException('fileUrl must be a string');
    }
    const safeUrl = validateAttachmentUrl(dto.fileUrl);
    const safeName = sanitizeAttachmentFileName(dto.name, 'bin');

    const created = await this.prisma.storyAttachment.create({
      data: {
        storyId,
        name: safeName,
        fileUrl: safeUrl,
        fileKey: dto.fileKey ?? null,
        fileType: dto.fileType ?? null,
        fileSize: dto.fileSize !== undefined ? BigInt(dto.fileSize) : null,
        uploadedById: actor.id,
        uploadedByName: actor.name,
      },
    });
    const serialized = serializeAttachment(created);
    await recordAuditEvent(this.prisma, {
      action: 'story.attachment_added',
      actor,
      targetType: 'story',
      targetId: storyId,
      details: {
        projectId: story.projectId,
        fileName: safeName,
      },
    });
    return { ...serialized, attachment: serialized };
  }

  async getHistory(storyId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, projectId: true },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const [auditRows, revisionRows] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { targetType: 'story', targetId: storyId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.storyRevision.findMany({
        where: { storyId },
        select: {
          id: true,
          revisionNumber: true,
          title: true,
          status: true,
          createdBy: true,
          createdAt: true,
        },
        orderBy: { revisionNumber: 'desc' },
        take: 30,
      }),
    ]);

    return {
      history: auditRows.map((row) => serializeAuditEntry(row)),
      revisions: revisionRows.map((r) => ({
        id: r.id,
        revisionNumber: r.revisionNumber,
        revision_number: r.revisionNumber,
        title: r.title,
        status: r.status,
        createdBy: r.createdBy,
        createdAt: r.createdAt,
        created_at: r.createdAt,
      })),
    };
  }

  async downloadAttachment(storyId: string, attachmentId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const attachment = await this.prisma.storyAttachment.findFirst({
      where: { id: attachmentId, storyId },
    });
    if (!attachment || !attachment.fileKey) {
      throw new NotFoundException('Attachment not found');
    }

    const file = await readAttachmentFile(
      attachment.fileKey,
      attachment.fileType,
      this.storage,
    );
    return { ...file, fileName: attachment.name };
  }

  async removeAttachment(storyId: string, attachmentId: string, actor: AuthActor) {
    const story = await this.prisma.story.findUnique({ where: { id: storyId } });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);
    const existing = await this.prisma.storyAttachment.findFirst({
      where: { id: attachmentId, storyId },
      select: { id: true, name: true, fileKey: true },
    });
    if (existing) {
      await this.prisma.storyAttachment.delete({ where: { id: existing.id } });
      await deleteAttachmentFile(existing.fileKey, this.storage);
      await recordAuditEvent(this.prisma, {
        action: 'story.attachment_removed',
        actor,
        targetType: 'story',
        targetId: storyId,
        details: {
          projectId: story.projectId,
          fileName: existing.name,
        },
      });
    }
    return { deleted: true };
  }
}
