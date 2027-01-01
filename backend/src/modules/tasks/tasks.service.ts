import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { generateUniqueTrackingCode } from '../../common/utils/tracking-code.js';
import {
  buildCursorPage,
  type ParsedCursorPagination,
} from '../../common/utils/pagination.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { randomUUID } from 'node:crypto';
import { AiService } from '../../common/services/ai.service.js';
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
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  BatchTasksDto,
  CreateManualTimeLogDto,
  CreateTaskAttachmentDto,
  CreateTaskDto,
  CreateTaskNoteDto,
  StartTimerDto,
  TaskAiSuggestDto,
  UpdateTaskDto,
  UpdateTaskNoteDto,
} from './tasks.dto.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly embeddings?: EmbeddingsService,
    @Optional() private readonly aiService?: AiService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  private isActorAssigneeOrCreator(
    task: {
      createdById?: string | null;
      assigneeId?: string | null;
      assigneeEmail?: string | null;
      assignees?: unknown;
    },
    actor: AuthActor,
  ): boolean {
    const actorEmail = (actor.email ?? '').toLowerCase().trim();
    const list = Array.isArray(task.assignees) ? task.assignees : [];
    const hasAssignee = Boolean(
      task.assigneeId ||
        (task.assigneeEmail && task.assigneeEmail.trim()) ||
        list.some((a) => a && typeof a === 'object' && ((a as any).id || (a as any).email)),
    );

    // If the task is assigned, ONLY the assignee may edit or start a timer.
    if (hasAssignee) {
      if (task.assigneeId && task.assigneeId === actor.id) return true;
      if (
        actorEmail &&
        task.assigneeEmail &&
        task.assigneeEmail.toLowerCase().trim() === actorEmail
      ) {
        return true;
      }
      for (const a of list) {
        if (!a || typeof a !== 'object') continue;
        const entry = a as { id?: string | null; email?: string | null };
        if (entry.id && entry.id === actor.id) return true;
        if (
          actorEmail &&
          entry.email &&
          entry.email.toLowerCase().trim() === actorEmail
        ) {
          return true;
        }
      }
      return false;
    }

    // Unassigned task: creator owns it until assigned.
    return Boolean(task.createdById && task.createdById === actor.id);
  }

  private assertCanModifyTask(
    task: {
      createdById?: string | null;
      assigneeId?: string | null;
      assigneeEmail?: string | null;
      assignees?: unknown;
    },
    actor: AuthActor,
  ): void {
    if (!this.isActorAssigneeOrCreator(task, actor)) {
      throw new ForbiddenException(
        'Read-only: only the task assignee or creator can edit or start a timer on this task.',
      );
    }
  }

  async list(
    actor: AuthActor,
    projectId?: string,
    storyId?: string,
    pagination?: ParsedCursorPagination,
  ) {
    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
    }

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const accessScope: Prisma.TaskWhereInput = projectId
      ? { projectId }
      : isAdmin
        ? {}
        : {
            OR: [
              { project: { ownerId: actor.id } },
              { project: { projectMembers: { some: { userId: actor.id } } } },
              { project: { projectTeamMembers: { some: { teamUserId: actor.id } } } },
            ],
          };
    const where: Prisma.TaskWhereInput = storyId
      ? { AND: [accessScope, { storyId }] }
      : accessScope;

    const queryLimit = pagination?.limit;
    const rawRows = await this.prisma.task.findMany({
      where,
      include: {
        project: { select: { id: true, name: true } },
        story: { select: { id: true, title: true, status: true } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...(queryLimit !== undefined ? { take: queryLimit + 1 } : {}),
      ...(pagination?.cursor ? { cursor: { id: pagination.cursor }, skip: 1 } : {}),
    });

    const page =
      queryLimit !== undefined ? buildCursorPage(rawRows, queryLimit) : null;
    const rawTasks = page ? page.items : rawRows;

    const taskIds = rawTasks.map((t) => t.id);
    const timeTotals =
      taskIds.length > 0
        ? await this.prisma.taskTimeLog.groupBy({
            by: ['taskId'],
            where: { taskId: { in: taskIds }, endedAt: { not: null } },
            _sum: { durationSeconds: true },
          })
        : [];
    const loggedSecondsMap = new Map(
      timeTotals.map((row) => [row.taskId, row._sum.durationSeconds ?? 0]),
    );

    const tasks = rawTasks.map((t) => {
      const multiAssignees =
        Array.isArray(t.assignees) && t.assignees.length > 0
          ? t.assignees
          : t.assigneeId
            ? [
                {
                  id: t.assigneeId,
                  name: t.assigneeName ?? 'Assignee',
                  type: t.assigneeType ?? 'freelancer',
                  email: null,
                },
              ]
            : [];
      const totalLoggedSeconds = loggedSecondsMap.get(t.id) ?? 0;
      const canEdit = this.isActorAssigneeOrCreator(
        {
          createdById: t.createdById,
          assigneeId: t.assigneeId,
          assigneeEmail: t.assigneeEmail,
          assignees: multiAssignees,
        },
        actor,
      );

      return {
        ...t,
        tracking_code: t.trackingCode ?? null,
        project_id: t.projectId,
        story_id: t.storyId,
        due_date: t.dueDate,
        assignee_id: t.assigneeId,
        assignee_type: t.assigneeType,
        assignee_name: t.assigneeName,
        created_by_id: t.createdById,
        created_by_type: t.createdByType,
        created_by_name: t.createdByName,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
        category: t.category ?? null,
        assignees: multiAssignees,
        can_edit: canEdit,
        canEdit,
        is_mine: canEdit,
        totalLoggedSeconds,
        total_logged_seconds: totalLoggedSeconds,
      };
    });

    return page ? { tasks, pagination: page.pagination } : { tasks };
  }

  private async assertAssigneesBelongToProjectOrg(
    projectId: string,
    assigneeIds: Array<string | null | undefined>,
  ): Promise<void> {
    const uniqueIds = [
      ...new Set(assigneeIds.filter((id): id is string => Boolean(id && id.trim()))),
    ];
    if (uniqueIds.length === 0) return;

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { organizationId: true },
    });
    if (!project?.organizationId) return;

    const activeMembers = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: project.organizationId,
        userId: { in: uniqueIds },
        status: 'active',
      },
      select: { userId: true },
    });

    const allowedIds = new Set(activeMembers.map((m) => m.userId));
    let disallowedIds = uniqueIds.filter((id) => !allowedIds.has(id));

    // Resolve shadow team_users IDs (from story.reviewers) against active org members
    if (disallowedIds.length > 0 && typeof this.prisma.teamUser?.findMany === 'function') {
      const teamUsers = await this.prisma.teamUser.findMany({
        where: { id: { in: disallowedIds } },
        select: { id: true, email: true, username: true },
      });
      if (teamUsers.length > 0) {
        const orgMembersWithProfiles = await this.prisma.organizationMember.findMany({
          where: { organizationId: project.organizationId, status: 'active' },
          select: {
            user: { select: { id: true, email: true, reqlyId: true } },
          },
        });
        const orgEmails = new Set<string>();
        const orgUsernames = new Set<string>();
        for (const m of orgMembersWithProfiles) {
          if (m.user?.email) orgEmails.add(m.user.email.toLowerCase().trim());
          if (m.user?.reqlyId) orgUsernames.add(m.user.reqlyId.toLowerCase().trim());
        }
        for (const tu of teamUsers) {
          const email = (tu.email || '').toLowerCase().trim();
          const username = (tu.username || '').toLowerCase().trim();
          if ((email && orgEmails.has(email)) || (username && orgUsernames.has(username))) {
            allowedIds.add(tu.id);
          }
        }
        disallowedIds = uniqueIds.filter((id) => !allowedIds.has(id));
      }
    }

    if (disallowedIds.length > 0) {
      throw new ForbiddenException(
        'Only active members of the project organization can be assigned to tasks.',
      );
    }
  }

  async create(dto: CreateTaskDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(dto.projectId, actor);

    const requestedAssigneeIds = [
      dto.assigneeId,
      ...(Array.isArray(dto.assignees)
        ? dto.assignees.map((a) => (a as { id?: string } | null)?.id)
        : []),
    ];
    await this.assertAssigneesBelongToProjectOrg(dto.projectId, requestedAssigneeIds);

    const trackingCode = await generateUniqueTrackingCode(async (code) =>
      Boolean(await this.prisma.task.findUnique({ where: { trackingCode: code }, select: { id: true } })),
    );

    const created = await this.prisma.task.create({
      data: {
        projectId: dto.projectId,
        storyId: dto.storyId ?? null,
        trackingCode,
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
    const normalized = {
      ...created,
      tracking_code: created.trackingCode ?? null,
      project_id: created.projectId,
      story_id: created.storyId,
      due_date: created.dueDate,
      assignee_id: created.assigneeId,
      assignee_type: created.assigneeType,
      assignee_name: created.assigneeName,
      created_by_id: created.createdById,
      created_by_type: created.createdByType,
      created_by_name: created.createdByName,
      created_at: created.createdAt,
      updated_at: created.updatedAt,
    };
    if (this.realtime && created.assigneeId && created.assigneeId !== actor.id) {
      const codePrefix = created.trackingCode ? `#${created.trackingCode} ` : '';
      await this.realtime.notifyUser({
        userId: created.assigneeId,
        type: 'task_assigned',
        title: 'Task Assigned to You',
        message: `${actor.name} assigned you to ${codePrefix}"${created.title}".`,
        link: `/project/${created.projectId}?taskId=${created.id}`,
      });
    }
    this.embeddings?.syncEntitySafe({
      projectId: created.projectId,
      entityType: 'task',
      entityId: created.id,
      visibility: 'internal',
      text: buildEntityText('task', {
        title: created.title,
        description: created.description,
        blockerReason: created.blockerReason,
      }),
    });
    this.realtime?.emitToProject(created.projectId, 'task:updated', {
      projectId: created.projectId,
      taskId: created.id,
    });
    await recordAuditEvent(this.prisma, {
      action: 'task.created',
      actor,
      targetType: 'task',
      targetId: created.id,
      details: {
        projectId: created.projectId,
        title: created.title,
        status: created.status,
        priority: created.priority,
        category: created.category ?? null,
        assigneeName: created.assigneeName ?? null,
        storyId: created.storyId ?? null,
        trackingCode: created.trackingCode ?? null,
      },
    });

    return { ...normalized, task: normalized };
  }

  async aiSuggest(dto: TaskAiSuggestDto, actor: AuthActor) {
    const project = await this.projectAccess.assertProjectAccess(dto.projectId, actor);

    if (!this.aiService?.isConfigured()) {
      throw new ServiceUnavailableException(
        'AI task suggestions are unavailable (GEMINI_API_KEY not configured).',
      );
    }

    const story = dto.storyId
      ? await this.prisma.story.findFirst({
          where: { id: dto.storyId, projectId: dto.projectId },
          select: { id: true, title: true, description: true },
        })
      : null;

    const mode = dto.mode ?? 'single';
    const rawPrompt = dto.prompt?.trim() ?? '';
    if (mode === 'single' && !rawPrompt && !story) {
      throw new BadRequestException('A task title or prompt is required.');
    }

    const sanitizePriority = (val: unknown): 'low' | 'medium' | 'high' | 'urgent' => {
      const p = String(val ?? '').toLowerCase().trim();
      return p === 'low' || p === 'high' || p === 'urgent' ? p : 'medium';
    };
    const sanitizeCategory = (
      val: unknown,
    ): 'frontend' | 'backend' | 'fullstack' | 'test' | null => {
      const c = String(val ?? '').toLowerCase().trim();
      return c === 'frontend' || c === 'backend' || c === 'fullstack' || c === 'test'
        ? c
        : null;
    };

    const aiPrompt =
      mode === 'single'
        ? [
            'You are a senior software project manager. Refine and expand this draft task into a clear, actionable task.',
            `Project: ${project.name}`,
            story ? `Linked Story: ${story.title}` : '',
            story?.description ? `Story Context: ${story.description.slice(0, 600)}` : '',
            dto.category ? `Preferred Category: ${dto.category}` : '',
            `Draft Task: ${rawPrompt || story?.title || ''}`,
            'Return ONLY valid JSON with keys:',
            '- title (string): clear, concise, action-oriented task title (max 120 chars)',
            '- description (string): structured description with Goal and concise bullet checklist steps',
            '- priority ("low" | "medium" | "high" | "urgent")',
            '- category ("frontend" | "backend" | "fullstack" | "test")',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            'Break down the following work into 3 to 6 concrete engineering tasks.',
            `Project: ${project.name}`,
            story ? `Story: ${story.title}` : '',
            story?.description ? `Story Description: ${story.description.slice(0, 800)}` : '',
            rawPrompt ? `Input: ${rawPrompt}` : '',
            'Return ONLY valid JSON array of objects with keys: title (string), description (string), priority ("low" | "medium" | "high" | "urgent"), category ("frontend" | "backend" | "fullstack" | "test").',
          ]
            .filter(Boolean)
            .join('\n');

    const raw = await this.aiService.generateText(aiPrompt);
    if (!raw) {
      throw new ServiceUnavailableException('AI returned an empty response. Please try again.');
    }

    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new ServiceUnavailableException('Could not parse AI task suggestion. Please try again.');
    }

    if (mode === 'single') {
      const rec =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {};
      const title = String(rec.title ?? rawPrompt).trim().slice(0, 200);
      const description = String(rec.description ?? '').trim().slice(0, 4000);
      if (!title && !description) {
        throw new ServiceUnavailableException('AI could not generate task details. Please try again.');
      }
      return {
        title,
        description,
        priority: sanitizePriority(rec.priority),
        category: sanitizeCategory(rec.category) ?? dto.category ?? null,
        projectId: dto.projectId,
        storyId: story?.id ?? dto.storyId ?? null,
      };
    }

    const items = Array.isArray(parsed) ? parsed : [];
    const suggestions = items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 10)
      .map((item) => ({
        title: String(item.title ?? '').trim().slice(0, 200),
        description: String(item.description ?? '').trim().slice(0, 2000),
        priority: sanitizePriority(item.priority),
        category: sanitizeCategory(item.category) ?? dto.category ?? null,
      }))
      .filter((item) => item.title.length > 0);

    return {
      suggestions,
      projectId: dto.projectId,
      storyId: story?.id ?? dto.storyId ?? null,
    };
  }

  async findOne(id: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, name: true } },
        story: { select: { id: true, title: true, status: true } },
        notes: { orderBy: { createdAt: 'asc' } },
        attachments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const multiAssignees =
      Array.isArray(task.assignees) && task.assignees.length > 0
        ? task.assignees
        : task.assigneeId
          ? [
              {
                id: task.assigneeId,
                name: task.assigneeName ?? 'Assignee',
                type: task.assigneeType ?? 'freelancer',
                email: task.assigneeEmail ?? null,
              },
            ]
          : [];

    const normalizedNotes = task.notes.map((n) => ({
      ...n,
      task_id: n.taskId,
      author_id: n.authorId,
      author_type: n.authorType,
      author_name: n.authorName,
      created_at: n.createdAt,
      updated_at: n.updatedAt,
    }));

    const normalizedAttachments = task.attachments.map((a) =>
      serializeAttachment(a),
    );

    return {
      task: {
        ...task,
        project_id: task.projectId,
        story_id: task.storyId,
        due_date: task.dueDate,
        assignee_id: task.assigneeId,
        assignee_type: task.assigneeType,
        assignee_name: task.assigneeName,
        assignee_email: task.assigneeEmail,
        created_by_id: task.createdById,
        created_by_type: task.createdByType,
        created_by_name: task.createdByName,
        created_at: task.createdAt,
        updated_at: task.updatedAt,
        category: task.category ?? null,
        assignees: multiAssignees,
        can_edit: this.isActorAssigneeOrCreator(
          {
            createdById: task.createdById,
            assigneeId: task.assigneeId,
            assigneeEmail: task.assigneeEmail,
            assignees: multiAssignees,
          },
          actor,
        ),
        canEdit: this.isActorAssigneeOrCreator(
          {
            createdById: task.createdById,
            assigneeId: task.assigneeId,
            assigneeEmail: task.assigneeEmail,
            assignees: multiAssignees,
          },
          actor,
        ),
        notes: normalizedNotes,
        attachments: normalizedAttachments,
        notes_count: normalizedNotes.length,
        attachments_count: normalizedAttachments.length,
      },
    };
  }

  async update(id: string, dto: UpdateTaskDto, actor: AuthActor) {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);
    this.assertCanModifyTask(existing, actor);

    const storyId = dto.storyId !== undefined ? dto.storyId : dto.story_id;
    const blockerReason =
      dto.blockerReason !== undefined ? dto.blockerReason : dto.blocker_reason;
    const dueDateRaw = dto.dueDate !== undefined ? dto.dueDate : dto.due_date;
    const assigneeId =
      dto.assigneeId !== undefined ? dto.assigneeId : dto.assignee_id;
    const assigneeType =
      dto.assigneeType !== undefined ? dto.assigneeType : dto.assignee_type;
    const assigneeName =
      dto.assigneeName !== undefined ? dto.assigneeName : dto.assignee_name;
    const assigneeEmail =
      dto.assigneeEmail !== undefined ? dto.assigneeEmail : dto.assignee_email;

    const data: Prisma.TaskUpdateInput = {
      title: dto.title,
      description: dto.description,
      status: dto.status,
      blockerReason,
      priority: dto.priority,
      category: dto.category,
      story:
        storyId === undefined
          ? undefined
          : storyId
            ? { connect: { id: storyId } }
            : { disconnect: true },
      dueDate:
        dueDateRaw === undefined
          ? undefined
          : dueDateRaw
            ? new Date(dueDateRaw)
            : null,
    };

    if (Array.isArray(dto.assignees)) {
      const requestedIds = dto.assignees.map((a) => (a as { id?: string } | null)?.id);
      await this.assertAssigneesBelongToProjectOrg(existing.projectId, requestedIds);

      const primary = dto.assignees[0] as
        | { id?: string; type?: string; name?: string; email?: string | null }
        | undefined;
      data.assignees = dto.assignees as Prisma.InputJsonValue;
      data.assigneeId = primary?.id ?? null;
      data.assigneeType = primary?.type ?? null;
      data.assigneeName = primary?.name ?? null;
      data.assigneeEmail = primary?.email ?? null;
    } else if (assigneeId !== undefined) {
      const normalizedId = assigneeId || null;
      if (normalizedId) {
        await this.assertAssigneesBelongToProjectOrg(existing.projectId, [normalizedId]);
      }
      const normalizedType = normalizedId ? (assigneeType ?? null) : null;
      const normalizedName = normalizedId ? (assigneeName ?? null) : null;
      const normalizedEmail = normalizedId ? (assigneeEmail ?? null) : null;
      data.assigneeId = normalizedId;
      data.assigneeType = normalizedType;
      data.assigneeName = normalizedName;
      data.assigneeEmail = normalizedEmail;
      data.assignees = (normalizedId
        ? [
            {
              id: normalizedId,
              name: normalizedName ?? 'Assignee',
              type: normalizedType ?? 'freelancer',
              email: normalizedEmail,
            },
          ]
        : []) as Prisma.InputJsonValue;
    } else {
      if (assigneeType !== undefined) data.assigneeType = assigneeType || null;
      if (assigneeName !== undefined) data.assigneeName = assigneeName || null;
      if (assigneeEmail !== undefined) data.assigneeEmail = assigneeEmail || null;
    }

    const updated = await this.prisma.task.update({
      where: { id },
      data,
    });

    const normalized = {
      ...updated,
      tracking_code: updated.trackingCode ?? null,
      project_id: updated.projectId,
      story_id: updated.storyId,
      due_date: updated.dueDate,
      assignee_id: updated.assigneeId,
      assignee_type: updated.assigneeType,
      assignee_name: updated.assigneeName,
      assignee_email: updated.assigneeEmail,
      created_by_id: updated.createdById,
      created_by_type: updated.createdByType,
      created_by_name: updated.createdByName,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    };

    if (this.realtime) {
      const codePrefix = updated.trackingCode ? `#${updated.trackingCode} ` : '';
      const taskLink = `/project/${updated.projectId}?taskId=${updated.id}`;

      // Notify new assignee on reassignment
      if (
        updated.assigneeId &&
        updated.assigneeId !== existing.assigneeId &&
        updated.assigneeId !== actor.id
      ) {
        await this.realtime.notifyUser({
          userId: updated.assigneeId,
          type: 'task_assigned',
          title: 'Task Assigned to You',
          message: `${actor.name} assigned you to ${codePrefix}"${updated.title}".`,
          link: taskLink,
        });
      }

      // Notify project owner when task is marked done
      if (updated.status === 'done' && existing.status !== 'done') {
        const proj = await this.prisma.project.findUnique({
          where: { id: updated.projectId },
          select: { ownerId: true },
        });
        if (proj?.ownerId && proj.ownerId !== actor.id) {
          await this.realtime.notifyUser({
            userId: proj.ownerId,
            type: 'task_completed',
            title: 'Task Completed',
            message: `${actor.name} marked ${codePrefix}"${updated.title}" as done.`,
            link: taskLink,
          });
        }
      }
    }

    this.embeddings?.syncEntitySafe({
      projectId: updated.projectId,
      entityType: 'task',
      entityId: updated.id,
      visibility: 'internal',
      text: buildEntityText('task', {
        title: updated.title,
        description: updated.description,
        blockerReason: updated.blockerReason,
      }),
    });
    this.realtime?.emitToProject(updated.projectId, 'task:updated', {
      projectId: updated.projectId,
      taskId: updated.id,
    });

    const changes = diffFieldChanges(
      existing as unknown as Record<string, unknown>,
      updated as unknown as Record<string, unknown>,
      [
        { key: 'title', label: 'Title' },
        { key: 'description', label: 'Description' },
        { key: 'status', label: 'Status' },
        { key: 'blockerReason', label: 'Blocker Reason' },
        { key: 'priority', label: 'Priority' },
        { key: 'category', label: 'Category' },
        { key: 'dueDate', label: 'Due Date' },
        { key: 'storyId', label: 'Linked Story' },
        { key: 'assigneeName', label: 'Assignee' },
      ],
    );
    if (changes.length > 0) {
      await recordAuditEvent(this.prisma, {
        action: 'task.updated',
        actor,
        targetType: 'task',
        targetId: updated.id,
        details: {
          projectId: updated.projectId,
          title: updated.title,
          changes,
        },
      });
    }

    return { ...normalized, task: normalized };
  }

  async remove(id: string, actor: AuthActor) {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Task not found');
    if (existing.createdById && existing.createdById === actor.id) {
      await this.projectAccess.assertProjectAccess(existing.projectId, actor);
    } else {
      await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);
    }
    await this.prisma.task.delete({ where: { id } });
    await recordAuditEvent(this.prisma, {
      action: 'task.deleted',
      actor,
      targetType: 'task',
      targetId: id,
      details: {
        projectId: existing.projectId,
        title: existing.title,
        trackingCode: existing.trackingCode ?? null,
      },
    });
    this.embeddings?.deleteEntitySafe('task', id);
    this.realtime?.emitToProject(existing.projectId, 'task:updated', {
      projectId: existing.projectId,
      taskId: id,
    });
    return { deleted: true };
  }

  async batchUpdate(dto: BatchTasksDto, actor: AuthActor) {
    if (Array.isArray(dto.tasks) && dto.tasks.length > 0) {
      const projectId = dto.projectId ?? dto.project_id;
      if (!projectId) {
        throw new BadRequestException('projectId is required for batch task creation.');
      }
      await this.projectAccess.assertProjectAccess(projectId, actor);
      const batchAssigneeIds = dto.tasks.map(
        (t) => t.assigneeId ?? t.assignee_id ?? t.assignee?.id ?? null,
      );
      await this.assertAssigneesBelongToProjectOrg(projectId, batchAssigneeIds);
      const storyId = dto.storyId ?? dto.story_id ?? null;

      const createdTasks = await this.prisma.$transaction(
        dto.tasks.map((t) => {
          const due = t.dueDate ?? t.due_date;
          const assigneeId = t.assigneeId ?? t.assignee_id ?? t.assignee?.id ?? null;
          const assignees = t.assignee
            ? [{ id: t.assignee.id, name: t.assignee.name, type: t.assignee.type ?? 'team_user' }]
            : [];
          return this.prisma.task.create({
            data: {
              projectId,
              storyId,
              title: t.title,
              description: t.description ?? '',
              status: 'todo',
              priority: t.priority ?? 'medium',
              category: t.category ?? null,
              dueDate: due ? new Date(due) : null,
              assigneeId,
              assigneeType: t.assignee?.type ?? null,
              assigneeName: t.assignee?.name ?? null,
              assignees: assignees as Prisma.InputJsonValue,
              createdById: actor.id,
              createdByType: actor.actorType === 'super_admin' ? 'freelancer' : actor.actorType,
              createdByName: actor.name,
            },
          });
        }),
      );

      for (const createdTask of createdTasks) {
        this.realtime?.emitToProject(createdTask.projectId, 'task:updated', {
          projectId: createdTask.projectId,
          taskId: createdTask.id,
        });
      }
      return { tasks: createdTasks };
    }

    if (!dto.taskIds || dto.taskIds.length === 0) {
      throw new BadRequestException('taskIds or tasks array is required.');
    }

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
    for (const pid of new Set(tasks.map((t) => t.projectId))) {
      this.realtime?.emitToProject(pid, 'task:updated', { projectId: pid });
    }
    return { updatedCount: result.count };
  }

  async listNotes(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    const rows = await this.prisma.taskNote.findMany({
      where: { taskId },
      orderBy: { createdAt: 'asc' },
    });
    const notes = rows.map((n) => ({
      ...n,
      task_id: n.taskId,
      author_id: n.authorId,
      author_type: n.authorType,
      author_name: n.authorName,
      created_at: n.createdAt,
    }));
    return { notes };
  }

  async addNote(taskId: string, dto: CreateTaskNoteDto, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const note = await this.prisma.taskNote.create({
      data: {
        taskId,
        authorId: actor.id,
        authorType: actor.actorType === 'super_admin' ? 'freelancer' : actor.actorType,
        authorName: actor.name,
        content: dto.content,
      },
    });
    await recordAuditEvent(this.prisma, {
      action: 'task.note_added',
      actor,
      targetType: 'task',
      targetId: taskId,
      details: {
        projectId: task.projectId,
        preview: dto.content.trim().slice(0, 140),
      },
    });
    const normalized = {
      ...note,
      task_id: note.taskId,
      author_id: note.authorId,
      author_type: note.authorType,
      author_name: note.authorName,
      created_at: note.createdAt,
      updated_at: note.updatedAt,
    };
    return { ...normalized, note: normalized };
  }

  async updateNote(
    taskId: string,
    noteId: string,
    dto: UpdateTaskNoteDto,
    actor: AuthActor,
  ) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const existing = await this.prisma.taskNote.findFirst({
      where: { id: noteId, taskId },
    });
    if (!existing) throw new NotFoundException('Note not found');

    const isAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin && existing.authorId !== actor.id) {
      throw new ForbiddenException('Only the note author can edit this note.');
    }

    const trimmed = (dto.content ?? '').trim();
    if (!trimmed) {
      throw new BadRequestException('Note content cannot be empty.');
    }

    const updated = await this.prisma.taskNote.update({
      where: { id: existing.id },
      data: { content: trimmed },
    });

    if (existing.content !== trimmed) {
      await recordAuditEvent(this.prisma, {
        action: 'task.note_updated',
        actor,
        targetType: 'task',
        targetId: taskId,
        details: {
          projectId: task.projectId,
          noteId: existing.id,
          changes: diffFieldChanges(
            { content: existing.content },
            { content: trimmed },
            [{ key: 'content', label: 'Note' }],
          ),
        },
      });
    }

    const normalized = {
      ...updated,
      task_id: updated.taskId,
      author_id: updated.authorId,
      author_type: updated.authorType,
      author_name: updated.authorName,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    };
    return { ...normalized, note: normalized };
  }

  async listAttachments(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    const rows = await this.prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { createdAt: 'desc' },
    });
    return { attachments: rows.map((a) => serializeAttachment(a)) };
  }

  async addAttachment(
    taskId: string,
    dto: CreateTaskAttachmentDto,
    actor: AuthActor,
    file?: UploadedAttachmentFile,
  ) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    if (file) {
      const validated = validateUploadedAttachment(file);
      const storageKey = await storeAttachmentFile(
        'tasks',
        taskId,
        validated.ext,
        validated.buffer,
        validated.mimeType,
        this.storage,
      );
      const attachmentId = randomUUID();
      const downloadUrl = `/api/tasks/${taskId}/attachments/${attachmentId}/download`;
      const created = await this.prisma.taskAttachment.create({
        data: {
          id: attachmentId,
          taskId,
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
        action: 'task.attachment_added',
        actor,
        targetType: 'task',
        targetId: taskId,
        details: {
          projectId: task.projectId,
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

    const created = await this.prisma.taskAttachment.create({
      data: {
        taskId,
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
      action: 'task.attachment_added',
      actor,
      targetType: 'task',
      targetId: taskId,
      details: {
        projectId: task.projectId,
        fileName: safeName,
      },
    });
    return { ...serialized, attachment: serialized };
  }

  async getHistory(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const rows = await this.prisma.auditLog.findMany({
      where: { targetType: 'task', targetId: taskId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { history: rows.map((row) => serializeAuditEntry(row)) };
  }

  async downloadAttachment(taskId: string, attachmentId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const attachment = await this.prisma.taskAttachment.findFirst({
      where: { id: attachmentId, taskId },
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

  async removeAttachment(taskId: string, attachmentId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    const existing = await this.prisma.taskAttachment.findFirst({
      where: { id: attachmentId, taskId },
      select: { id: true, name: true, fileKey: true },
    });
    if (existing) {
      await this.prisma.taskAttachment.delete({ where: { id: existing.id } });
      await deleteAttachmentFile(existing.fileKey, this.storage);
      await recordAuditEvent(this.prisma, {
        action: 'task.attachment_removed',
        actor,
        targetType: 'task',
        targetId: taskId,
        details: {
          projectId: task.projectId,
          fileName: existing.name,
        },
      });
    }
    return { deleted: true };
  }

  async listAllMeetings(actor: AuthActor) {
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const rawMeetings = await this.prisma.projectMeeting.findMany({
      where: isAdmin
        ? undefined
        : {
            OR: [
              { project: { ownerId: actor.id } },
              { project: { projectTeamMembers: { some: { teamUserId: actor.id } } } },
            ],
          },
      include: {
        project: { select: { id: true, name: true, description: true } },
      },
      orderBy: { startAt: 'asc' },
    });

    const meetings = rawMeetings.map((m) => ({
      ...m,
      project_id: m.projectId,
      meeting_type: m.meetingType,
      meeting_url: m.meetingUrl,
      start_at: m.startAt,
      end_at: m.endAt,
      invitation_message: m.invitationMessage,
      internal_note: m.internalNote,
      cancellation_reason: m.cancellationReason,
      created_by_id: m.createdById,
      created_by_name: m.createdByName,
      created_by_type: m.createdByType,
      created_at: m.createdAt,
      updated_at: m.updatedAt,
      last_shared_at: m.lastSharedAt,
      last_shared_channel: m.lastSharedChannel,
      projectName: m.project?.name ?? 'Project Meeting',
      projects: m.project ?? null,
    }));

    return { meetings };
  }

  async getActiveTimer(actor: AuthActor) {
    const active = await this.prisma.taskTimeLog.findFirst({
      where: { actorId: actor.id, endedAt: null },
      orderBy: { startedAt: 'desc' },
      include: {
        task: {
          select: {
            id: true,
            title: true,
            projectId: true,
            project: { select: { id: true, name: true } },
          },
        },
      },
    });
    return { activeTimer: active };
  }

  async listTimeLogs(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const logs = await this.prisma.taskTimeLog.findMany({
      where: { taskId },
      orderBy: { startedAt: 'desc' },
    });

    const totalSeconds = logs.reduce(
      (sum, l) => sum + (l.endedAt ? l.durationSeconds : 0),
      0,
    );
    const activeLog =
      logs.find((l) => l.actorId === actor.id && l.endedAt === null) ?? null;

    return { logs, totalSeconds, activeLog };
  }

  async startTimer(taskId: string, dto: StartTimerDto, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: { project: { select: { id: true, name: true } } },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    this.assertCanModifyTask(task, actor);

    const now = new Date();
    const actorType =
      actor.actorType === 'super_admin' ? 'freelancer' : actor.actorType;

    const { created, stoppedTimers } = await this.prisma.$transaction(async (tx) => {
      const running = await tx.taskTimeLog.findMany({
        where: { actorId: actor.id, endedAt: null },
        include: { task: { select: { title: true } } },
      });
      const stopped: Array<{ id: string; taskId: string; taskTitle: string | null; durationSeconds: number }> = [];
      for (const item of running) {
        const elapsed = Math.max(
          1,
          Math.round((now.getTime() - item.startedAt.getTime()) / 1000),
        );
        await tx.taskTimeLog.update({
          where: { id: item.id },
          data: { endedAt: now, durationSeconds: elapsed },
        });
        stopped.push({
          id: item.id,
          taskId: item.taskId,
          taskTitle: item.task?.title ?? null,
          durationSeconds: elapsed,
        });
      }

      if (task.status === 'todo') {
        await tx.task.update({
          where: { id: taskId },
          data: { status: 'in_progress' },
        });
      }

      const newLog = await tx.taskTimeLog.create({
        data: {
          taskId,
          projectId: task.projectId,
          actorId: actor.id,
          actorType,
          actorName: actor.name,
          startedAt: now,
          endedAt: null,
          durationSeconds: 0,
          note: dto.note ?? null,
          isManual: false,
          billable: dto.billable ?? true,
        },
      });
      return { created: newLog, stoppedTimers: stopped };
    });

    this.realtime?.emitToProject(task.projectId, 'task:updated', {
      projectId: task.projectId,
      taskId: task.id,
    });

    return {
      stoppedTimers,
      activeTimer: {
        ...created,
        task: {
          id: task.id,
          title: task.title,
          projectId: task.projectId,
          project: task.project,
        },
      },
    };
  }

  async stopTimer(taskId: string, actor: AuthActor) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const active = await this.prisma.taskTimeLog.findFirst({
      where: { taskId, actorId: actor.id, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!active) return { stopped: null };

    const now = new Date();
    const durationSeconds = Math.max(
      1,
      Math.round((now.getTime() - active.startedAt.getTime()) / 1000),
    );
    const updated = await this.prisma.taskTimeLog.update({
      where: { id: active.id },
      data: { endedAt: now, durationSeconds },
    });
    this.realtime?.emitToProject(task.projectId, 'task:updated', {
      projectId: task.projectId,
      taskId: task.id,
    });

    return { stopped: updated };
  }

  async addManualTimeLog(
    taskId: string,
    dto: CreateManualTimeLogDto,
    actor: AuthActor,
  ) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);
    this.assertCanModifyTask(task, actor);

    const now = new Date();
    const startedAt = new Date(now.getTime() - dto.durationSeconds * 1000);
    const actorType =
      actor.actorType === 'super_admin' ? 'freelancer' : actor.actorType;

    const log = await this.prisma.taskTimeLog.create({
      data: {
        taskId,
        projectId: task.projectId,
        actorId: actor.id,
        actorType,
        actorName: actor.name,
        startedAt,
        endedAt: now,
        durationSeconds: dto.durationSeconds,
        note: dto.note ?? null,
        isManual: true,
        billable: dto.billable ?? true,
      },
    });

    return { log };
  }

  async removeTimeLog(taskId: string, logId: string, actor: AuthActor) {
    const log = await this.prisma.taskTimeLog.findUnique({
      where: { id: logId },
    });
    if (!log || log.taskId !== taskId) {
      throw new NotFoundException('Time log not found');
    }

    if (log.actorId !== actor.id) {
      try {
        await this.projectAccess.assertProjectOwnerOrAdmin(log.projectId, actor);
      } catch {
        throw new ForbiddenException('You can only delete your own time logs');
      }
    }

    await this.prisma.taskTimeLog.delete({ where: { id: logId } });
    return { deleted: true };
  }
}
