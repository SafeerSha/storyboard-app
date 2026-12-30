import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import {
  type EmbeddingEntityType,
  EmbeddingsService,
} from '../../common/services/embeddings.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

const SEARCH_ENTITY_TYPES: readonly EmbeddingEntityType[] = [
  'project',
  'story',
  'epic',
  'note',
  'task',
  'meeting',
  'inbox_item',
  'inbox_insight',
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EPIC_STATUSES = [
  'backlog',
  'todo',
  'in_progress',
  'qa_review',
  'done',
  'active',
] as const;

const STORY_STATUSES = [
  'new',
  'active',
  'done',
  'draft',
  'review',
  'changes_requested',
  'approved',
  'in_development',
  'completed',
] as const;

const PRIORITIES = ['low', 'medium', 'high'] as const;

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  {
    name: 'list_projects',
    description:
      'List all Reqly projects accessible to the authenticated user. Includes project status and summary counts of epics and stories.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['active', 'completed', 'archived', 'all'],
          default: 'active',
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
    },
  },
  {
    name: 'get_project_details',
    description:
      'Retrieve comprehensive details for a specific project by UUID, including story status metrics, assigned team members, and client portal status. If projectId is omitted, returns the list of accessible projects so the user can pick one.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'list_epics',
    description:
      'List all epics belonging to a specific project, ordered newest first, with priority and story counts. If projectId is omitted, returns the list of accessible projects so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        status: {
          type: 'string',
          enum: ['all', ...EPIC_STATUSES],
          default: 'all',
        },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
    },
  },
  {
    name: 'list_stories',
    description:
      'List user stories within a project, optionally filtered by epic, story lifecycle status, or dual-review status. If projectId is omitted, returns accessible projects so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        epicId: { type: 'string', format: 'uuid' },
        status: {
          type: 'string',
          enum: ['all', ...STORY_STATUSES],
          default: 'all',
        },
        teamReviewStatus: {
          type: 'string',
          enum: ['all', 'pending', 'approved', 'changes_requested'],
          default: 'all',
        },
        clientReviewStatus: {
          type: 'string',
          enum: ['all', 'pending', 'approved', 'changes_requested'],
          default: 'all',
        },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
    },
  },
  {
    name: 'get_story_details',
    description:
      'Retrieve full specification for a single story: acceptance criteria list, assumptions, clarifications, review approvals, and revision count. If storyId is omitted, returns accessible stories so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'get_pending_reviews',
    description:
      'Fetch stories currently awaiting review across one or all accessible projects.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        reviewType: {
          type: 'string',
          enum: ['team', 'client', 'any'],
          default: 'any',
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
    },
  },
  {
    name: 'get_epic_spec',
    description:
      'Retrieve a complete, agent-ready Spec Pack for an epic/module (overview, all stories, acceptance criteria checklists, assumptions, clarifications, readiness summary, and spec.md markdown). If epicId is omitted, returns accessible epics so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        epicId: { type: 'string', format: 'uuid' },
        projectId: { type: 'string', format: 'uuid' },
        format: {
          type: 'string',
          enum: ['both', 'markdown', 'json'],
          default: 'both',
        },
      },
    },
  },
  {
    name: 'create_epic',
    description:
      'Create a new epic within a Reqly project. If projectId is omitted, returns accessible projects so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string', maxLength: 5000 },
        priority: { type: 'string', enum: [...PRIORITIES], default: 'medium' },
        status: { type: 'string', enum: [...EPIC_STATUSES], default: 'backlog' },
        sortOrder: { type: 'integer', minimum: 0 },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_story',
    description:
      'Create a feature story under an epic in a Reqly project. If projectId or epicId is omitted, returns accessible projects or epics so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        epicId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 500 },
        description: { type: 'string', maxLength: 10000 },
        acceptanceCriteria: { type: 'array', items: { type: 'string' } },
        assumptions: { type: 'array', items: { type: 'string' } },
        clarifications: { type: 'array', items: { type: 'string' } },
        status: { type: 'string', enum: [...STORY_STATUSES], default: 'new' },
        storyType: { type: 'string', maxLength: 60 },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_story',
    description:
      "Update an existing story's title, description, acceptance criteria, assumptions, clarifications, epic, or status. Automatically records a revision snapshot and resets approved status to review on material edits. If storyId is omitted, returns accessible stories so the user can pick one first.",
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 500 },
        description: { type: 'string', maxLength: 10000 },
        acceptanceCriteria: { type: 'array', items: { type: 'string' } },
        assumptions: { type: 'array', items: { type: 'string' } },
        clarifications: { type: 'array', items: { type: 'string' } },
        epicId: { type: 'string', format: 'uuid' },
        status: { type: 'string', enum: [...STORY_STATUSES] },
      },
    },
  },
  {
    name: 'add_acceptance_criteria',
    description:
      'Append one or more acceptance criteria to an existing story, recording a revision snapshot. If storyId is omitted, returns accessible stories so the user can pick one first.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
        criteria: {
          oneOf: [
            { type: 'string', minLength: 1 },
            { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
          ],
        },
      },
      required: ['criteria'],
    },
  },
  {
    name: 'semantic_search',
    description:
      'Search accessible Reqly projects by meaning (vector similarity) across stories, epics, tasks, notes, meetings, and linked inbox items. Scoped strictly to projects authorized for the authenticated user.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 2, maxLength: 500 },
        projectId: { type: 'string', format: 'uuid' },
        entityTypes: {
          type: 'array',
          items: { type: 'string', enum: [...SEARCH_ENTITY_TYPES] },
        },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 8 },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_tasks',
    description:
      'List tasks across accessible projects with tracking codes, status, priority, blocker reason, assignees, due date, logged hours, and active timer state. Use for task lookups, "my tasks", stale tasks, blocked tasks, overdue tasks, or active timers.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        storyId: { type: 'string', format: 'uuid' },
        status: {
          type: 'string',
          enum: ['todo', 'in_progress', 'blocked', 'in_review', 'done'],
        },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
        },
        assigneeName: { type: 'string', maxLength: 120 },
        hasActiveTimer: { type: 'boolean' },
        staleDays: { type: 'integer', minimum: 1, maximum: 90 },
        search: { type: 'string', maxLength: 200 },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 40 },
      },
    },
  },
  {
    name: 'get_project_analytics',
    description:
      'Compute exact server-side progress and health metrics for a project: epic/story/bug/task counts by status, completion %, overdue tasks, stale in-progress tasks (3+ days idle with no timer), open bugs, running timers with elapsed minutes, and total logged hours.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'get_team_workload',
    description:
      'Compute exact per-person workload AND list the actual assigned tasks and open bugs grouped under each user (plus unassigned tasks), across one project or all accessible projects. Includes status, priority, running timer elapsed time, and total logged hours.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        includeItems: { type: 'boolean', default: true },
        status: {
          type: 'string',
          enum: ['todo', 'in_progress', 'blocked', 'in_review', 'done'],
        },
      },
    },
  },
  {
    name: 'list_meetings',
    description:
      'List recent and upcoming meetings across accessible projects with agenda, type, platform, start/end times, and status.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        status: { type: 'string', enum: ['scheduled', 'completed', 'cancelled'] },
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 12 },
      },
    },
  },
  {
    name: 'get_org_expenses_summary',
    description:
      'Get exact company expense totals (grouped by currency — never mixes INR/USD), this month spend, pending reimbursements, category breakdown, upcoming 30-day domain/VPS renewals, and recent expenses for organizations the user belongs to. Internal freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        category: {
          type: 'string',
          enum: [
            'domain',
            'vps',
            'hosting',
            'saas',
            'travel',
            'hardware',
            'marketing',
            'office',
            'legal',
            'other',
          ],
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 15 },
      },
    },
  },
];

