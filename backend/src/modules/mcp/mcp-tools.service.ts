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
}