@Injectable()
export class McpToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    @Optional() private readonly embeddings?: EmbeddingsService,
  ) {}

  private isSuperAdmin(actor: AuthActor): boolean {
    return actor.actorType === 'super_admin' || actor.role === 'super_admin';
  }

  private assertUuid(value: unknown, field: string): string {
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
      throw new BadRequestException(`Invalid ${field} UUID format`);
    }
    return value;
  }

  private clampInt(
    value: unknown,
    fallback: number,
    min: number,
    max: number,
  ): number {
    if (value === undefined || value === null) return fallback;
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
  }

  private asStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === 'string');
  }

  private accessibleProjectsWhere(actor: AuthActor) {
    if (this.isSuperAdmin(actor)) {
      return {};
    }
    return {
      OR: [
        { ownerId: actor.id },
        { projectMembers: { some: { userId: actor.id } } },
      ],
    };
  }

  async executeTool(
    name: string,
    rawArgs: unknown,
    actor: AuthActor,
  ): Promise<unknown> {
    const args =
      rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {};

    switch (name) {
      case 'list_projects':
        return this.listProjects(args, actor);
      case 'get_project_details':
        return this.getProjectDetails(args, actor);
      case 'list_epics':
        return this.listEpics(args, actor);
      case 'list_stories':
        return this.listStories(args, actor);
      case 'get_story_details':
        return this.getStoryDetails(args, actor);
      case 'get_pending_reviews':
        return this.getPendingReviews(args, actor);
      case 'get_epic_spec':
        return this.getEpicSpec(args, actor);
      case 'create_epic':
        return this.createEpic(args, actor);
      case 'create_story':
        return this.createStory(args, actor);
      case 'update_story':
        return this.updateStory(args, actor);
      case 'add_acceptance_criteria':
        return this.addAcceptanceCriteria(args, actor);
      case 'semantic_search':
        return this.semanticSearch(args, actor);
      case 'list_tasks':
        return this.listTasks(args, actor);
      case 'get_project_analytics':
        return this.getProjectAnalytics(args, actor);
      case 'get_team_workload':
        return this.getTeamWorkload(args, actor);
      case 'list_meetings':
        return this.listMeetings(args, actor);
      case 'get_org_expenses_summary':
        return this.getOrgExpensesSummary(args, actor);
      default:
        throw new BadRequestException(`Unknown MCP tool: ${name}`);
    }
  }

  private async semanticSearch(args: Record<string, unknown>, actor: AuthActor) {
    if (!this.embeddings) {
      throw new BadRequestException('Semantic search is not available.');
    }

    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (query.length < 2 || query.length > 500) {
      throw new BadRequestException('query must be between 2 and 500 characters');
    }

    let projectIds: string[];
    if (args.projectId !== undefined && args.projectId !== null) {
      const projectId = this.assertUuid(args.projectId, 'projectId');
      await this.projectAccess.assertProjectAccess(projectId, actor);
      projectIds = [projectId];
    } else {
      projectIds = await this.projectAccess.getAccessibleProjectIds(actor);
    }

    let entityTypes: EmbeddingEntityType[] | undefined;
    if (args.entityTypes !== undefined) {
      if (!Array.isArray(args.entityTypes)) {
        throw new BadRequestException('entityTypes must be an array of allowed types');
      }
      const allowed = new Set<string>(SEARCH_ENTITY_TYPES);
      const invalid = args.entityTypes.filter(
        (t) => typeof t !== 'string' || !allowed.has(t),
      );
      if (invalid.length > 0) {
        throw new BadRequestException('entityTypes contains invalid entity type');
      }
      entityTypes = args.entityTypes as EmbeddingEntityType[];
    }

    const limit = this.clampInt(args.limit, 8, 1, 20);
    const results = await this.embeddings.searchSimilar({
      query,
      projectIds,
      entityTypes,
      clientOnly: actor.actorType === 'client',
      limit,
    });

    return {
      query,
      count: results.length,
      results,
    };
  }

  private async listProjects(args: Record<string, unknown>, actor: AuthActor) {
    const status = typeof args.status === 'string' ? args.status : 'active';
    const limit = this.clampInt(args.limit, 20, 1, 50);
    const offset = this.clampInt(args.offset, 0, 0, 10_000);

    const allowedStatuses = ['active', 'completed', 'archived', 'all'];
    if (!allowedStatuses.includes(status)) {
      throw new BadRequestException('Invalid status filter');
    }

    const where = {
      ...this.accessibleProjectsWhere(actor),
      ...(status !== 'all' ? { status } : {}),
    };

    const [projects, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        select: {
          id: true,
          name: true,
          description: true,
          status: true,
          ownerId: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { epics: true, stories: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.project.count({ where }),
    ]);

    const projectIds = projects.map((p) => p.id);
    const approvedCounts =
      projectIds.length > 0
        ? await this.prisma.story.groupBy({
            by: ['projectId'],
            where: {
              projectId: { in: projectIds },
              status: { in: ['approved', 'done', 'completed'] },
            },
            _count: { _all: true },
          })
        : [];

    const approvedMap = new Map(
      approvedCounts.map((row) => [row.projectId, row._count._all]),
    );

    const items = projects.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      status: p.status,
      owner_id: p.ownerId,
      created_at: p.createdAt.toISOString(),
      updated_at: p.updatedAt.toISOString(),
      totalStories: p._count.stories,
      approvedStories: approvedMap.get(p.id) ?? 0,
      epicCount: p._count.epics,
    }));

    return {
      items,
      total,
      limit,
      offset,
      hasMore: offset + items.length < total,
    };
  }

  private async promptProjectSelection(toolName: string, actor: AuthActor) {
    const projects = await this.prisma.project.findMany({
      where: this.accessibleProjectsWhere(actor),
      select: {
        id: true,
        name: true,
        status: true,
        _count: { select: { epics: true, stories: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    if (projects.length === 0) {
      return {
        requiresSelection: false,
        message: 'No projects found for your account.',
        projects: [],
      };
    }

    return {
      requiresSelection: true,
      message: `Ask the user to select a project, then call ${toolName} again with the chosen projectId.`,
      projects: projects.map((p) => ({
        projectId: p.id,
        name: p.name,
        status: p.status,
        epicCount: p._count.epics,
        storyCount: p._count.stories,
      })),
    };
  }

  private async promptEpicSelection(
    toolName: string,
    actor: AuthActor,
    projectId?: string,
  ) {
    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
    }

    const epics = await this.prisma.epic.findMany({
      where: {
        project: this.accessibleProjectsWhere(actor),
        ...(projectId ? { projectId } : {}),
      },
      select: {
        id: true,
        projectId: true,
        name: true,
        status: true,
        priority: true,
        project: { select: { name: true } },
        _count: { select: { stories: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    if (epics.length === 0) {
      return {
        requiresSelection: false,
        message: 'No epics found for your accessible projects.',
        epics: [],
      };
    }

    return {
      requiresSelection: true,
      message: `Ask the user to select an epic, then call ${toolName} again with the chosen epicId (and projectId if required).`,
      epics: epics.map((e) => ({
        epicId: e.id,
        projectId: e.projectId,
        projectName: e.project.name,
        name: e.name,
        status: e.status,
        priority: e.priority,
        storyCount: e._count.stories,
      })),
    };
  }

  private async promptStorySelection(
    toolName: string,
    actor: AuthActor,
    projectId?: string,
  ) {
    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
    }

    const stories = await this.prisma.story.findMany({
      where: {
        project: this.accessibleProjectsWhere(actor),
        ...(projectId ? { projectId } : {}),
      },
      select: {
        id: true,
        projectId: true,
        epicId: true,
        title: true,
        status: true,
        project: { select: { name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    if (stories.length === 0) {
      return {
        requiresSelection: false,
        message: 'No stories found for your accessible projects.',
        stories: [],
      };
    }

    return {
      requiresSelection: true,
      message: `Ask the user to select a story, then call ${toolName} again with the chosen storyId.`,
      stories: stories.map((s) => ({
        storyId: s.id,
        projectId: s.projectId,
        projectName: s.project.name,
        epicId: s.epicId,
        title: s.title,
        status: s.status,
      })),
    };
  }

  private isMissing(value: unknown): boolean {
    return value === undefined || value === null || value === '';
  }

  private async getProjectDetails(
    args: Record<string, unknown>,
    actor: AuthActor,
  ) {
    if (args.projectId === undefined || args.projectId === null || args.projectId === '') {
      return this.promptProjectSelection('get_project_details', actor);
    }

    const projectId = this.assertUuid(args.projectId, 'projectId');
    const project = await this.projectAccess.assertProjectAccess(
      projectId,
      actor,
    );

    const [stories, epicCount, teamMemberships, activeClient] =
      await Promise.all([
        this.prisma.story.findMany({
          where: { projectId },
          select: {
            status: true,
            teamReviewStatus: true,
            clientReviewStatus: true,
          },
        }),
        this.prisma.epic.count({ where: { projectId } }),
        this.prisma.projectTeamMember.findMany({
          where: { projectId, teamUser: { status: 'active' } },
          select: {
            teamUser: { select: { id: true, name: true, role: true } },
          },
        }),
        this.prisma.client.findFirst({
          where: { projectId, status: 'active' },
          select: { id: true, name: true },
        }),
      ]);

    let approvedCount = 0;
    let pendingReviewCount = 0;
    let activeCount = 0;
    let newCount = 0;
    let doneCount = 0;

    for (const s of stories) {
      const st = (s.status || '').toLowerCase();
      if (st === 'approved' || st === 'done' || st === 'completed') {
        approvedCount += 1;
        doneCount += 1;
      } else if (st === 'active' || st === 'in_development') {
        activeCount += 1;
      } else if (st === 'new' || st === 'draft') {
        newCount += 1;
      }

      if (
        s.teamReviewStatus === 'pending' ||
        s.clientReviewStatus === 'pending' ||
        st === 'review'
      ) {
        pendingReviewCount += 1;
      }
    }

    return {
      id: project.id,
      name: project.name,
      description: project.description,
      status: project.status,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
      metrics: {
        totalStories: stories.length,
        approvedStories: approvedCount,
        pendingReviewStories: pendingReviewCount,
        activeStories: activeCount,
        newStories: newCount,
        doneStories: doneCount,
        epicCount,
      },
      teamMembers: teamMemberships.map((m) => ({
        id: m.teamUser.id,
        name: m.teamUser.name || 'Team Member',
        role: m.teamUser.role || 'member',
      })),
      client: {
        assigned: Boolean(activeClient),
        name: activeClient?.name ?? undefined,
      },
    };
  }

  private async listEpics(args: Record<string, unknown>, actor: AuthActor) {
    if (args.projectId === undefined || args.projectId === null || args.projectId === '') {
      return this.promptProjectSelection('list_epics', actor);
    }

    const projectId = this.assertUuid(args.projectId, 'projectId');
    await this.projectAccess.assertProjectAccess(projectId, actor);

    const status = typeof args.status === 'string' ? args.status : 'all';
    const limit = this.clampInt(args.limit, 50, 1, 100);
    const offset = this.clampInt(args.offset, 0, 0, 10_000);

    const where = {
      projectId,
      ...(status !== 'all' ? { status } : {}),
    };

    const [epics, total] = await Promise.all([
      this.prisma.epic.findMany({
        where,
        select: {
          id: true,
          projectId: true,
          name: true,
          description: true,
          status: true,
          priority: true,
          sortOrder: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { stories: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.epic.count({ where }),
    ]);

    return {
      items: epics.map((e) => ({
        id: e.id,
        projectId: e.projectId,
        name: e.name,
        description: e.description,
        status: e.status,
        priority: e.priority,
        sortOrder: e.sortOrder,
        storyCount: e._count.stories,
        createdAt: e.createdAt.toISOString(),
        updatedAt: e.updatedAt.toISOString(),
      })),
      total,
      limit,
      offset,
      hasMore: offset + epics.length < total,
    };
  }

  private async listStories(args: Record<string, unknown>, actor: AuthActor) {
    if (this.isMissing(args.projectId)) {
      return this.promptProjectSelection('list_stories', actor);
    }

    const projectId = this.assertUuid(args.projectId, 'projectId');
    await this.projectAccess.assertProjectAccess(projectId, actor);

    const epicId =
      args.epicId !== undefined ? this.assertUuid(args.epicId, 'epicId') : undefined;
    const status = typeof args.status === 'string' ? args.status : 'all';
    const teamReviewStatus =
      typeof args.teamReviewStatus === 'string' ? args.teamReviewStatus : 'all';
    const clientReviewStatus =
      typeof args.clientReviewStatus === 'string' ? args.clientReviewStatus : 'all';
    const limit = this.clampInt(args.limit, 50, 1, 100);
    const offset = this.clampInt(args.offset, 0, 0, 10_000);

    const where = {
      projectId,
      ...(epicId ? { epicId } : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(teamReviewStatus !== 'all' ? { teamReviewStatus } : {}),
      ...(clientReviewStatus !== 'all' ? { clientReviewStatus } : {}),
    };

    const [stories, total] = await Promise.all([
      this.prisma.story.findMany({
        where,
        select: {
          id: true,
          projectId: true,
          epicId: true,
          trackingCode: true,
          title: true,
          status: true,
          storyType: true,
          teamReviewStatus: true,
          clientReviewStatus: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.story.count({ where }),
    ]);

    return {
      items: stories.map((s) => ({
        ...s,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
      total,
      limit,
      offset,
      hasMore: offset + stories.length < total,
    };
  }

  private async getStoryDetails(
    args: Record<string, unknown>,
    actor: AuthActor,
  ) {
    if (this.isMissing(args.storyId)) {
      return this.promptStorySelection('get_story_details', actor);
    }

    const storyId = this.assertUuid(args.storyId, 'storyId');
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      include: {
        epic: { select: { id: true, name: true, priority: true } },
        _count: { select: { revisions: true } },
      },
    });
    if (!story) {
      throw new NotFoundException(`Story '${storyId}' not found`);
    }

    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    return {
      id: story.id,
      projectId: story.projectId,
      epicId: story.epicId,
      epic: story.epic,
      trackingCode: story.trackingCode,
      title: story.title,
      description: story.description,
      acceptanceCriteria: this.asStringArray(story.acceptanceCriteria),
      assumptions: this.asStringArray(story.assumptions),
      clarifications: this.asStringArray(story.clarifications),
      status: story.status,
      storyType: story.storyType,
      teamReviewStatus: story.teamReviewStatus,
      teamApprovedByName: story.teamApprovedByName,
      teamApprovedAt: story.teamApprovedAt?.toISOString() ?? null,
      clientReviewStatus: story.clientReviewStatus,
      clientApprovedByName: story.clientApprovedByName,
      clientApprovedAt: story.clientApprovedAt?.toISOString() ?? null,
      revisionCount: story._count.revisions,
      createdAt: story.createdAt.toISOString(),
      updatedAt: story.updatedAt.toISOString(),
    };
  }

  private async getPendingReviews(
    args: Record<string, unknown>,
    actor: AuthActor,
  ) {
    const projectId =
      args.projectId !== undefined
        ? this.assertUuid(args.projectId, 'projectId')
        : undefined;
    const reviewType =
      typeof args.reviewType === 'string' ? args.reviewType : 'any';
    const limit = this.clampInt(args.limit, 20, 1, 50);
    const offset = this.clampInt(args.offset, 0, 0, 10_000);

    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
    }

    const reviewFilter =
      reviewType === 'team'
        ? { teamReviewStatus: 'pending' }
        : reviewType === 'client'
          ? { clientReviewStatus: 'pending' }
          : {
              OR: [
                { teamReviewStatus: 'pending' },
                { clientReviewStatus: 'pending' },
                { status: 'review' },
              ],
            };

    const where = {
      project: this.accessibleProjectsWhere(actor),
      ...(projectId ? { projectId } : {}),
      ...reviewFilter,
    };

    const [stories, total] = await Promise.all([
      this.prisma.story.findMany({
        where,
        select: {
          id: true,
          projectId: true,
          epicId: true,
          title: true,
          status: true,
          teamReviewStatus: true,
          clientReviewStatus: true,
          updatedAt: true,
          project: { select: { name: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.story.count({ where }),
    ]);

    return {
      items: stories.map((s) => ({
        id: s.id,
        projectId: s.projectId,
        projectName: s.project.name,
        epicId: s.epicId,
        title: s.title,
        status: s.status,
        teamReviewStatus: s.teamReviewStatus,
        clientReviewStatus: s.clientReviewStatus,
        updatedAt: s.updatedAt.toISOString(),
      })),
      total,
      limit,
      offset,
      hasMore: offset + stories.length < total,
    };
  }

  private async getEpicSpec(args: Record<string, unknown>, actor: AuthActor) {
    if (this.isMissing(args.epicId)) {
      const projectId = !this.isMissing(args.projectId)
        ? this.assertUuid(args.projectId, 'projectId')
        : undefined;
      return this.promptEpicSelection('get_epic_spec', actor, projectId);
    }

    const epicId = this.assertUuid(args.epicId, 'epicId');
    const format = typeof args.format === 'string' ? args.format : 'both';

    const epic = await this.prisma.epic.findUnique({
      where: { id: epicId },
      include: {
        project: { select: { id: true, name: true } },
        stories: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!epic) {
      throw new NotFoundException(`Epic '${epicId}' not found`);
    }

    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    const normalizedStories = epic.stories.map((s) => ({
      id: s.id,
      trackingCode: s.trackingCode,
      title: s.title,
      description: s.description,
      status: s.status,
      storyType: s.storyType,
      acceptanceCriteria: this.asStringArray(s.acceptanceCriteria),
      assumptions: this.asStringArray(s.assumptions),
      clarifications: this.asStringArray(s.clarifications),
      teamReviewStatus: s.teamReviewStatus,
      clientReviewStatus: s.clientReviewStatus,
    }));

    const approvedStories = normalizedStories.filter(
      (s) =>
        s.status === 'approved' ||
        s.status === 'done' ||
        s.status === 'completed',
    ).length;

    const readiness = {
      totalStories: normalizedStories.length,
      approvedStories,
      openStories: normalizedStories.length - approvedStories,
      storiesWithoutCriteria: normalizedStories.filter(
        (s) => s.acceptanceCriteria.length === 0,
      ).length,
    };

    const lines: string[] = [
      `# ${epic.name}`,
      '',
      `- **Project:** ${epic.project.name} (\`${epic.project.id}\`)`,
      `- **Epic ID:** \`${epic.id}\``,
      `- **Priority:** ${epic.priority}`,
      `- **Status:** ${epic.status}`,
      '',
    ];
    if (epic.description) {
      lines.push('## Overview', '', epic.description, '');
    }
    lines.push(`## Stories (${normalizedStories.length})`, '');
    for (const st of normalizedStories) {
      lines.push(`### ${st.title}`);
      lines.push(
        `- **Story ID:** \`${st.id}\` | **Status:** \`${st.status}\``,
      );
      if (st.description) {
        lines.push('', st.description);
      }
      if (st.acceptanceCriteria.length > 0) {
        lines.push('', '**Acceptance Criteria**');
        for (const ac of st.acceptanceCriteria) {
          lines.push(`- [ ] ${ac}`);
        }
      }
      if (st.assumptions.length > 0) {
        lines.push('', '**Assumptions**');
        for (const a of st.assumptions) lines.push(`- ${a}`);
      }
      if (st.clarifications.length > 0) {
        lines.push('', '**Clarifications**');
        for (const c of st.clarifications) lines.push(`- ${c}`);
      }
      lines.push('');
    }

    const specMarkdown = lines.join('\n');
    const jsonData = {
      epic: {
        id: epic.id,
        projectId: epic.projectId,
        projectName: epic.project.name,
        name: epic.name,
        description: epic.description,
        priority: epic.priority,
        status: epic.status,
      },
      stories: normalizedStories,
    };

    if (format === 'markdown') {
      return { readiness, specMarkdown };
    }
    if (format === 'json') {
      return { readiness, ...jsonData };
    }
    return { readiness, ...jsonData, specMarkdown };
  }

  private async createEpic(args: Record<string, unknown>, actor: AuthActor) {
    if (this.isMissing(args.projectId)) {
      return this.promptProjectSelection('create_epic', actor);
    }

    const projectId = this.assertUuid(args.projectId, 'projectId');
    await this.projectAccess.assertProjectAccess(projectId, actor);

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title || title.length > 200) {
      throw new BadRequestException('title must be between 1 and 200 characters');
    }

    const description =
      typeof args.description === 'string'
        ? args.description.slice(0, 5000)
        : '';
    const priority =
      typeof args.priority === 'string' &&
      (PRIORITIES as readonly string[]).includes(args.priority)
        ? args.priority
        : 'medium';
    const status =
      typeof args.status === 'string' &&
      (EPIC_STATUSES as readonly string[]).includes(args.status)
        ? args.status
        : 'backlog';
    const sortOrder = this.clampInt(args.sortOrder, 0, 0, 100_000);

    const epic = await this.prisma.epic.create({
      data: {
        projectId,
        name: title,
        description,
        priority,
        status,
        sortOrder,
        createdById: actor.id,
      },
      select: {
        id: true,
        projectId: true,
        name: true,
        description: true,
        priority: true,
        status: true,
        sortOrder: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      ...epic,
      createdAt: epic.createdAt.toISOString(),
      updatedAt: epic.updatedAt.toISOString(),
    };
  }

  private async createStory(args: Record<string, unknown>, actor: AuthActor) {
    if (this.isMissing(args.projectId)) {
      return this.promptProjectSelection('create_story', actor);
    }

    const projectId = this.assertUuid(args.projectId, 'projectId');
    if (this.isMissing(args.epicId)) {
      return this.promptEpicSelection('create_story', actor, projectId);
    }

    const epicId = this.assertUuid(args.epicId, 'epicId');
    await this.projectAccess.assertProjectAccess(projectId, actor);

    const epic = await this.prisma.epic.findFirst({
      where: { id: epicId, projectId },
      select: { id: true },
    });
    if (!epic) {
      throw new NotFoundException(
        `Epic '${epicId}' not found in project '${projectId}'`,
      );
    }

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title || title.length > 500) {
      throw new BadRequestException('title must be between 1 and 500 characters');
    }

    const description =
      typeof args.description === 'string'
        ? args.description.slice(0, 10_000)
        : '';
    const status =
      typeof args.status === 'string' &&
      (STORY_STATUSES as readonly string[]).includes(args.status)
        ? args.status
        : 'new';
    const storyType =
      typeof args.storyType === 'string' && args.storyType.trim()
        ? args.storyType.trim().slice(0, 60)
        : 'feature';

    const story = await this.prisma.story.create({
      data: {
        projectId,
        epicId,
        title,
        description,
        acceptanceCriteria: this.asStringArray(args.acceptanceCriteria),
        assumptions: this.asStringArray(args.assumptions),
        clarifications: this.asStringArray(args.clarifications),
        status,
        storyType,
        createdById: actor.id,
      },
      select: {
        id: true,
        projectId: true,
        epicId: true,
        title: true,
        description: true,
        acceptanceCriteria: true,
        assumptions: true,
        clarifications: true,
        status: true,
        storyType: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      ...story,
      createdAt: story.createdAt.toISOString(),
      updatedAt: story.updatedAt.toISOString(),
    };
  }

  private async updateStory(args: Record<string, unknown>, actor: AuthActor) {
    if (this.isMissing(args.storyId)) {
      return this.promptStorySelection('update_story', actor);
    }

    const storyId = this.assertUuid(args.storyId, 'storyId');
    const existing = await this.prisma.story.findUnique({
      where: { id: storyId },
    });
    if (!existing) {
      throw new NotFoundException(`Story '${storyId}' not found`);
    }

    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    const data: Record<string, unknown> = {};
    let materialChange = false;

    if (args.title !== undefined) {
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title || title.length > 500) {
        throw new BadRequestException('title must be between 1 and 500 characters');
      }
      data.title = title;
      materialChange = materialChange || title !== existing.title;
    }
    if (args.description !== undefined) {
      if (typeof args.description !== 'string' || args.description.length > 10_000) {
        throw new BadRequestException('description must be a string up to 10000 chars');
      }
      data.description = args.description;
      materialChange = materialChange || args.description !== existing.description;
    }
    if (args.acceptanceCriteria !== undefined) {
      const arr = this.asStringArray(args.acceptanceCriteria);
      data.acceptanceCriteria = arr;
      materialChange = true;
    }
    if (args.assumptions !== undefined) {
      data.assumptions = this.asStringArray(args.assumptions);
      materialChange = true;
    }
    if (args.clarifications !== undefined) {
      data.clarifications = this.asStringArray(args.clarifications);
      materialChange = true;
    }
    if (args.epicId !== undefined) {
      const epicId = this.assertUuid(args.epicId, 'epicId');
      const targetEpic = await this.prisma.epic.findFirst({
        where: { id: epicId, projectId: existing.projectId },
        select: { id: true },
      });
      if (!targetEpic) {
        throw new NotFoundException('Target epic not found in this project');
      }
      data.epicId = epicId;
    }
    if (args.status !== undefined) {
      if (
        typeof args.status !== 'string' ||
        !(STORY_STATUSES as readonly string[]).includes(args.status)
      ) {
        throw new BadRequestException('Invalid story status');
      }
      data.status = args.status;
    }

    // Reset approved status back to review on material content edits.
    if (
      materialChange &&
      args.status === undefined &&
      existing.status === 'approved'
    ) {
      data.status = 'review';
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (materialChange) {
        const lastRev = await tx.storyRevision.findFirst({
          where: { storyId },
          orderBy: { revisionNumber: 'desc' },
          select: { revisionNumber: true },
        });
        await tx.storyRevision.create({
          data: {
            storyId,
            revisionNumber: (lastRev?.revisionNumber ?? 0) + 1,
            title: existing.title,
            description: existing.description,
            epicId: existing.epicId,
            acceptanceCriteria: existing.acceptanceCriteria ?? [],
            assumptions: existing.assumptions ?? [],
            clarifications: existing.clarifications ?? [],
            status: existing.status,
            createdBy: actor.id,
          },
        });
      }

      return tx.story.update({
        where: { id: storyId },
        data: data as any,
        select: {
          id: true,
          projectId: true,
          epicId: true,
          title: true,
          description: true,
          acceptanceCriteria: true,
          assumptions: true,
          clarifications: true,
          status: true,
          updatedAt: true,
        },
      });
    });

    return {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  private async addAcceptanceCriteria(
    args: Record<string, unknown>,
    actor: AuthActor,
  ) {
    if (this.isMissing(args.storyId)) {
      return this.promptStorySelection('add_acceptance_criteria', actor);
    }

    const storyId = this.assertUuid(args.storyId, 'storyId');
    const incoming = Array.isArray(args.criteria)
      ? args.criteria.filter(
          (item): item is string =>
            typeof item === 'string' && item.trim().length > 0,
        )
      : typeof args.criteria === 'string' && args.criteria.trim().length > 0
        ? [args.criteria.trim()]
        : [];

    if (incoming.length === 0) {
      throw new BadRequestException(
        'criteria must be a non-empty string or array of strings',
      );
    }

    const existing = await this.prisma.story.findUnique({
      where: { id: storyId },
    });
    if (!existing) {
      throw new NotFoundException(`Story '${storyId}' not found`);
    }

    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    const currentCriteria = this.asStringArray(existing.acceptanceCriteria);
    const mergedCriteria = [...currentCriteria, ...incoming.map((c) => c.trim())];

    const updated = await this.prisma.$transaction(async (tx) => {
      const lastRev = await tx.storyRevision.findFirst({
        where: { storyId },
        orderBy: { revisionNumber: 'desc' },
        select: { revisionNumber: true },
      });
      await tx.storyRevision.create({
        data: {
          storyId,
          revisionNumber: (lastRev?.revisionNumber ?? 0) + 1,
          title: existing.title,
          description: existing.description,
          epicId: existing.epicId,
          acceptanceCriteria: existing.acceptanceCriteria ?? [],
          assumptions: existing.assumptions ?? [],
          clarifications: existing.clarifications ?? [],
          status: existing.status,
          createdBy: actor.id,
        },
      });

      return tx.story.update({
        where: { id: storyId },
        data: {
          acceptanceCriteria: mergedCriteria,
          ...(existing.status === 'approved' ? { status: 'review' } : {}),
        },
        select: {
          id: true,
          title: true,
          acceptanceCriteria: true,
          status: true,
          updatedAt: true,
        },
      });
    });

    return {
      ...updated,
      addedCount: incoming.length,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  private extractTaskAssignees(task: {
    assigneeId?: string | null;
    assigneeName?: string | null;
    assignees?: unknown;
  }): Array<{ id: string; name: string }> {
    const raw = Array.isArray(task.assignees) ? task.assignees : [];
    const list = raw
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        const id = typeof rec.id === 'string' ? rec.id : '';
        if (!name && !id) return null;
        return { id: id || name.toLowerCase(), name: name || 'Member' };
      })
      .filter((item): item is { id: string; name: string } => item !== null);
    if (list.length === 0 && (task.assigneeId || task.assigneeName)) {
      const name = task.assigneeName?.trim() || 'Member';
      list.push({ id: task.assigneeId || name.toLowerCase(), name });
    }
    return list;
  }

  private formatHms(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  }

  private async resolveScopedProjectIds(
    projectIdArg: unknown,
    actor: AuthActor,
  ): Promise<string[]> {
    if (projectIdArg !== undefined && projectIdArg !== null && projectIdArg !== '') {
      const pid = this.assertUuid(projectIdArg, 'projectId');
      await this.projectAccess.assertProjectAccess(pid, actor);
      return [pid];
    }
    return this.projectAccess.getAccessibleProjectIds(actor);
  }

  private async listTasks(args: Record<string, unknown>, actor: AuthActor) {
    const projectIds = await this.resolveScopedProjectIds(args.projectId, actor);
    if (projectIds.length === 0) return { tasks: [], totalReturned: 0 };

    const limit = this.clampInt(args.limit, 40, 1, 100);
    const where: Record<string, unknown> = { projectId: { in: projectIds } };
    if (args.storyId) where.storyId = this.assertUuid(args.storyId, 'storyId');
    if (
      typeof args.status === 'string' &&
      ['todo', 'in_progress', 'blocked', 'in_review', 'done'].includes(args.status)
    ) {
      where.status = args.status;
    }
    if (
      typeof args.priority === 'string' &&
      ['low', 'medium', 'high', 'urgent'].includes(args.priority)
    ) {
      where.priority = args.priority;
    }
    const search = typeof args.search === 'string' ? args.search.trim().slice(0, 200) : '';
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { trackingCode: { contains: search.replace(/^#/, ''), mode: 'insensitive' } },
      ];
    }

    const tasks = await this.prisma.task.findMany({
      where: where as any,
      include: {
        project: { select: { name: true } },
        story: { select: { title: true, trackingCode: true, epic: { select: { name: true } } } },
        timeLogs: { select: { durationSeconds: true, startedAt: true, endedAt: true } },
      },
      orderBy: [{ updatedAt: 'desc' }],
      take: 250,
    });

    const nowMs = Date.now();
    const assigneeFilter =
      typeof args.assigneeName === 'string' ? args.assigneeName.trim().toLowerCase() : '';
    const staleDays =
      args.staleDays !== undefined ? this.clampInt(args.staleDays, 3, 1, 90) : null;
    const staleThresholdMs = staleDays ? staleDays * 24 * 60 * 60 * 1000 : null;
    const wantActiveTimer =
      typeof args.hasActiveTimer === 'boolean' ? args.hasActiveTimer : null;

    const mapped = tasks
      .map((t) => {
        const assignees = this.extractTaskAssignees(t);
        const completedSeconds = (t.timeLogs ?? []).reduce(
          (sum, l) => sum + (l.endedAt ? l.durationSeconds ?? 0 : 0),
          0,
        );
        const activeLog = (t.timeLogs ?? []).find((l) => !l.endedAt);
        const activeElapsedSeconds = activeLog
          ? Math.max(0, Math.floor((nowMs - activeLog.startedAt.getTime()) / 1000))
          : 0;
        const totalLoggedSeconds = completedSeconds + activeElapsedSeconds;
        const isOverdue = Boolean(
          t.dueDate && t.dueDate.getTime() < nowMs && t.status !== 'done',
        );
        const idleMs = nowMs - t.updatedAt.getTime();
        const isStale = t.status === 'in_progress' && !activeLog && idleMs > 3 * 24 * 60 * 60 * 1000;

        return {
          id: t.id,
          trackingCode: t.trackingCode ? `#${t.trackingCode}` : null,
          projectId: t.projectId,
          projectName: t.project?.name ?? null,
          storyTitle: t.story?.title ?? null,
          epicName: t.story?.epic?.name ?? null,
          title: t.title,
          status: t.status,
          priority: t.priority,
          blockerReason: t.blockerReason ?? null,
          assignees: assignees.map((a) => a.name),
          dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
          isOverdue,
          isStale,
          hasActiveTimer: Boolean(activeLog),
          activeTimerStartedAt: activeLog ? activeLog.startedAt.toISOString() : null,
          activeElapsedFormatted: activeLog ? this.formatHms(activeElapsedSeconds) : null,
          loggedHours: Number((totalLoggedSeconds / 3600).toFixed(2)),
          totalLoggedFormatted: this.formatHms(totalLoggedSeconds),
          updatedAt: t.updatedAt.toISOString(),
          _idleMs: idleMs,
        };
      })
      .filter((t) => {
        if (assigneeFilter && !t.assignees.some((n) => n.toLowerCase().includes(assigneeFilter))) {
          return false;
        }
        if (wantActiveTimer !== null && t.hasActiveTimer !== wantActiveTimer) return false;
        if (staleThresholdMs !== null && (t.status !== 'in_progress' || t.hasActiveTimer || t._idleMs < staleThresholdMs)) {
          return false;
        }
        return true;
      })
      .slice(0, limit)
      .map(({ _idleMs: _unused, ...rest }) => rest);

    return { tasks: mapped, totalReturned: mapped.length };
  }

  private async getProjectAnalytics(args: Record<string, unknown>, actor: AuthActor) {
    const projectId = this.assertUuid(args.projectId, 'projectId');
    const project = await this.projectAccess.assertProjectAccess(projectId, actor);

    const [epics, stories, tasks] = await Promise.all([
      this.prisma.epic.findMany({
        where: { projectId },
        select: { id: true, name: true, status: true },
      }),
      this.prisma.story.findMany({
        where: { projectId },
        select: { id: true, title: true, status: true, storyType: true, trackingCode: true },
      }),
      this.prisma.task.findMany({
        where: { projectId },
        select: {
          id: true,
          trackingCode: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          updatedAt: true,
          assigneeId: true,
          assigneeName: true,
          assignees: true,
          timeLogs: { select: { durationSeconds: true, startedAt: true, endedAt: true } },
        },
      }),
    ]);

    const nowMs = Date.now();
    const staleMs = 3 * 24 * 60 * 60 * 1000;
    const tasksByStatus: Record<string, number> = {};
    const storiesByStatus: Record<string, number> = {};
    let totalLoggedSeconds = 0;
    let overdueTasks = 0;
    let unassignedTasks = 0;
    const staleTasks: Array<{ code: string | null; title: string; idleDays: number }> = [];
    const activeTimers: Array<{ code: string | null; title: string; assignees: string[]; elapsedMinutes: number }> = [];

    for (const s of stories) {
      storiesByStatus[s.status] = (storiesByStatus[s.status] ?? 0) + 1;
    }

    const doneTaskCount = tasks.filter((t) => t.status === 'done').length;
    const doneStoryCount = stories.filter((s) => ['done', 'completed', 'approved'].includes(s.status)).length;
    const openBugs = stories.filter(
      (s) => s.storyType === 'bug' && !['done', 'completed', 'approved'].includes(s.status),
    );

    for (const t of tasks) {
      tasksByStatus[t.status] = (tasksByStatus[t.status] ?? 0) + 1;
      const assignees = this.extractTaskAssignees(t);
      if (assignees.length === 0) unassignedTasks++;
      if (t.dueDate && t.dueDate.getTime() < nowMs && t.status !== 'done') overdueTasks++;

      let activeLog: { startedAt: Date } | null = null;
      for (const l of t.timeLogs ?? []) {
        if (l.endedAt) totalLoggedSeconds += l.durationSeconds ?? 0;
        else activeLog = l;
      }
      if (activeLog) {
        const elapsedSec = Math.max(0, Math.floor((nowMs - activeLog.startedAt.getTime()) / 1000));
        totalLoggedSeconds += elapsedSec;
        activeTimers.push({
          code: t.trackingCode ? `#${t.trackingCode}` : null,
          title: t.title,
          assignees: assignees.map((a) => a.name),
          elapsedMinutes: Math.round(elapsedSec / 60),
        });
      } else if (t.status === 'in_progress' && nowMs - t.updatedAt.getTime() > staleMs) {
        staleTasks.push({
          code: t.trackingCode ? `#${t.trackingCode}` : null,
          title: t.title,
          idleDays: Math.floor((nowMs - t.updatedAt.getTime()) / (24 * 60 * 60 * 1000)),
        });
      }
    }

    const taskCompletionPercent =
      tasks.length > 0 ? Math.round((doneTaskCount / tasks.length) * 100) : 0;
    const storyCompletionPercent =
      stories.length > 0 ? Math.round((doneStoryCount / stories.length) * 100) : 0;

    return {
      project: { id: project.id, name: project.name, status: project.status },
      epicsCount: epics.length,
      storiesCount: stories.length,
      storiesByStatus,
      storyCompletionPercent,
      openBugsCount: openBugs.length,
      openBugs: openBugs.slice(0, 15).map((b) => ({
        code: b.trackingCode ? `#${b.trackingCode}` : null,
        title: b.title,
        status: b.status,
      })),
      tasksCount: tasks.length,
      tasksByStatus,
      taskCompletionPercent,
      overdueTasksCount: overdueTasks,
      unassignedTasksCount: unassignedTasks,
      staleInProgressTasks: staleTasks.slice(0, 15),
      activeTimers,
      totalLoggedHours: Number((totalLoggedSeconds / 3600).toFixed(2)),
    };
  }

  private async getTeamWorkload(args: Record<string, unknown>, actor: AuthActor) {
    const projectIds = await this.resolveScopedProjectIds(args.projectId, actor);
    if (projectIds.length === 0) return { members: [], unassignedTasks: [] };

    const includeItems = args.includeItems !== false;
    const statusFilter =
      typeof args.status === 'string' &&
      ['todo', 'in_progress', 'blocked', 'in_review', 'done'].includes(args.status)
        ? args.status
        : null;

    const [tasks, bugReviewers] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          projectId: { in: projectIds },
          ...(statusFilter ? { status: statusFilter } : {}),
        },
        select: {
          id: true,
          trackingCode: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          assigneeId: true,
          assigneeName: true,
          assignees: true,
          project: { select: { name: true } },
          timeLogs: { select: { durationSeconds: true, startedAt: true, endedAt: true } },
        },
        orderBy: [{ updatedAt: 'desc' }],
        take: 500,
      }),
      this.prisma.storyReviewer.findMany({
        where: {
          story: {
            projectId: { in: projectIds },
            storyType: 'bug',
            status: { notIn: ['done', 'completed', 'approved'] },
          },
        },
        select: {
          story: {
            select: {
              trackingCode: true,
              title: true,
              status: true,
              project: { select: { name: true } },
            },
          },
          teamUser: { select: { name: true, username: true } },
        },
      }),
    ]);

    type MemberTaskItem = {
      code: string | null;
      title: string;
      status: string;
      priority: string;
      projectName: string | null;
      hasActiveTimer: boolean;
      activeElapsedFormatted: string | null;
      totalLoggedFormatted: string;
      isOverdue: boolean;
    };
    type MemberBugItem = {
      code: string | null;
      title: string;
      status: string;
      projectName: string | null;
    };
    type WorkloadRow = {
      name: string;
      totalTasks: number;
      todo: number;
      inProgress: number;
      blocked: number;
      inReview: number;
      done: number;
      overdue: number;
      openBugs: number;
      activeTimers: number;
      loggedSeconds: number;
      tasks: MemberTaskItem[];
      bugs: MemberBugItem[];
    };
    const byName = new Map<string, WorkloadRow>();
    const ensure = (displayName: string) => {
      const key = displayName.trim().toLowerCase();
      let row = byName.get(key);
      if (!row) {
        row = {
          name: displayName.trim(),
          totalTasks: 0,
          todo: 0,
          inProgress: 0,
          blocked: 0,
          inReview: 0,
          done: 0,
          overdue: 0,
          openBugs: 0,
          activeTimers: 0,
          loggedSeconds: 0,
          tasks: [],
          bugs: [],
        };
        byName.set(key, row);
      }
      return row;
    };

    const unassignedTasks: MemberTaskItem[] = [];
    const nowMs = Date.now();
    for (const t of tasks) {
      const assignees = this.extractTaskAssignees(t);
      let secs = 0;
      let activeElapsed = 0;
      let hasActive = false;
      for (const l of t.timeLogs ?? []) {
        if (l.endedAt) secs += l.durationSeconds ?? 0;
        else {
          hasActive = true;
          activeElapsed = Math.max(0, Math.floor((nowMs - l.startedAt.getTime()) / 1000));
          secs += activeElapsed;
        }
      }
      const isOverdue = Boolean(t.dueDate && t.dueDate.getTime() < nowMs && t.status !== 'done');
      const taskItem: MemberTaskItem = {
        code: t.trackingCode ? `#${t.trackingCode}` : null,
        title: t.title,
        status: t.status,
        priority: t.priority,
        projectName: t.project?.name ?? null,
        hasActiveTimer: hasActive,
        activeElapsedFormatted: hasActive ? this.formatHms(activeElapsed) : null,
        totalLoggedFormatted: this.formatHms(secs),
        isOverdue,
      };
      if (assignees.length === 0) {
        if (includeItems && unassignedTasks.length < 30) unassignedTasks.push(taskItem);
        continue;
      }
      for (const a of assignees) {
        const row = ensure(a.name);
        row.totalTasks++;
        if (t.status === 'todo') row.todo++;
        else if (t.status === 'in_progress') row.inProgress++;
        else if (t.status === 'blocked') row.blocked++;
        else if (t.status === 'in_review') row.inReview++;
        else if (t.status === 'done') row.done++;
        if (isOverdue) row.overdue++;
        if (hasActive) row.activeTimers++;
        row.loggedSeconds += secs;
        if (includeItems && row.tasks.length < 30) row.tasks.push(taskItem);
      }
    }

    for (const rev of bugReviewers) {
      const name = rev.teamUser?.name?.trim() || rev.teamUser?.username?.trim();
      if (!name) continue;
      const row = ensure(name);
      row.openBugs++;
      if (includeItems && rev.story && row.bugs.length < 30) {
        row.bugs.push({
          code: rev.story.trackingCode ? `#${rev.story.trackingCode}` : null,
          title: rev.story.title,
          status: rev.story.status,
          projectName: rev.story.project?.name ?? null,
        });
      }
    }

    const members = [...byName.values()]
      .sort((a, b) => b.inProgress + b.blocked + b.openBugs - (a.inProgress + a.blocked + a.openBugs))
      .map(({ loggedSeconds, tasks: memberTasks, bugs: memberBugs, ...rest }) => ({
        ...rest,
        loggedHours: Number((loggedSeconds / 3600).toFixed(2)),
        ...(includeItems ? { tasks: memberTasks, bugs: memberBugs } : {}),
      }));

    return { members, ...(includeItems ? { unassignedTasks } : {}) };
  }

  private async listMeetings(args: Record<string, unknown>, actor: AuthActor) {
    const projectIds = await this.resolveScopedProjectIds(args.projectId, actor);
    if (projectIds.length === 0) return { meetings: [] };
    const limit = this.clampInt(args.limit, 12, 1, 30);
    const where: Record<string, unknown> = { projectId: { in: projectIds } };
    if (
      typeof args.status === 'string' &&
      ['scheduled', 'completed', 'cancelled'].includes(args.status)
    ) {
      where.status = args.status;
    }

    const rows = await this.prisma.projectMeeting.findMany({
      where: where as any,
      include: { project: { select: { name: true } } },
      orderBy: { startAt: 'desc' },
      take: limit,
    });

    const isClient = actor.actorType === 'client';
    return {
      meetings: rows.map((m) => ({
        id: m.id,
        projectName: m.project?.name ?? null,
        title: m.title,
        meetingType: m.meetingType,
        platform: m.platform,
        status: m.status,
        startAt: m.startAt.toISOString(),
        endAt: m.endAt.toISOString(),
        agenda: m.agenda.slice(0, 600),
        internalNote: isClient ? null : (m.internalNote?.slice(0, 600) ?? null),
      })),
    };
  }

  private async getOrgExpensesSummary(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new BadRequestException('Organization expenses are available only to organization members.');
    }

    let orgIds: string[] = [];
    if (args.organizationId !== undefined && args.organizationId !== null && args.organizationId !== '') {
      const targetOrgId = this.assertUuid(args.organizationId, 'organizationId');
      if (!this.isSuperAdmin(actor)) {
        const member = await this.prisma.organizationMember.findFirst({
          where: { organizationId: targetOrgId, userId: actor.id, status: 'active' },
          select: { id: true },
        });
        if (!member) {
          throw new BadRequestException('You do not have access to this organization.');
        }
      }
      orgIds = [targetOrgId];
    } else if (this.isSuperAdmin(actor)) {
      const orgs = await this.prisma.organization.findMany({ select: { id: true } });
      orgIds = orgs.map((o) => o.id);
    } else {
      const memberships = await this.prisma.organizationMember.findMany({
        where: { userId: actor.id, status: 'active' },
        select: { organizationId: true },
      });
      orgIds = memberships.map((m) => m.organizationId);
    }

    if (orgIds.length === 0) return { organizations: [], totalsByCurrency: [], expenses: [] };

    const limit = this.clampInt(args.limit, 15, 1, 50);
    const where: Record<string, unknown> = { organizationId: { in: orgIds } };
    if (
      typeof args.category === 'string' &&
      ['domain', 'vps', 'hosting', 'saas', 'travel', 'hardware', 'marketing', 'office', 'legal', 'other'].includes(args.category)
    ) {
      where.category = args.category;
    }

    const rows = await this.prisma.organizationExpense.findMany({
      where: where as any,
      include: { organization: { select: { id: true, name: true } } },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    });

    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();
    const todayUtcMs = Date.UTC(currentYear, currentMonth, now.getUTCDate());
    const dayMs = 24 * 60 * 60 * 1000;

    const totalsCents = new Map<string, number>();
    const monthCents = new Map<string, number>();
    const pendingCents = new Map<string, number>();
    const categoryCents = new Map<string, { category: string; currency: string; cents: number; count: number }>();
    const upcomingRenewals: Array<{
      orgName: string;
      title: string;
      category: string;
      renewalDate: string;
      daysUntil: number;
      amount: string;
      currency: string;
    }> = [];

    for (const r of rows) {
      const cents = Math.round(Number(r.amount) * 100);
      totalsCents.set(r.currency, (totalsCents.get(r.currency) ?? 0) + cents);
      if (r.expenseDate.getUTCFullYear() === currentYear && r.expenseDate.getUTCMonth() === currentMonth) {
        monthCents.set(r.currency, (monthCents.get(r.currency) ?? 0) + cents);
      }
      if (r.reimbursementStatus === 'pending') {
        pendingCents.set(r.currency, (pendingCents.get(r.currency) ?? 0) + cents);
      }
      const key = `${r.category}::${r.currency}`;
      const bucket = categoryCents.get(key) ?? { category: r.category, currency: r.currency, cents: 0, count: 0 };
      bucket.cents += cents;
      bucket.count++;
      categoryCents.set(key, bucket);

      if (r.billingCycle !== 'one_time' && r.renewalDate) {
        const daysUntil = Math.round((r.renewalDate.getTime() - todayUtcMs) / dayMs);
        if (daysUntil >= 0 && daysUntil <= 30) {
          upcomingRenewals.push({
            orgName: r.organization?.name ?? 'Org',
            title: r.title,
            category: r.category,
            renewalDate: r.renewalDate.toISOString().slice(0, 10),
            daysUntil,
            amount: (cents / 100).toFixed(2),
            currency: r.currency,
          });
        }
      }
    }

    const fmtMap = (m: Map<string, number>) =>
      [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, cents]) => ({
        currency,
        amount: (cents / 100).toFixed(2),
      }));

    return {
      totalsByCurrency: fmtMap(totalsCents),
      thisMonthByCurrency: fmtMap(monthCents),
      pendingReimbursementByCurrency: fmtMap(pendingCents),
      byCategory: [...categoryCents.values()]
        .sort((a, b) => b.cents - a.cents)
        .map(({ cents, ...rest }) => ({ ...rest, amount: (cents / 100).toFixed(2) })),
      upcomingRenewals: upcomingRenewals.sort((a, b) => a.daysUntil - b.daysUntil),
      recentExpenses: rows.slice(0, limit).map((r) => ({
        orgName: r.organization?.name ?? 'Org',
        title: r.title,
        category: r.category,
        vendor: r.vendor ?? null,
        amount: (Math.round(Number(r.amount) * 100) / 100).toFixed(2),
        currency: r.currency,
        expenseDate: r.expenseDate.toISOString().slice(0, 10),
        billingCycle: r.billingCycle,
        renewalDate: r.renewalDate ? r.renewalDate.toISOString().slice(0, 10) : null,
        paidByName: r.paidByName ?? null,
        reimbursementStatus: r.reimbursementStatus,
      })),
    };
  }
}
