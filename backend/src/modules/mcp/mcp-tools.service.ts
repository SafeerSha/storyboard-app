import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrganizationAccessService } from '../../common/auth/organization-access.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { generateUniqueTrackingCode } from '../../common/utils/tracking-code.js';
import {
  type EmbeddingEntityType,
  EmbeddingsService,
} from '../../common/services/embeddings.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { OrganizationExpensesService } from '../organizations/organization-expenses.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { InboxService } from '../inbox/inbox.service.js';
import { ClientsService } from '../clients/clients.service.js';
import { RemunerationService } from '../remuneration/remuneration.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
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
  'not_a_bug',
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
    name: 'list_organizations',
    description:
      'List all organizations accessible to the authenticated user, including role, project count, and member count.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      },
    },
  },
  {
    name: 'update_organization',
    description:
      'Edit an organization’s name, slug, logoUrl, or status. Requires organization admin/owner or super_admin (status changes require owner or super_admin).',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        name: { type: 'string', minLength: 2, maxLength: 120 },
        slug: {
          type: 'string',
          pattern: '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$',
        },
        logoUrl: { type: 'string', maxLength: 500 },
        status: { type: 'string', enum: ['active', 'suspended'] },
      },
    },
  },
  {
    name: 'list_organization_members',
    description:
      'List members of an organization with their roles and statuses. Admins, owners, and super_admin also see member emails and pending invites. Internal freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'add_organization_member',
    description:
      'Add an existing active REQly user directly to an organization by userId, reqlyId, or email. Requires organization admin/owner or super_admin (adding an admin requires owner or super_admin).',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        userId: { type: 'string', format: 'uuid' },
        reqlyId: { type: 'string', maxLength: 40 },
        email: { type: 'string', maxLength: 200 },
        role: {
          type: 'string',
          enum: ['admin', 'member', 'viewer'],
          default: 'member',
        },
      },
    },
  },
  {
    name: 'remove_organization_member',
    description:
      'Remove a member from an organization (also removes them from non-owned org projects and unassigns their stories/tasks). Pass memberId (membership UUID) or userId. Cannot remove the last active owner.',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        memberId: { type: 'string', format: 'uuid' },
        userId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'update_organization_member_role',
    description:
      'Change an organization member’s role (owner, admin, member, viewer) or status (active, disabled). Pass memberId (membership UUID) or userId. Only organization owners or super_admin can manage owner/admin roles, and the last active owner cannot be demoted or disabled.',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        memberId: { type: 'string', format: 'uuid' },
        userId: { type: 'string', format: 'uuid' },
        role: {
          type: 'string',
          enum: ['owner', 'admin', 'member', 'viewer'],
        },
        status: {
          type: 'string',
          enum: ['active', 'disabled'],
        },
      },
    },
  },
  {
    name: 'lookup_organization_member',
    description:
      'Search active REQly users by exact email or partial @reqlyId to add them to an organization. Never exposes email addresses in results. Requires organization admin/owner or super_admin.',
    inputSchema: {
      type: 'object',
      required: ['organizationId', 'query'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        query: { type: 'string', minLength: 2, maxLength: 200 },
      },
    },
  },
  {
    name: 'create_organization',
    description:
      'Create a new organization and make the authenticated user its owner. Requires freelancer or super_admin role.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', minLength: 2, maxLength: 120 },
        slug: {
          type: 'string',
          pattern: '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$',
        },
        logoUrl: { type: 'string', maxLength: 500 },
      },
    },
  },
  {
    name: 'get_organization_details',
    description:
      'Get details for a single organization (metadata, role, memberCount, projectCount). Requires organization membership or super_admin.',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'invite_organization_member',
    description:
      'Send a token-based invitation to join an organization by email or reqlyId. Requires organization admin/owner or super_admin (inviting as admin requires owner or super_admin).',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        email: { type: 'string', maxLength: 200 },
        reqlyId: { type: 'string', maxLength: 40 },
        role: {
          type: 'string',
          enum: ['admin', 'member', 'viewer'],
          default: 'member',
        },
      },
    },
  },
  {
    name: 'revoke_organization_invite',
    description:
      'Revoke a pending organization invitation by inviteId. Requires organization admin/owner or super_admin.',
    inputSchema: {
      type: 'object',
      required: ['organizationId', 'inviteId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        inviteId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'leave_organization',
    description:
      'Leave an organization as the authenticated user. Organization owners cannot leave.',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'delete_organization',
    description:
      'Permanently delete an organization that has no linked projects. Requires organization owner or super_admin.',
    inputSchema: {
      type: 'object',
      required: ['organizationId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'delete_expense',
    description:
      'Delete an organization expense (and any stored receipt). Requires org admin/owner/super_admin, or the member who created it.',
    inputSchema: {
      type: 'object',
      required: ['organizationId', 'expenseId'],
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        expenseId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'update_project',
    description:
      'Update a project’s name, description, or status. Requires project owner or super_admin.',
    inputSchema: {
      type: 'object',
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', maxLength: 2000 },
        status: { type: 'string', enum: ['active', 'completed', 'archived'] },
      },
    },
  },
  {
    name: 'list_project_members',
    description:
      'List all members with access to a project (owner, organization project members, and assigned team users).',
    inputSchema: {
      type: 'object',
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'get_task_details',
    description:
      'Retrieve full details for a single task by UUID, including status, priority, assignees, blocker reason, notes, and time logs.',
    inputSchema: {
      type: 'object',
      required: ['taskId'],
      properties: {
        taskId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'list_inbox_items',
    description:
      'List inbox items (ideas, leads, requirements) accessible to the authenticated user.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      },
    },
  },
  {
    name: 'delete_inbox_item',
    description: 'Delete an inbox item owned by the authenticated user.',
    inputSchema: {
      type: 'object',
      required: ['inboxItemId'],
      properties: {
        inboxItemId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'list_notifications',
    description:
      'List notifications for the authenticated user, optionally filtering to unread items only.',
    inputSchema: {
      type: 'object',
      properties: {
        unreadOnly: { type: 'boolean', default: false },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      },
    },
  },
  {
    name: 'list_clients',
    description:
      'List client portal accounts for projects owned by the authenticated user (or all for super_admin). Internal freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'create_client',
    description:
      'Create a client portal account for a project. Requires project owner or super_admin. Credentials are never returned in MCP responses—use the REQly UI to reset/share passwords securely.',
    inputSchema: {
      type: 'object',
      required: ['projectId', 'name'],
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        name: { type: 'string', minLength: 1, maxLength: 120 },
        email: { type: 'string', maxLength: 200 },
        loginId: { type: 'string', maxLength: 60 },
      },
    },
  },
  {
    name: 'list_remunerations',
    description:
      'List remuneration agreements, installments, and payment summaries across owned projects (or for a specific projectId). Internal freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'create_project',
    description:
      'Create a new Reqly project. Optionally attach it to an organizationId (otherwise auto-attaches to the user’s earliest active organization). Requires freelancer or super_admin role.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 120 },
        description: { type: 'string', maxLength: 2000 },
        status: {
          type: 'string',
          enum: ['active', 'completed', 'archived'],
          default: 'active',
        },
        organizationId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'add_project_member',
    description:
      'Add an active member of the project’s organization to a project. Only the project owner or super_admin can add members.',
    inputSchema: {
      type: 'object',
      required: ['projectId', 'userId'],
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        userId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'remove_project_member',
    description:
      'Remove a member from a project (cannot remove the project owner). Only the project owner or super_admin can remove members.',
    inputSchema: {
      type: 'object',
      required: ['projectId', 'userId'],
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        userId: { type: 'string', format: 'uuid' },
      },
    },
  },
  {
    name: 'delete_project',
    description:
      'Permanently delete a project and its nested epics, stories, and tasks. Only the project owner or super_admin can delete a project.',
    inputSchema: {
      type: 'object',
      required: ['projectId'],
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
      "Retrieve full specification for a single story: acceptance criteria list, assumptions, clarifications, review approvals, and revision count. If storyId is omitted, returns accessible stories so the user can pick one first. When implementing a story, follow the module -> story -> task workflow: check existing tasks with list_tasks, set story to in_development (and parent module to in_progress if needed), create one or more tasks with create_task as needed, run start_task_timer + update_task(status: 'in_progress') while coding each task, stop_task_timer + update_task(status: 'done') once done, mark the story completed when all its tasks are done, and if all stories in the parent module are completed (via list_stories) move the module to qa_review via update_epic.",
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
      "Retrieve a complete, agent-ready Spec Pack for an epic/module (overview, all stories, acceptance criteria checklists, assumptions, clarifications, readiness summary, and spec.md markdown). If epicId is omitted, returns accessible epics so the user can pick one first. When implementing a module, follow the module -> story -> task workflow: set module to in_progress via update_epic, check existing tasks with list_tasks for each story, set each story to in_development, create one or more tasks with create_task as needed, run start_task_timer + update_task(status: 'in_progress') while coding each task, stop_task_timer + update_task(status: 'done') once done, mark each story completed when all its tasks are done, and move the module to qa_review via update_epic once all stories are completed.",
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
  // --- Batch 1: Story / Bug Assignment & Story Actions ---
  {
    name: 'assign_story_reviewer',
    description:
      'Assign a team member or yourself ("me") to a story or bug. Accepts assigneeId (UUID) or assigneeName (fuzzy name or "me"). Replaces the previous assignee on that story/bug.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
        assigneeId: { type: 'string', format: 'uuid' },
        assigneeName: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['storyId'],
    },
  },
  {
    name: 'remove_story_reviewer',
    description: 'Remove/unassign the current assignee from a story or bug.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
        assigneeId: { type: 'string', format: 'uuid' },
      },
      required: ['storyId'],
    },
  },
  {
    name: 'bulk_assign_stories',
    description:
      'Assign one person (by assigneeId or assigneeName, or "me") to multiple stories or bugs at once. Either pass explicit storyIds[], or pass projectId with optional storyType ("bug"|"feature"), status (e.g. "new"), and unassignedOnly.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        storyIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
        storyType: { type: 'string', maxLength: 60 },
        status: { type: 'string', enum: [...STORY_STATUSES] },
        unassignedOnly: { type: 'boolean', default: false },
        assigneeId: { type: 'string', format: 'uuid' },
        assigneeName: { type: 'string', minLength: 1, maxLength: 120 },
      },
    },
  },
  {
    name: 'delete_story',
    description: 'Delete a story or bug by UUID. Freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
      },
      required: ['storyId'],
    },
  },
  {
    name: 'review_story',
    description:
      'Approve or request changes on a story/bug. Clients update client review; team/freelancer/super_admin update team review.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
        decision: { type: 'string', enum: ['approved', 'changes_requested'] },
        note: { type: 'string', maxLength: 2000 },
      },
      required: ['storyId', 'decision'],
    },
  },
  // --- Batch 2: Tasks & Timers ---
  {
    name: 'create_task',
    description:
      'Create a new task in a project, optionally linked to a story and assigned to someone (by assigneeId, assigneeName, or "me").',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        storyId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 300 },
        description: { type: 'string', maxLength: 5000 },
        status: {
          type: 'string',
          enum: ['todo', 'in_progress', 'blocked', 'in_review', 'done'],
          default: 'todo',
        },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
          default: 'medium',
        },
        category: {
          type: 'string',
          enum: ['frontend', 'backend', 'fullstack', 'test'],
        },
        dueDate: { type: 'string' },
        assigneeId: { type: 'string', format: 'uuid' },
        assigneeName: { type: 'string', maxLength: 120 },
      },
      required: ['projectId', 'title'],
    },
  },
  {
    name: 'update_task',
    description:
      'Update a task: title, description, status, priority, blockerReason, category, dueDate, or assignee (assigneeId/assigneeName/"me").',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 300 },
        description: { type: 'string', maxLength: 5000 },
        status: {
          type: 'string',
          enum: ['todo', 'in_progress', 'blocked', 'in_review', 'done'],
        },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
        },
        blockerReason: { type: 'string', maxLength: 500 },
        category: {
          type: 'string',
          enum: ['frontend', 'backend', 'fullstack', 'test'],
        },
        dueDate: { type: 'string' },
        assigneeId: { type: 'string', format: 'uuid' },
        assigneeName: { type: 'string', maxLength: 120 },
        unassign: { type: 'boolean' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'bulk_assign_tasks',
    description:
      'Assign one person (by assigneeId, assigneeName, or "me") to multiple tasks at once. Either pass taskIds[], or pass projectId with optional status filter and unassignedOnly.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        taskIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
        status: {
          type: 'string',
          enum: ['todo', 'in_progress', 'blocked', 'in_review', 'done'],
        },
        unassignedOnly: { type: 'boolean', default: false },
        assigneeId: { type: 'string', format: 'uuid' },
        assigneeName: { type: 'string', minLength: 1, maxLength: 120 },
      },
    },
  },
  {
    name: 'delete_task',
    description: 'Delete a task by UUID. Freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', format: 'uuid' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'start_task_timer',
    description:
      'Start a live timer for the current user on a task. Automatically stops any previously running timer for the user.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', format: 'uuid' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'stop_task_timer',
    description:
      'Stop the running timer on a task (or any active timer for the current user if taskId is omitted).',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', format: 'uuid' },
        note: { type: 'string', maxLength: 500 },
      },
    },
  },
  {
    name: 'add_task_note',
    description: 'Add a note/comment to a task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', format: 'uuid' },
        content: { type: 'string', minLength: 1, maxLength: 3000 },
      },
      required: ['taskId', 'content'],
    },
  },
  {
    name: 'add_manual_time_log',
    description: 'Log manual work duration (in minutes) on a task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', format: 'uuid' },
        durationMinutes: { type: 'number', minimum: 1, maximum: 1440 },
        note: { type: 'string', maxLength: 500 },
        billable: { type: 'boolean', default: true },
      },
      required: ['taskId', 'durationMinutes'],
    },
  },
  // --- Batch 3: Epics, Notes, Meetings & Feedback ---
  {
    name: 'update_epic',
    description: 'Update an epic/module name, description, status, priority, or sortOrder.',
    inputSchema: {
      type: 'object',
      properties: {
        epicId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string', maxLength: 5000 },
        status: { type: 'string', enum: [...EPIC_STATUSES] },
        priority: { type: 'string', enum: [...PRIORITIES] },
        sortOrder: { type: 'integer', minimum: 0 },
      },
      required: ['epicId'],
    },
  },
  {
    name: 'delete_epic',
    description: 'Delete an epic by UUID. Freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        epicId: { type: 'string', format: 'uuid' },
      },
      required: ['epicId'],
    },
  },
  {
    name: 'create_note',
    description: 'Create a project note (optionally attached to an epic).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        epicId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        content: { type: 'string', maxLength: 20000 },
        tags: { type: 'array', items: { type: 'string' } },
        isClientVisible: { type: 'boolean', default: false },
      },
      required: ['projectId', 'title'],
    },
  },
  {
    name: 'update_note',
    description: 'Update a project note title, content, tags, status, or client visibility.',
    inputSchema: {
      type: 'object',
      properties: {
        noteId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        content: { type: 'string', maxLength: 20000 },
        tags: { type: 'array', items: { type: 'string' } },
        status: { type: 'string', enum: ['active', 'archived'] },
        isClientVisible: { type: 'boolean' },
      },
      required: ['noteId'],
    },
  },
  {
    name: 'delete_note',
    description: 'Delete a project note by UUID. Freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        noteId: { type: 'string', format: 'uuid' },
      },
      required: ['noteId'],
    },
  },
  {
    name: 'create_meeting',
    description: 'Schedule a meeting inside a project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        agenda: { type: 'string', minLength: 1, maxLength: 3000 },
        meetingType: {
          type: 'string',
          enum: ['demo', 'planning', 'discussion'],
          default: 'discussion',
        },
        platform: {
          type: 'string',
          enum: ['whatsapp_call', 'teams', 'google_meet', 'zoom'],
          default: 'google_meet',
        },
        meetingUrl: { type: 'string', maxLength: 500 },
        startAt: { type: 'string' },
        endAt: { type: 'string' },
        timezone: { type: 'string', default: 'Asia/Kolkata' },
      },
      required: ['projectId', 'title', 'agenda', 'startAt', 'endAt'],
    },
  },
  {
    name: 'update_meeting',
    description: 'Update a meeting title, agenda, status, start/end time, platform, or link.',
    inputSchema: {
      type: 'object',
      properties: {
        meetingId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        agenda: { type: 'string', maxLength: 3000 },
        status: { type: 'string', enum: ['scheduled', 'completed', 'cancelled'] },
        cancellationReason: { type: 'string', maxLength: 500 },
        meetingUrl: { type: 'string', maxLength: 500 },
        startAt: { type: 'string' },
        endAt: { type: 'string' },
      },
      required: ['meetingId'],
    },
  },
  {
    name: 'delete_meeting',
    description: 'Delete a meeting by UUID. Freelancer/super_admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        meetingId: { type: 'string', format: 'uuid' },
      },
      required: ['meetingId'],
    },
  },
  {
    name: 'add_story_feedback',
    description: 'Post a feedback comment on a story or bug.',
    inputSchema: {
      type: 'object',
      properties: {
        storyId: { type: 'string', format: 'uuid' },
        body: { type: 'string', minLength: 1, maxLength: 3000 },
        sectionType: {
          type: 'string',
          enum: ['general', 'acceptance_criteria', 'assumption', 'clarification'],
          default: 'general',
        },
      },
      required: ['storyId', 'body'],
    },
  },
  {
    name: 'add_epic_feedback',
    description: 'Post a feedback comment on an epic/module.',
    inputSchema: {
      type: 'object',
      properties: {
        epicId: { type: 'string', format: 'uuid' },
        body: { type: 'string', minLength: 1, maxLength: 3000 },
      },
      required: ['epicId', 'body'],
    },
  },
  // --- Batch 4: Inbox, Expenses & Notifications ---
  {
    name: 'create_inbox_item',
    description: 'Create a new idea/lead/requirement item in the user inbox.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string', maxLength: 5000 },
        type: { type: 'string', maxLength: 40, default: 'idea' },
        priority: { type: 'string', enum: [...PRIORITIES], default: 'medium' },
        notes: { type: 'string', maxLength: 5000 },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_inbox_item',
    description: 'Update an inbox item owned by the current user.',
    inputSchema: {
      type: 'object',
      properties: {
        inboxItemId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string', maxLength: 5000 },
        status: { type: 'string', maxLength: 40 },
        priority: { type: 'string', enum: [...PRIORITIES] },
        notes: { type: 'string', maxLength: 5000 },
      },
      required: ['inboxItemId'],
    },
  },
  {
    name: 'create_expense',
    description:
      'Record an organization expense. Internal freelancer/super_admin only; user must belong to the organization.',
    inputSchema: {
      type: 'object',
      properties: {
        organizationId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 160 },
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
        amount: { type: 'number', minimum: 0.01 },
        currency: { type: 'string', enum: ['INR', 'USD', 'EUR', 'GBP'], default: 'INR' },
        expenseDate: { type: 'string' },
        vendor: { type: 'string', maxLength: 120 },
        billingCycle: {
          type: 'string',
          enum: ['one_time', 'monthly', 'yearly'],
          default: 'one_time',
        },
        renewalDate: { type: 'string' },
        notes: { type: 'string', maxLength: 2000 },
      },
      required: ['organizationId', 'title', 'category', 'amount'],
    },
  },
  {
    name: 'update_expense',
    description:
      'Update an existing organization expense. Internal freelancer/super_admin only; user must belong to the organization.',
    inputSchema: {
      type: 'object',
      properties: {
        expenseId: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 160 },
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
        amount: { type: 'number', minimum: 0.01 },
        currency: { type: 'string', enum: ['INR', 'USD', 'EUR', 'GBP'] },
        reimbursementStatus: {
          type: 'string',
          enum: ['company', 'pending', 'reimbursed'],
        },
        vendor: { type: 'string', maxLength: 120 },
        notes: { type: 'string', maxLength: 2000 },
      },
      required: ['expenseId'],
    },
  },
  {
    name: 'mark_notifications_read',
    description: 'Mark one notification or all unread notifications as read for the current user.',
    inputSchema: {
      type: 'object',
      properties: {
        notificationId: { type: 'string', format: 'uuid' },
        markAllRead: { type: 'boolean', default: false },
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
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly organizationsService?: OrganizationsService,
    @Optional() private readonly orgAccess?: OrganizationAccessService,
    @Optional() private readonly organizationExpensesService?: OrganizationExpensesService,
    @Optional() private readonly projectsService?: ProjectsService,
    @Optional() private readonly tasksService?: TasksService,
    @Optional() private readonly inboxService?: InboxService,
    @Optional() private readonly clientsService?: ClientsService,
    @Optional() private readonly remunerationService?: RemunerationService,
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
      case 'list_organizations':
        return this.listOrganizations(args, actor);
      case 'update_organization':
        return this.updateOrganization(args, actor);
      case 'list_organization_members':
        return this.listOrganizationMembers(args, actor);
      case 'add_organization_member':
        return this.addOrganizationMember(args, actor);
      case 'remove_organization_member':
        return this.removeOrganizationMember(args, actor);
      case 'update_organization_member_role':
        return this.updateOrganizationMemberRole(args, actor);
      case 'lookup_organization_member':
        return this.lookupOrganizationMember(args, actor);
      case 'create_organization':
        return this.createOrganization(args, actor);
      case 'get_organization_details':
        return this.getOrganizationDetails(args, actor);
      case 'invite_organization_member':
        return this.inviteOrganizationMember(args, actor);
      case 'revoke_organization_invite':
        return this.revokeOrganizationInvite(args, actor);
      case 'leave_organization':
        return this.leaveOrganization(args, actor);
      case 'delete_organization':
        return this.deleteOrganization(args, actor);
      case 'delete_expense':
        return this.deleteExpense(args, actor);
      case 'update_project':
        return this.updateProject(args, actor);
      case 'list_project_members':
        return this.listProjectMembers(args, actor);
      case 'get_task_details':
        return this.getTaskDetails(args, actor);
      case 'list_inbox_items':
        return this.listInboxItems(args, actor);
      case 'delete_inbox_item':
        return this.deleteInboxItem(args, actor);
      case 'list_notifications':
        return this.listNotifications(args, actor);
      case 'list_clients':
        return this.listClients(actor);
      case 'create_client':
        return this.createClient(args, actor);
      case 'list_remunerations':
        return this.listRemunerations(args, actor);
      case 'create_project':
        return this.createProject(args, actor);
      case 'add_project_member':
        return this.addProjectMember(args, actor);
      case 'remove_project_member':
        return this.removeProjectMember(args, actor);
      case 'delete_project':
        return this.deleteProject(args, actor);
      case 'assign_story_reviewer':
        return this.assignStoryReviewer(args, actor);
      case 'remove_story_reviewer':
        return this.removeStoryReviewer(args, actor);
      case 'bulk_assign_stories':
        return this.bulkAssignStories(args, actor);
      case 'delete_story':
        return this.deleteStory(args, actor);
      case 'review_story':
        return this.reviewStory(args, actor);
      case 'create_task':
        return this.createTask(args, actor);
      case 'update_task':
        return this.updateTask(args, actor);
      case 'bulk_assign_tasks':
        return this.bulkAssignTasks(args, actor);
      case 'delete_task':
        return this.deleteTask(args, actor);
      case 'start_task_timer':
        return this.startTaskTimer(args, actor);
      case 'stop_task_timer':
        return this.stopTaskTimer(args, actor);
      case 'add_task_note':
        return this.addTaskNote(args, actor);
      case 'add_manual_time_log':
        return this.addManualTimeLog(args, actor);
      case 'update_epic':
        return this.updateEpic(args, actor);
      case 'delete_epic':
        return this.deleteEpic(args, actor);
      case 'create_note':
        return this.createNote(args, actor);
      case 'update_note':
        return this.updateNote(args, actor);
      case 'delete_note':
        return this.deleteNote(args, actor);
      case 'create_meeting':
        return this.createMeeting(args, actor);
      case 'update_meeting':
        return this.updateMeeting(args, actor);
      case 'delete_meeting':
        return this.deleteMeeting(args, actor);
      case 'add_story_feedback':
        return this.addStoryFeedback(args, actor);
      case 'add_epic_feedback':
        return this.addEpicFeedback(args, actor);
      case 'create_inbox_item':
        return this.createInboxItem(args, actor);
      case 'update_inbox_item':
        return this.updateInboxItem(args, actor);
      case 'create_expense':
        return this.createExpense(args, actor);
      case 'update_expense':
        return this.updateExpense(args, actor);
      case 'mark_notifications_read':
        return this.markNotificationsRead(args, actor);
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

  private async listOrganizations(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Organizations are accessible only to freelancers and admins.');
    }

    const limit = this.clampInt(args.limit, 20, 1, 50);

    if (this.isSuperAdmin(actor)) {
      const orgs = await this.prisma.organization.findMany({
        take: limit,
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          _count: { select: { projects: true, members: true } },
        },
      });
      return {
        organizations: orgs.map((org) => ({
          id: org.id,
          name: org.name,
          slug: org.slug,
          role: 'super_admin',
          projectCount: org._count.projects,
          memberCount: org._count.members,
        })),
      };
    }

    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: actor.id, status: 'active' },
      take: limit,
      orderBy: { createdAt: 'asc' },
      select: {
        role: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            _count: { select: { projects: true, members: true } },
          },
        },
      },
    });

    return {
      organizations: memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
        projectCount: m.organization._count.projects,
        memberCount: m.organization._count.members,
      })),
    };
  }

  private assertInternalActor(actor: AuthActor, message: string) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException(message);
    }
  }

  private requireOrganizationsService(): OrganizationsService {
    if (!this.organizationsService) {
      throw new BadRequestException('Organizations service is not available.');
    }
    return this.organizationsService;
  }

  private async resolveOrgMemberId(
    organizationId: string,
    args: Record<string, unknown>,
    actor: AuthActor,
  ): Promise<string> {
    if (!this.isMissing(args.memberId)) {
      return this.assertUuid(args.memberId, 'memberId');
    }
    if (this.isMissing(args.userId)) {
      throw new BadRequestException('Either memberId or userId is required.');
    }
    const userId = this.assertUuid(args.userId, 'userId');

    // Enforce admin access before resolving userId -> memberId to prevent membership enumeration.
    if (this.orgAccess) {
      await this.orgAccess.assertOrgAdmin(organizationId, actor);
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId, userId },
      },
      select: { id: true },
    });
    if (!membership) {
      throw new NotFoundException('Organization member not found');
    }
    return membership.id;
  }

  private async updateOrganization(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can edit organizations.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');

    const dto: {
      name?: string;
      slug?: string;
      logoUrl?: string;
      status?: 'active' | 'suspended';
    } = {};

    if (!this.isMissing(args.name)) {
      const name = typeof args.name === 'string' ? args.name.trim() : '';
      if (name.length < 2 || name.length > 120) {
        throw new BadRequestException('name must be between 2 and 120 characters.');
      }
      dto.name = name;
    }

    if (!this.isMissing(args.slug)) {
      const slug = typeof args.slug === 'string' ? args.slug.trim() : '';
      if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
        throw new BadRequestException(
          'slug must be 3-50 chars of lowercase letters, numbers, and hyphens.',
        );
      }
      dto.slug = slug;
    }

    if (args.logoUrl !== undefined) {
      if (args.logoUrl === null || args.logoUrl === '') {
        dto.logoUrl = '';
      } else if (typeof args.logoUrl === 'string' && args.logoUrl.trim().length <= 500) {
        const trimmed = args.logoUrl.trim();
        if (!/^https?:\/\//i.test(trimmed)) {
          throw new BadRequestException('logoUrl must use http:// or https://.');
        }
        dto.logoUrl = trimmed;
      } else {
        throw new BadRequestException('logoUrl must be a string up to 500 characters.');
      }
    }

    if (!this.isMissing(args.status)) {
      if (args.status !== 'active' && args.status !== 'suspended') {
        throw new BadRequestException('status must be "active" or "suspended".');
      }
      dto.status = args.status;
    }

    if (Object.keys(dto).length === 0) {
      throw new BadRequestException(
        'Provide at least one field to update (name, slug, logoUrl, or status).',
      );
    }

    return this.requireOrganizationsService().update(organizationId, dto, actor);
  }

  private async listOrganizationMembers(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(
      actor,
      'Organization members are accessible only to freelancers and admins.',
    );
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    return this.requireOrganizationsService().listMembers(organizationId, actor);
  }

  private async addOrganizationMember(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(
      actor,
      'Only freelancers and admins can add organization members.',
    );
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');

    const userId = !this.isMissing(args.userId)
      ? this.assertUuid(args.userId, 'userId')
      : undefined;
    const reqlyId =
      typeof args.reqlyId === 'string' && args.reqlyId.trim()
        ? args.reqlyId.trim()
        : undefined;
    const email =
      typeof args.email === 'string' && args.email.trim()
        ? args.email.trim()
        : undefined;

    if (!userId && !reqlyId && !email) {
      throw new BadRequestException('Please specify a userId, reqlyId, or email.');
    }
    if (reqlyId && reqlyId.length > 40) {
      throw new BadRequestException('reqlyId must be at most 40 characters.');
    }
    if (email && email.length > 200) {
      throw new BadRequestException('email must be at most 200 characters.');
    }

    let role: 'admin' | 'member' | 'viewer' | undefined;
    if (!this.isMissing(args.role)) {
      if (args.role !== 'admin' && args.role !== 'member' && args.role !== 'viewer') {
        throw new BadRequestException('role must be "admin", "member", or "viewer".');
      }
      role = args.role;
    }

    return this.requireOrganizationsService().addMember(
      organizationId,
      { userId, reqlyId, email, role },
      actor,
    );
  }

  private async removeOrganizationMember(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(
      actor,
      'Only freelancers and admins can remove organization members.',
    );
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    const memberId = await this.resolveOrgMemberId(organizationId, args, actor);
    return this.requireOrganizationsService().removeMember(organizationId, memberId, actor);
  }

  private async updateOrganizationMemberRole(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(
      actor,
      'Only freelancers and admins can update organization member roles.',
    );
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    const memberId = await this.resolveOrgMemberId(organizationId, args, actor);

    const dto: {
      role?: 'owner' | 'admin' | 'member' | 'viewer';
      status?: 'active' | 'disabled';
    } = {};

    if (!this.isMissing(args.role)) {
      const allowedRoles = ['owner', 'admin', 'member', 'viewer'];
      if (typeof args.role !== 'string' || !allowedRoles.includes(args.role)) {
        throw new BadRequestException(
          'role must be one of "owner", "admin", "member", or "viewer".',
        );
      }
      dto.role = args.role as 'owner' | 'admin' | 'member' | 'viewer';
    }

    if (!this.isMissing(args.status)) {
      if (args.status !== 'active' && args.status !== 'disabled') {
        throw new BadRequestException('status must be "active" or "disabled".');
      }
      dto.status = args.status;
    }

    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('Provide at least one field to update (role or status).');
    }

    return this.requireOrganizationsService().updateMember(
      organizationId,
      memberId,
      dto,
      actor,
    );
  }

  private async lookupOrganizationMember(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can look up organization members.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (query.length < 2 || query.length > 200) {
      throw new BadRequestException('query must be between 2 and 200 characters.');
    }
    return this.requireOrganizationsService().lookupMember(organizationId, query, actor);
  }

  private async createOrganization(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can create organizations.');
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (name.length < 2 || name.length > 120) {
      throw new BadRequestException('name must be between 2 and 120 characters.');
    }

    const dto: { name: string; slug?: string; logoUrl?: string } = { name };
    if (!this.isMissing(args.slug)) {
      const slug = typeof args.slug === 'string' ? args.slug.trim() : '';
      if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
        throw new BadRequestException(
          'slug must be 3-50 chars of lowercase letters, numbers, and hyphens.',
        );
      }
      dto.slug = slug;
    }
    if (!this.isMissing(args.logoUrl)) {
      const logoUrl = typeof args.logoUrl === 'string' ? args.logoUrl.trim() : '';
      if (logoUrl.length > 500 || !/^https?:\/\//i.test(logoUrl)) {
        throw new BadRequestException('logoUrl must be an http:// or https:// URL up to 500 characters.');
      }
      dto.logoUrl = logoUrl;
    }

    return this.requireOrganizationsService().create(dto, actor);
  }

  private async getOrganizationDetails(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Organizations are accessible only to freelancers and admins.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    return this.requireOrganizationsService().findOne(organizationId, actor);
  }

  private async inviteOrganizationMember(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can invite organization members.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');

    const email =
      typeof args.email === 'string' && args.email.trim() ? args.email.trim() : undefined;
    const reqlyId =
      typeof args.reqlyId === 'string' && args.reqlyId.trim() ? args.reqlyId.trim() : undefined;
    if (!email && !reqlyId) {
      throw new BadRequestException('Either email or reqlyId is required.');
    }
    if (email && email.length > 200) {
      throw new BadRequestException('email must be at most 200 characters.');
    }
    if (reqlyId && reqlyId.length > 40) {
      throw new BadRequestException('reqlyId must be at most 40 characters.');
    }

    let role: 'admin' | 'member' | 'viewer' | undefined;
    if (!this.isMissing(args.role)) {
      if (args.role !== 'admin' && args.role !== 'member' && args.role !== 'viewer') {
        throw new BadRequestException('role must be "admin", "member", or "viewer".');
      }
      role = args.role;
    }

    return this.requireOrganizationsService().createInvite(
      organizationId,
      { email, reqlyId, role },
      actor,
    );
  }

  private async revokeOrganizationInvite(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can revoke organization invites.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    const inviteId = this.assertUuid(args.inviteId, 'inviteId');
    return this.requireOrganizationsService().revokeInvite(organizationId, inviteId, actor);
  }

  private async leaveOrganization(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can leave organizations.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    return this.requireOrganizationsService().leaveOrganization(organizationId, actor);
  }

  private async deleteOrganization(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can delete organizations.');
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    return this.requireOrganizationsService().remove(organizationId, actor);
  }

  private async deleteExpense(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can delete expenses.');
    if (!this.organizationExpensesService) {
      throw new BadRequestException('Organization expenses service is not available.');
    }
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    const expenseId = this.assertUuid(args.expenseId, 'expenseId');
    return this.organizationExpensesService.remove(organizationId, expenseId, actor);
  }

  private async updateProject(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can update projects.');
    if (!this.projectsService) {
      throw new BadRequestException('Projects service is not available.');
    }
    const projectId = this.assertUuid(args.projectId, 'projectId');
    const dto: {
      name?: string;
      description?: string;
      status?: 'active' | 'completed' | 'archived';
    } = {};

    if (!this.isMissing(args.name)) {
      const name = typeof args.name === 'string' ? args.name.trim() : '';
      if (!name || name.length > 120) {
        throw new BadRequestException('name must be between 1 and 120 characters.');
      }
      dto.name = name;
    }
    if (args.description !== undefined) {
      if (args.description === null || args.description === '') {
        dto.description = '';
      } else if (typeof args.description === 'string' && args.description.length <= 2000) {
        dto.description = args.description.trim();
      } else {
        throw new BadRequestException('description must be a string up to 2000 characters.');
      }
    }
    if (!this.isMissing(args.status)) {
      if (
        args.status !== 'active' &&
        args.status !== 'completed' &&
        args.status !== 'archived'
      ) {
        throw new BadRequestException('status must be "active", "completed", or "archived".');
      }
      dto.status = args.status;
    }
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('Provide at least one field to update (name, description, or status).');
    }

    return this.projectsService.update(projectId, dto, actor);
  }

  private async listProjectMembers(args: Record<string, unknown>, actor: AuthActor) {
    const projectId = this.assertUuid(args.projectId, 'projectId');
    await this.projectAccess.assertProjectAccess(projectId, actor);

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        ownerId: true,
        organizationId: true,
        projectMembers: {
          select: {
            id: true,
            userId: true,
            assignedAt: true,
            user: {
              select: { id: true, name: true, reqlyId: true, status: true },
            },
          },
          orderBy: { assignedAt: 'asc' },
        },
        projectTeamMembers: {
          select: {
            id: true,
            teamUserId: true,
            assignedAt: true,
            teamUser: {
              select: { id: true, name: true, username: true, role: true, status: true },
            },
          },
          orderBy: { assignedAt: 'asc' },
        },
      },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    return {
      projectId: project.id,
      projectName: project.name,
      ownerId: project.ownerId,
      organizationId: project.organizationId,
      members: project.projectMembers.map((m) => ({
        membershipId: m.id,
        userId: m.userId,
        name: m.user.name,
        reqlyId: m.user.reqlyId,
        status: m.user.status,
        isOwner: m.userId === project.ownerId,
        joinedAt: m.assignedAt,
      })),
      teamMembers: project.projectTeamMembers.map((tm) => ({
        membershipId: tm.id,
        teamUserId: tm.teamUserId,
        name: tm.teamUser.name,
        username: tm.teamUser.username,
        role: tm.teamUser.role,
        status: tm.teamUser.status,
        joinedAt: tm.assignedAt,
      })),
    };
  }

  private async getTaskDetails(args: Record<string, unknown>, actor: AuthActor) {
    if (!this.tasksService) {
      throw new BadRequestException('Tasks service is not available.');
    }
    const taskId = this.assertUuid(args.taskId, 'taskId');
    return this.tasksService.findOne(taskId, actor);
  }

  private async listInboxItems(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType === 'client') {
      throw new ForbiddenException('Clients cannot access inbox items.');
    }
    if (!this.inboxService) {
      throw new BadRequestException('Inbox service is not available.');
    }
    const limit = this.clampInt(args.limit, 20, 1, 50);
    const result = (await this.inboxService.list(actor)) as any;
    if (Array.isArray(result)) {
      return { items: result.slice(0, limit), total: result.length };
    }
    if (result && Array.isArray(result.items)) {
      return { ...result, items: result.items.slice(0, limit), total: result.items.length };
    }
    return result;
  }

  private async deleteInboxItem(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType === 'client') {
      throw new ForbiddenException('Clients cannot delete inbox items.');
    }
    if (!this.inboxService) {
      throw new BadRequestException('Inbox service is not available.');
    }
    const inboxItemId = this.assertUuid(args.inboxItemId, 'inboxItemId');
    return this.inboxService.remove(inboxItemId, actor);
  }

  private async listNotifications(args: Record<string, unknown>, actor: AuthActor) {
    const unreadOnly = args.unreadOnly === true;
    const limit = this.clampInt(args.limit, 20, 1, 50);

    const notifications = await this.prisma.notification.findMany({
      where: {
        userId: actor.id,
        ...(unreadOnly ? { isRead: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        title: true,
        message: true,
        type: true,
        linkUrl: true,
        isRead: true,
        createdAt: true,
      },
    });

    const unreadCount = await this.prisma.notification.count({
      where: { userId: actor.id, isRead: false },
    });

    return {
      notifications,
      unreadCount,
      count: notifications.length,
    };
  }

  private async listClients(actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can list clients.');
    if (!this.clientsService) {
      throw new BadRequestException('Clients service is not available.');
    }
    return this.clientsService.list(actor);
  }

  private async createClient(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can create clients.');
    if (!this.clientsService) {
      throw new BadRequestException('Clients service is not available.');
    }
    const projectId = this.assertUuid(args.projectId, 'projectId');
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name || name.length > 120) {
      throw new BadRequestException('name must be between 1 and 120 characters.');
    }
    const email =
      typeof args.email === 'string' && args.email.trim() ? args.email.trim() : undefined;
    if (email && email.length > 200) {
      throw new BadRequestException('email must be at most 200 characters.');
    }
    const loginId =
      typeof args.loginId === 'string' && args.loginId.trim() ? args.loginId.trim() : undefined;
    if (loginId && loginId.length > 60) {
      throw new BadRequestException('loginId must be at most 60 characters.');
    }

    const result = await this.clientsService.create(
      { projectId, name, email, loginId },
      actor,
    );
    // Never expose plaintext/generated passwords in MCP JSON-RPC responses or LLM transcripts.
    return {
      client: result.client,
      securityNotice:
        'Temporary password was intentionally omitted from the MCP response. Set or share credentials securely via the REQly UI.',
    };
  }

  private async listRemunerations(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalActor(actor, 'Only freelancers and admins can view remunerations.');
    if (!this.remunerationService) {
      throw new BadRequestException('Remuneration service is not available.');
    }
    const projectId = !this.isMissing(args.projectId)
      ? this.assertUuid(args.projectId, 'projectId')
      : undefined;
    return this.remunerationService.listRemunerations(actor, projectId);
  }

  private async createProject(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Only freelancers and admins can create projects.');
    }

    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name || name.length > 120) {
      throw new BadRequestException('Project name is required (1–120 characters).');
    }

    const description =
      typeof args.description === 'string' && args.description.trim()
        ? args.description.trim().slice(0, 2000)
        : null;

    const status =
      typeof args.status === 'string' &&
      ['active', 'completed', 'archived'].includes(args.status)
        ? (args.status as 'active' | 'completed' | 'archived')
        : 'active';

    let organizationId: string | null = null;
    if (
      args.organizationId !== undefined &&
      args.organizationId !== null &&
      args.organizationId !== ''
    ) {
      const targetOrgId = this.assertUuid(args.organizationId, 'organizationId');
      if (!this.isSuperAdmin(actor)) {
        const member = await this.prisma.organizationMember.findFirst({
          where: { organizationId: targetOrgId, userId: actor.id, status: 'active' },
          select: { id: true },
        });
        if (!member) {
          throw new ForbiddenException('You do not have access to this organization.');
        }
      } else {
        const exists = await this.prisma.organization.findUnique({
          where: { id: targetOrgId },
          select: { id: true },
        });
        if (!exists) {
          throw new NotFoundException('Organization not found.');
        }
      }
      organizationId = targetOrgId;
    } else {
      const defaultMembership = await this.prisma.organizationMember.findFirst({
        where: { userId: actor.id, status: 'active' },
        orderBy: { createdAt: 'asc' },
        select: { organizationId: true },
      });
      organizationId = defaultMembership?.organizationId ?? null;
    }

    const created = await this.prisma.project.create({
      data: {
        ownerId: actor.id,
        organizationId,
        name,
        description,
        status,
      },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        organizationId: true,
        organization: { select: { id: true, name: true, slug: true } },
        createdAt: true,
      },
    });

    this.embeddings?.syncEntitySafe({
      projectId: created.id,
      entityType: 'project',
      entityId: created.id,
      visibility: 'client',
      text: `${created.name}${created.description ? `\n${created.description}` : ''}`,
    });

    return {
      ok: true,
      project: {
        id: created.id,
        name: created.name,
        description: created.description,
        status: created.status,
        organizationId: created.organizationId,
        organizationName: created.organization?.name ?? null,
        url: `/project/${created.id}`,
      },
    };
  }

  private async addProjectMember(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Only project owners and admins can add members.');
    }
    const projectId = this.assertUuid(args.projectId, 'projectId');
    const userId = this.assertUuid(args.userId, 'userId');
    const project = await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);

    if (!project.organizationId) {
      throw new BadRequestException(
        'Project must belong to an organization before adding organization members.',
      );
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: project.organizationId,
          userId,
        },
      },
      select: { status: true },
    });
    if (!membership || membership.status !== 'active') {
      throw new ForbiddenException(
        'Only active members of the project organization can be added to this project.',
      );
    }

    const memberRow = await this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId } },
      create: { projectId, userId, assignedBy: actor.id },
      update: {},
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    });

    this.realtime?.emitToProject(projectId, 'project:members_updated', { projectId });
    this.realtime?.emitToUser(userId, 'project:list_updated', { projectId, action: 'added' });
    if (userId !== actor.id) {
      await this.realtime?.notifyUser({
        userId,
        type: 'project_member_added',
        title: 'Added to Project',
        message: `${actor.name} added you to project "${project.name}".`,
        link: `/project/${projectId}`,
      });
    }

    return {
      ok: true,
      projectId,
      member: {
        id: memberRow.user.id,
        name: memberRow.user.name,
        email: memberRow.user.email,
        role: memberRow.user.role,
      },
    };
  }

  private async removeProjectMember(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Only project owners and admins can remove members.');
    }
    const projectId = this.assertUuid(args.projectId, 'projectId');
    const userId = this.assertUuid(args.userId, 'userId');
    const project = await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);

    if (project.ownerId && userId === project.ownerId) {
      throw new BadRequestException(
        'Project owner is always included in the project and cannot be removed.',
      );
    }

    await this.prisma.projectMember.deleteMany({
      where: { projectId, userId },
    });
    this.realtime?.emitToProject(projectId, 'project:members_updated', { projectId });
    this.realtime?.emitToUser(userId, 'project:list_updated', { projectId, action: 'removed' });
    return { ok: true, projectId, userId, removed: true };
  }

  private async deleteProject(args: Record<string, unknown>, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Only project owners and admins can delete projects.');
    }
    const projectId = this.assertUuid(args.projectId, 'projectId');
    const project = await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);

    await this.prisma.$transaction(async (tx) => {
      await tx.teamUser.updateMany({
        where: { projectId },
        data: { projectId: null },
      });
      await tx.project.delete({ where: { id: projectId } });
    });

    return { ok: true, projectId, name: project.name, deleted: true };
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

  // =========================================================================
  // Shared Write Helpers
  // =========================================================================

  private assertInternalAdmin(actor: AuthActor, action: string): void {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException(`Only freelancers or super admins can ${action}.`);
    }
  }

  private async assertOrgAccess(organizationId: string, actor: AuthActor): Promise<void> {
    this.assertInternalAdmin(actor, 'manage organization expenses');
    if (this.isSuperAdmin(actor)) return;
    const member = await this.prisma.organizationMember.findFirst({
      where: { organizationId, userId: actor.id },
      select: { id: true },
    });
    const org = member
      ? null
      : await this.prisma.organization.findFirst({
          where: { id: organizationId, ownerId: actor.id },
          select: { id: true },
        });
    if (!member && !org) {
      throw new ForbiddenException('You do not have access to this organization.');
    }
  }

  private async resolveTeamUserForStoryAssignment(
    projectId: string,
    actor: AuthActor,
    assigneeId?: string,
    assigneeName?: string,
  ): Promise<{ id: string; name: string }> {
    const rawName = typeof assigneeName === 'string' ? assigneeName.trim() : '';
    const isMe =
      !assigneeId &&
      (!rawName || rawName.toLowerCase() === 'me' || rawName.toLowerCase() === 'myself');

    const matchByProfileOrId = async (candidateId: string) => {
      const direct = await this.prisma.teamUser.findUnique({
        where: { id: candidateId },
        select: { id: true, name: true, username: true },
      });
      if (direct) return { id: direct.id, name: direct.name || direct.username || 'Member' };

      const profile = await this.prisma.freelancerProfile.findUnique({
        where: { id: candidateId },
        select: { id: true, name: true, reqlyId: true, email: true },
      });
      if (!profile) return null;

      const synced = await this.prisma.teamUser.findFirst({
        where: {
          OR: [
            ...(profile.email
              ? [{ email: { equals: profile.email, mode: 'insensitive' as const } }]
              : []),
            ...(profile.reqlyId ? [{ username: profile.reqlyId }] : []),
          ],
        },
        select: { id: true, name: true, username: true },
      });
      if (synced) return { id: synced.id, name: synced.name || synced.username || 'Member' };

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

      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { ownerId: true },
      });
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
      const inserted = await this.prisma.$queryRaw<
        Array<{ id: string; name: string; username: string }>
      >`
        INSERT INTO public.team_users (name, username, email, role, password_hash, status, owner_id, project_id)
        VALUES (
          ${profile.name || username},
          ${username},
          ${profile.email || null},
          'member',
          ${passwordHash},
          'active',
          ${ownerIdForRow}::uuid,
          ${projectId}::uuid
        )
        RETURNING id, name, username
      `;
      if (!inserted[0]) {
        throw new BadRequestException('Failed to create synced team member for assignment.');
      }
      return { id: inserted[0].id, name: inserted[0].name || inserted[0].username || 'Member' };
    };

    if (assigneeId) {
      this.assertUuid(assigneeId, 'assigneeId');
      const resolved = await matchByProfileOrId(assigneeId);
      if (!resolved) throw new NotFoundException('Assignee user not found.');
      return resolved;
    }

    if (isMe) {
      const resolved = await matchByProfileOrId(actor.id);
      if (!resolved) throw new NotFoundException('Could not resolve current user for assignment.');
      return resolved;
    }

    // Fuzzy lookup scoped to team users linked to this project
    const needle = rawName.toLowerCase();
    const projectTeam = await this.prisma.projectTeamMember.findMany({
      where: { projectId },
      select: { teamUser: { select: { id: true, name: true, username: true, email: true } } },
    });
    const matchedTeam = projectTeam.find(({ teamUser: u }) =>
      [u.name, u.username, u.email].some((v) => v && v.toLowerCase().includes(needle)),
    );
    if (matchedTeam) {
      return {
        id: matchedTeam.teamUser.id,
        name: matchedTeam.teamUser.name || matchedTeam.teamUser.username || 'Member',
      };
    }

    // Also check project owner & freelancer project members
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        ownerId: true,
        owner: { select: { id: true, name: true, email: true, reqlyId: true } },
        projectMembers: {
          select: { user: { select: { id: true, name: true, email: true, reqlyId: true } } },
        },
      },
    });
    const candidates = [
      ...(project?.owner ? [project.owner] : []),
      ...(project?.projectMembers.map((m) => m.user) ?? []),
    ];
    const matchedFreelancer = candidates.find((u) =>
      [u.name, u.email, u.reqlyId].some((v) => v && v.toLowerCase().includes(needle)),
    );
    if (matchedFreelancer) {
      const resolved = await matchByProfileOrId(matchedFreelancer.id);
      if (resolved) return resolved;
    }

    throw new NotFoundException(`No project member matched "${rawName}".`);
  }

  private async resolveTaskAssignee(
    projectId: string,
    actor: AuthActor,
    assigneeId?: string,
    assigneeName?: string,
  ): Promise<{ id: string; name: string; type: string }> {
    const rawName = typeof assigneeName === 'string' ? assigneeName.trim() : '';
    const isMe =
      !assigneeId &&
      (!rawName || rawName.toLowerCase() === 'me' || rawName.toLowerCase() === 'myself');

    if (isMe) {
      return {
        id: actor.id,
        name: actor.name || 'Member',
        type: actor.actorType === 'team_user' ? 'team_user' : 'freelancer',
      };
    }

    if (assigneeId) {
      this.assertUuid(assigneeId, 'assigneeId');
      const fp = await this.prisma.freelancerProfile.findUnique({
        where: { id: assigneeId },
        select: { id: true, name: true, email: true },
      });
      if (fp) return { id: fp.id, name: fp.name || fp.email || 'Member', type: 'freelancer' };
      const tu = await this.prisma.teamUser.findUnique({
        where: { id: assigneeId },
        select: { id: true, name: true, username: true },
      });
      if (tu) return { id: tu.id, name: tu.name || tu.username || 'Member', type: 'team_user' };
      throw new NotFoundException('Assignee user not found.');
    }

    const needle = rawName.toLowerCase();
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        owner: { select: { id: true, name: true, email: true, reqlyId: true } },
        projectMembers: {
          select: { user: { select: { id: true, name: true, email: true, reqlyId: true } } },
        },
      },
    });
    const freelancers = [
      ...(project?.owner ? [project.owner] : []),
      ...(project?.projectMembers.map((m) => m.user) ?? []),
    ];
    const fpMatch = freelancers.find((u) =>
      [u.name, u.email, u.reqlyId].some((v) => v && v.toLowerCase().includes(needle)),
    );
    if (fpMatch) return { id: fpMatch.id, name: fpMatch.name || fpMatch.email || 'Member', type: 'freelancer' };

    const team = await this.prisma.projectTeamMember.findMany({
      where: { projectId },
      select: { teamUser: { select: { id: true, name: true, username: true, email: true } } },
    });
    const tuMatch = team.find(({ teamUser: u }) =>
      [u.name, u.username, u.email].some((v) => v && v.toLowerCase().includes(needle)),
    );
    if (tuMatch) {
      return {
        id: tuMatch.teamUser.id,
        name: tuMatch.teamUser.name || tuMatch.teamUser.username || 'Member',
        type: 'team_user',
      };
    }
    throw new NotFoundException(`No project member matched "${rawName}".`);
  }

  private parseOptionalDate(value: unknown, field: string): Date | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'string') throw new BadRequestException(`${field} must be an ISO date string`);
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid ${field} date`);
    return d;
  }

  // =========================================================================
  // Batch 1: Story / Bug Assignment & Story Actions
  // =========================================================================

  private async assignStoryReviewer(args: Record<string, unknown>, actor: AuthActor) {
    const storyId = this.assertUuid(args.storyId, 'storyId');
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, projectId: true, trackingCode: true, title: true },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const assignee = await this.resolveTeamUserForStoryAssignment(
      story.projectId,
      actor,
      typeof args.assigneeId === 'string' ? args.assigneeId : undefined,
      typeof args.assigneeName === 'string' ? args.assigneeName : undefined,
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.storyReviewer.deleteMany({
        where: { storyId, teamUserId: { not: assignee.id } },
      });
      await tx.storyReviewer.upsert({
        where: { storyId_teamUserId: { storyId, teamUserId: assignee.id } },
        create: { storyId, teamUserId: assignee.id, assignedBy: actor.id },
        update: {},
      });
    });

    return {
      ok: true,
      storyId: story.id,
      trackingCode: story.trackingCode,
      title: story.title,
      assignee,
    };
  }

  private async removeStoryReviewer(args: Record<string, unknown>, actor: AuthActor) {
    const storyId = this.assertUuid(args.storyId, 'storyId');
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, projectId: true, trackingCode: true, title: true },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const where =
      typeof args.assigneeId === 'string'
        ? { storyId, teamUserId: this.assertUuid(args.assigneeId, 'assigneeId') }
        : { storyId };
    const result = await this.prisma.storyReviewer.deleteMany({ where });
    return {
      ok: true,
      storyId: story.id,
      trackingCode: story.trackingCode,
      removedCount: result.count,
    };
  }

  private async bulkAssignStories(args: Record<string, unknown>, actor: AuthActor) {
    const rawIds = Array.isArray(args.storyIds) ? args.storyIds : [];
    const hasExplicitIds = rawIds.length > 0;
    let stories: Array<{ id: string; projectId: string; trackingCode: string | null; title: string }>;

    if (hasExplicitIds) {
      if (rawIds.length > 100) {
        throw new BadRequestException('Cannot bulk assign more than 100 stories at once.');
      }
      const ids = rawIds.map((id) => this.assertUuid(id, 'storyIds'));
      stories = await this.prisma.story.findMany({
        where: { id: { in: ids } },
        select: { id: true, projectId: true, trackingCode: true, title: true },
      });
      const projectIds = [...new Set(stories.map((s) => s.projectId))];
      for (const pid of projectIds) {
        await this.projectAccess.assertProjectAccess(pid, actor);
      }
    } else {
      const projectId = this.assertUuid(args.projectId, 'projectId');
      await this.projectAccess.assertProjectAccess(projectId, actor);
      const storyType = typeof args.storyType === 'string' ? args.storyType.trim().toLowerCase() : undefined;
      const status = typeof args.status === 'string' ? args.status.trim() : undefined;
      const unassignedOnly = args.unassignedOnly === true;

      stories = await this.prisma.story.findMany({
        where: {
          projectId,
          ...(storyType ? { storyType: { equals: storyType, mode: 'insensitive' } } : {}),
          ...(status ? { status } : {}),
          ...(unassignedOnly ? { reviewers: { none: {} } } : {}),
        },
        select: { id: true, projectId: true, trackingCode: true, title: true },
        take: 100,
      });
    }

    if (stories.length === 0) {
      return { ok: true, assignedCount: 0, stories: [] };
    }

    const primaryProjectId = stories[0].projectId;
    const assignee = await this.resolveTeamUserForStoryAssignment(
      primaryProjectId,
      actor,
      typeof args.assigneeId === 'string' ? args.assigneeId : undefined,
      typeof args.assigneeName === 'string' ? args.assigneeName : undefined,
    );

    const storyIds = stories.map((s) => s.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.storyReviewer.deleteMany({
        where: { storyId: { in: storyIds }, teamUserId: { not: assignee.id } },
      });
      for (const sid of storyIds) {
        await tx.storyReviewer.upsert({
          where: { storyId_teamUserId: { storyId: sid, teamUserId: assignee.id } },
          create: { storyId: sid, teamUserId: assignee.id, assignedBy: actor.id },
          update: {},
        });
      }
    });

    return {
      ok: true,
      assignedCount: stories.length,
      assignee,
      stories: stories.map((s) => ({
        id: s.id,
        trackingCode: s.trackingCode,
        title: s.title,
      })),
    };
  }

  private async deleteStory(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'delete stories');
    const storyId = this.assertUuid(args.storyId, 'storyId');
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, projectId: true, trackingCode: true, title: true },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);
    await this.prisma.story.delete({ where: { id: storyId } });
    return { ok: true, deletedStoryId: story.id, trackingCode: story.trackingCode, title: story.title };
  }

  private async reviewStory(args: Record<string, unknown>, actor: AuthActor) {
    const storyId = this.assertUuid(args.storyId, 'storyId');
    const decision = typeof args.decision === 'string' ? args.decision : '';
    if (decision !== 'approved' && decision !== 'changes_requested') {
      throw new BadRequestException('decision must be approved or changes_requested');
    }
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, projectId: true, trackingCode: true, title: true },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const now = new Date();
    const isClient = actor.actorType === 'client';
    const updated = await this.prisma.story.update({
      where: { id: storyId },
      data: isClient
        ? {
            clientReviewStatus: decision,
            clientApprovedById: actor.id,
            clientApprovedByName: actor.name ?? 'Client',
            clientApprovedAt: now,
          }
        : {
            teamReviewStatus: decision,
            teamApprovedById: actor.id,
            teamApprovedByName: actor.name ?? 'Member',
            teamApprovedAt: now,
          },
      select: {
        id: true,
        trackingCode: true,
        title: true,
        teamReviewStatus: true,
        clientReviewStatus: true,
      },
    });
    return { ok: true, ...updated };
  }

  // =========================================================================
  // Batch 2: Tasks & Timers
  // =========================================================================

  private async createTask(args: Record<string, unknown>, actor: AuthActor) {
    let storyId: string | undefined;
    if (typeof args.storyId === 'string' && args.storyId.trim()) {
      storyId = this.assertUuid(args.storyId.trim(), 'storyId');
    }

    let projectId: string;
    const rawProjectId =
      typeof args.projectId === 'string' ? args.projectId.trim() : '';

    if (storyId) {
      const story = await this.prisma.story.findUnique({
        where: { id: storyId },
        select: { id: true, projectId: true },
      });
      if (!story) {
        throw new NotFoundException('Story not found.');
      }
      if (rawProjectId && UUID_RE.test(rawProjectId) && rawProjectId !== story.projectId) {
        throw new BadRequestException('Story does not belong to the specified project.');
      }
      projectId = story.projectId;
    } else {
      projectId = this.assertUuid(rawProjectId, 'projectId');
    }

    await this.projectAccess.assertProjectAccess(projectId, actor);

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title || title.length > 300) {
      throw new BadRequestException('title must be between 1 and 300 characters');
    }

    const rawAssigneeId =
      typeof args.assigneeId === 'string' && args.assigneeId.trim()
        ? args.assigneeId.trim()
        : undefined;
    const rawAssigneeName =
      typeof args.assigneeName === 'string' && args.assigneeName.trim()
        ? args.assigneeName.trim()
        : undefined;
    const assignee =
      rawAssigneeId || rawAssigneeName
        ? await this.resolveTaskAssignee(
            projectId,
            actor,
            rawAssigneeId,
            rawAssigneeName,
          )
        : null;

    const trackingCode = await generateUniqueTrackingCode(async (c) =>
      Boolean(await this.prisma.task.findUnique({ where: { trackingCode: c }, select: { id: true } })),
    );

    const rawCategory =
      typeof args.category === 'string' && args.category.trim()
        ? args.category.trim()
        : null;
    const rawDueDate =
      typeof args.dueDate === 'string' && args.dueDate.trim()
        ? args.dueDate.trim()
        : undefined;

    const task = await this.prisma.task.create({
      data: {
        projectId,
        storyId: storyId ?? null,
        trackingCode,
        title,
        description: typeof args.description === 'string' ? args.description.slice(0, 5000) : '',
        status: typeof args.status === 'string' && args.status.trim() ? args.status.trim() : 'todo',
        priority: typeof args.priority === 'string' && args.priority.trim() ? args.priority.trim() : 'medium',
        category: rawCategory,
        dueDate: this.parseOptionalDate(rawDueDate, 'dueDate') ?? null,
        assigneeId: assignee?.id ?? null,
        assigneeType: assignee?.type ?? null,
        assigneeName: assignee?.name ?? null,
        assignees: assignee ? [{ id: assignee.id, name: assignee.name, type: assignee.type }] : [],
        createdById: actor.id,
        createdByType: actor.actorType,
        createdByName: actor.name ?? 'Member',
      },
      select: {
        id: true,
        trackingCode: true,
        title: true,
        status: true,
        priority: true,
        assigneeName: true,
      },
    });

    this.realtime?.emitToProject(projectId, 'task:updated', {
      projectId,
      taskId: task.id,
    });

    return { ok: true, task };
  }

  private async updateTask(args: Record<string, unknown>, actor: AuthActor) {
    const taskId = this.assertUuid(args.taskId, 'taskId');
    const existing = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!existing) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    const data: Record<string, unknown> = {};
    if (typeof args.title === 'string' && args.title.trim()) data.title = args.title.trim().slice(0, 300);
    if (typeof args.description === 'string') data.description = args.description.slice(0, 5000);
    if (typeof args.status === 'string') data.status = args.status;
    if (typeof args.priority === 'string') data.priority = args.priority;
    if (typeof args.blockerReason === 'string') data.blockerReason = args.blockerReason.slice(0, 500);
    if (typeof args.category === 'string') data.category = args.category;
    if (args.dueDate !== undefined) data.dueDate = this.parseOptionalDate(args.dueDate, 'dueDate') ?? null;

    if (args.unassign === true) {
      data.assigneeId = null;
      data.assigneeType = null;
      data.assigneeName = null;
      data.assignees = [];
    } else if (args.assigneeId || args.assigneeName) {
      const assignee = await this.resolveTaskAssignee(
        existing.projectId,
        actor,
        typeof args.assigneeId === 'string' ? args.assigneeId : undefined,
        typeof args.assigneeName === 'string' ? args.assigneeName : undefined,
      );
      data.assigneeId = assignee.id;
      data.assigneeType = assignee.type;
      data.assigneeName = assignee.name;
      data.assignees = [{ id: assignee.id, name: assignee.name, type: assignee.type }];
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No updatable fields provided.');
    }

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data,
      select: {
        id: true,
        trackingCode: true,
        title: true,
        status: true,
        priority: true,
        assigneeName: true,
      },
    });
    return { ok: true, task: updated };
  }

  private async bulkAssignTasks(args: Record<string, unknown>, actor: AuthActor) {
    const rawIds = Array.isArray(args.taskIds) ? args.taskIds : [];
    let tasks: Array<{ id: string; projectId: string; trackingCode: string | null; title: string }>;

    if (rawIds.length > 0) {
      if (rawIds.length > 100) {
        throw new BadRequestException('Cannot bulk assign more than 100 tasks at once.');
      }
      const ids = rawIds.map((id) => this.assertUuid(id, 'taskIds'));
      tasks = await this.prisma.task.findMany({
        where: { id: { in: ids } },
        select: { id: true, projectId: true, trackingCode: true, title: true },
      });
      for (const pid of new Set(tasks.map((t) => t.projectId))) {
        await this.projectAccess.assertProjectAccess(pid, actor);
      }
    } else {
      const projectId = this.assertUuid(args.projectId, 'projectId');
      await this.projectAccess.assertProjectAccess(projectId, actor);
      tasks = await this.prisma.task.findMany({
        where: {
          projectId,
          ...(typeof args.status === 'string' ? { status: args.status } : {}),
          ...(args.unassignedOnly === true ? { assigneeId: null } : {}),
        },
        select: { id: true, projectId: true, trackingCode: true, title: true },
        take: 100,
      });
    }

    if (tasks.length === 0) return { ok: true, assignedCount: 0, tasks: [] };

    const assignee = await this.resolveTaskAssignee(
      tasks[0].projectId,
      actor,
      typeof args.assigneeId === 'string' ? args.assigneeId : undefined,
      typeof args.assigneeName === 'string' ? args.assigneeName : undefined,
    );

    await this.prisma.task.updateMany({
      where: { id: { in: tasks.map((t) => t.id) } },
      data: {
        assigneeId: assignee.id,
        assigneeType: assignee.type,
        assigneeName: assignee.name,
        assignees: [{ id: assignee.id, name: assignee.name, type: assignee.type }],
      },
    });

    return {
      ok: true,
      assignedCount: tasks.length,
      assignee,
      tasks: tasks.map((t) => ({ id: t.id, trackingCode: t.trackingCode, title: t.title })),
    };
  }

  private async deleteTask(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'delete tasks');
    const taskId = this.assertUuid(args.taskId, 'taskId');
    const existing = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true, trackingCode: true, title: true },
    });
    if (!existing) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);
    await this.prisma.task.delete({ where: { id: taskId } });
    return { ok: true, deletedTaskId: existing.id, trackingCode: existing.trackingCode, title: existing.title };
  }

  private async startTaskTimer(args: Record<string, unknown>, actor: AuthActor) {
    const taskId = this.assertUuid(args.taskId, 'taskId');
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true, trackingCode: true, title: true, status: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const now = new Date();
    const activeLogs = await this.prisma.taskTimeLog.findMany({
      where: { actorId: actor.id, endedAt: null },
      select: { id: true, taskId: true, projectId: true, startedAt: true },
    });

    const log = await this.prisma.$transaction(async (tx) => {
      for (const active of activeLogs) {
        const secs = Math.max(0, Math.round((now.getTime() - active.startedAt.getTime()) / 1000));
        await tx.taskTimeLog.update({
          where: { id: active.id },
          data: { endedAt: now, durationSeconds: secs },
        });
      }
      if (task.status === 'todo') {
        await tx.task.update({ where: { id: taskId }, data: { status: 'in_progress' } });
      }
      return tx.taskTimeLog.create({
        data: {
          taskId,
          projectId: task.projectId,
          actorId: actor.id,
          actorType: actor.actorType,
          actorName: actor.name ?? 'Member',
          startedAt: now,
        },
        select: { id: true, startedAt: true },
      });
    });

    for (const active of activeLogs) {
      this.realtime?.emitToProject(active.projectId, 'task:updated', {
        projectId: active.projectId,
        taskId: active.taskId,
      });
    }
    this.realtime?.emitToProject(task.projectId, 'task:updated', {
      projectId: task.projectId,
      taskId: task.id,
    });

    return {
      ok: true,
      taskId: task.id,
      trackingCode: task.trackingCode,
      title: task.title,
      stoppedPreviousCount: activeLogs.length,
      startedAt: log.startedAt.toISOString(),
    };
  }

  private async stopTaskTimer(args: Record<string, unknown>, actor: AuthActor) {
    const taskId = typeof args.taskId === 'string' ? this.assertUuid(args.taskId, 'taskId') : undefined;
    const now = new Date();
    const activeLogs = await this.prisma.taskTimeLog.findMany({
      where: {
        actorId: actor.id,
        endedAt: null,
        ...(taskId ? { taskId } : {}),
      },
      include: { task: { select: { id: true, trackingCode: true, title: true } } },
    });
    if (activeLogs.length === 0) {
      return { ok: true, stoppedCount: 0, message: 'No active timer found.' };
    }
    const note = typeof args.note === 'string' ? args.note.slice(0, 500) : undefined;
    const stopped: Array<{ taskId: string; trackingCode: string | null; title: string; durationSeconds: number }> = [];
    for (const log of activeLogs) {
      const durationSeconds = Math.max(0, Math.round((now.getTime() - log.startedAt.getTime()) / 1000));
      await this.prisma.taskTimeLog.update({
        where: { id: log.id },
        data: { endedAt: now, durationSeconds, ...(note ? { note } : {}) },
      });
      stopped.push({
        taskId: log.task.id,
        trackingCode: log.task.trackingCode,
        title: log.task.title,
        durationSeconds,
      });
      this.realtime?.emitToProject(log.projectId, 'task:updated', {
        projectId: log.projectId,
        taskId: log.task.id,
      });
    }
    return { ok: true, stoppedCount: stopped.length, stopped };
  }

  private async addTaskNote(args: Record<string, unknown>, actor: AuthActor) {
    const taskId = this.assertUuid(args.taskId, 'taskId');
    const content = typeof args.content === 'string' ? args.content.trim() : '';
    if (!content) throw new BadRequestException('content is required');
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const note = await this.prisma.taskNote.create({
      data: {
        taskId,
        authorId: actor.id,
        authorType: actor.actorType,
        authorName: actor.name ?? 'Member',
        content: content.slice(0, 3000),
      },
      select: { id: true, content: true, createdAt: true },
    });
    return { ok: true, taskId, note };
  }

  private async addManualTimeLog(args: Record<string, unknown>, actor: AuthActor) {
    const taskId = this.assertUuid(args.taskId, 'taskId');
    const minutes = Number(args.durationMinutes);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
      throw new BadRequestException('durationMinutes must be between 1 and 1440');
    }
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true, trackingCode: true, title: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    await this.projectAccess.assertProjectAccess(task.projectId, actor);

    const durationSeconds = Math.round(minutes * 60);
    const endedAt = new Date();
    const startedAt = new Date(endedAt.getTime() - durationSeconds * 1000);
    const log = await this.prisma.taskTimeLog.create({
      data: {
        taskId,
        projectId: task.projectId,
        actorId: actor.id,
        actorType: actor.actorType,
        actorName: actor.name ?? 'Member',
        startedAt,
        endedAt,
        durationSeconds,
        note: typeof args.note === 'string' ? args.note.slice(0, 500) : null,
        isManual: true,
        billable: args.billable !== false,
      },
      select: { id: true, durationSeconds: true },
    });
    return { ok: true, taskId, trackingCode: task.trackingCode, logId: log.id, durationSeconds: log.durationSeconds };
  }

  // =========================================================================
  // Batch 3: Epics, Notes, Meetings & Feedback
  // =========================================================================

  private async updateEpic(args: Record<string, unknown>, actor: AuthActor) {
    const epicId = this.assertUuid(args.epicId, 'epicId');
    const epic = await this.prisma.epic.findUnique({
      where: { id: epicId },
      select: { id: true, projectId: true },
    });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    const data: Record<string, unknown> = {};
    if (typeof args.title === 'string' && args.title.trim()) data.name = args.title.trim().slice(0, 200);
    if (typeof args.description === 'string') data.description = args.description.slice(0, 5000);
    if (typeof args.status === 'string') data.status = args.status;
    if (typeof args.priority === 'string') data.priority = args.priority;
    if (typeof args.sortOrder === 'number' && Number.isFinite(args.sortOrder)) {
      data.sortOrder = Math.max(0, Math.trunc(args.sortOrder));
    }
    if (Object.keys(data).length === 0) throw new BadRequestException('No updatable fields provided.');

    const updated = await this.prisma.epic.update({
      where: { id: epicId },
      data,
      select: { id: true, name: true, status: true, priority: true },
    });
    return { ok: true, epic: updated };
  }

  private async deleteEpic(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'delete epics');
    const epicId = this.assertUuid(args.epicId, 'epicId');
    const epic = await this.prisma.epic.findUnique({
      where: { id: epicId },
      select: { id: true, projectId: true, name: true },
    });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);
    await this.prisma.epic.delete({ where: { id: epicId } });
    return { ok: true, deletedEpicId: epic.id, name: epic.name };
  }

  private async createNote(args: Record<string, unknown>, actor: AuthActor) {
    const projectId = this.assertUuid(args.projectId, 'projectId');
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) throw new BadRequestException('title is required');

    const note = await this.prisma.projectNote.create({
      data: {
        projectId,
        epicId: typeof args.epicId === 'string' ? this.assertUuid(args.epicId, 'epicId') : null,
        title: title.slice(0, 200),
        content: typeof args.content === 'string' ? args.content.slice(0, 20000) : '',
        tags: this.asStringArray(args.tags).slice(0, 20),
        isClientVisible: args.isClientVisible === true,
        createdById: actor.id,
        createdByName: actor.name ?? 'Member',
      },
      select: { id: true, title: true, status: true },
    });
    return { ok: true, note };
  }

  private async updateNote(args: Record<string, unknown>, actor: AuthActor) {
    const noteId = this.assertUuid(args.noteId, 'noteId');
    const existing = await this.prisma.projectNote.findUnique({
      where: { id: noteId },
      select: { id: true, projectId: true },
    });
    if (!existing) throw new NotFoundException('Note not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    const data: Record<string, unknown> = {};
    if (typeof args.title === 'string' && args.title.trim()) data.title = args.title.trim().slice(0, 200);
    if (typeof args.content === 'string') data.content = args.content.slice(0, 20000);
    if (Array.isArray(args.tags)) data.tags = this.asStringArray(args.tags).slice(0, 20);
    if (args.status === 'active' || args.status === 'archived') data.status = args.status;
    if (typeof args.isClientVisible === 'boolean') data.isClientVisible = args.isClientVisible;
    if (Object.keys(data).length === 0) throw new BadRequestException('No updatable fields provided.');

    const updated = await this.prisma.projectNote.update({
      where: { id: noteId },
      data,
      select: { id: true, title: true, status: true },
    });
    return { ok: true, note: updated };
  }

  private async deleteNote(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'delete notes');
    const noteId = this.assertUuid(args.noteId, 'noteId');
    const existing = await this.prisma.projectNote.findUnique({
      where: { id: noteId },
      select: { id: true, projectId: true, title: true },
    });
    if (!existing) throw new NotFoundException('Note not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);
    await this.prisma.projectNote.delete({ where: { id: noteId } });
    return { ok: true, deletedNoteId: existing.id, title: existing.title };
  }

  private async createMeeting(args: Record<string, unknown>, actor: AuthActor) {
    const projectId = this.assertUuid(args.projectId, 'projectId');
    await this.projectAccess.assertProjectAccess(projectId, actor);

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    const agenda = typeof args.agenda === 'string' ? args.agenda.trim() : '';
    const startAt = this.parseOptionalDate(args.startAt, 'startAt');
    const endAt = this.parseOptionalDate(args.endAt, 'endAt');
    if (!title || !agenda || !startAt || !endAt) {
      throw new BadRequestException('title, agenda, startAt, and endAt are required');
    }
    if (endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException('endAt must be after startAt');
    }

    const meeting = await this.prisma.projectMeeting.create({
      data: {
        projectId,
        title: title.slice(0, 200),
        agenda: agenda.slice(0, 3000),
        meetingType: typeof args.meetingType === 'string' ? args.meetingType : 'discussion',
        platform: typeof args.platform === 'string' ? args.platform : 'google_meet',
        meetingUrl: typeof args.meetingUrl === 'string' ? args.meetingUrl.slice(0, 500) : null,
        startAt,
        endAt,
        timezone: typeof args.timezone === 'string' ? args.timezone.slice(0, 60) : 'Asia/Kolkata',
        createdById: actor.id,
        createdByName: actor.name ?? 'Member',
        createdByType: actor.actorType,
      },
      select: { id: true, title: true, startAt: true, endAt: true, status: true },
    });
    return { ok: true, meeting };
  }

  private async updateMeeting(args: Record<string, unknown>, actor: AuthActor) {
    const meetingId = this.assertUuid(args.meetingId, 'meetingId');
    const existing = await this.prisma.projectMeeting.findUnique({
      where: { id: meetingId },
      select: { id: true, projectId: true },
    });
    if (!existing) throw new NotFoundException('Meeting not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);

    const data: Record<string, unknown> = {
      updatedById: actor.id,
      updatedByName: actor.name ?? 'Member',
    };
    if (typeof args.title === 'string' && args.title.trim()) data.title = args.title.trim().slice(0, 200);
    if (typeof args.agenda === 'string' && args.agenda.trim()) data.agenda = args.agenda.trim().slice(0, 3000);
    if (typeof args.status === 'string') data.status = args.status;
    if (typeof args.cancellationReason === 'string') data.cancellationReason = args.cancellationReason.slice(0, 500);
    if (typeof args.meetingUrl === 'string') data.meetingUrl = args.meetingUrl.slice(0, 500);
    if (args.startAt !== undefined) data.startAt = this.parseOptionalDate(args.startAt, 'startAt');
    if (args.endAt !== undefined) data.endAt = this.parseOptionalDate(args.endAt, 'endAt');

    const updated = await this.prisma.projectMeeting.update({
      where: { id: meetingId },
      data,
      select: { id: true, title: true, status: true, startAt: true, endAt: true },
    });
    return { ok: true, meeting: updated };
  }

  private async deleteMeeting(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'delete meetings');
    const meetingId = this.assertUuid(args.meetingId, 'meetingId');
    const existing = await this.prisma.projectMeeting.findUnique({
      where: { id: meetingId },
      select: { id: true, projectId: true, title: true },
    });
    if (!existing) throw new NotFoundException('Meeting not found');
    await this.projectAccess.assertProjectAccess(existing.projectId, actor);
    await this.prisma.projectMeeting.delete({ where: { id: meetingId } });
    return { ok: true, deletedMeetingId: existing.id, title: existing.title };
  }

  private async addStoryFeedback(args: Record<string, unknown>, actor: AuthActor) {
    const storyId = this.assertUuid(args.storyId, 'storyId');
    const body = typeof args.body === 'string' ? args.body.trim() : '';
    if (!body) throw new BadRequestException('body is required');
    const story = await this.prisma.story.findUnique({
      where: { id: storyId },
      select: { id: true, projectId: true, trackingCode: true },
    });
    if (!story) throw new NotFoundException('Story not found');
    await this.projectAccess.assertProjectAccess(story.projectId, actor);

    const authorType = actor.actorType === 'client' ? 'client' : actor.actorType === 'team_user' ? 'team_user' : 'freelancer';
    const thread = await this.prisma.storyFeedbackThread.create({
      data: {
        storyId,
        sectionType: typeof args.sectionType === 'string' ? args.sectionType : 'general',
        createdByType: authorType,
        createdById: actor.id,
        createdByName: actor.name ?? 'Member',
        messages: {
          create: {
            authorType,
            authorId: actor.id,
            authorName: actor.name ?? 'Member',
            body: body.slice(0, 3000),
          },
        },
      },
      select: { id: true, status: true },
    });
    return { ok: true, storyId, trackingCode: story.trackingCode, threadId: thread.id };
  }

  private async addEpicFeedback(args: Record<string, unknown>, actor: AuthActor) {
    const epicId = this.assertUuid(args.epicId, 'epicId');
    const body = typeof args.body === 'string' ? args.body.trim() : '';
    if (!body) throw new BadRequestException('body is required');
    const epic = await this.prisma.epic.findUnique({
      where: { id: epicId },
      select: { id: true, projectId: true, name: true },
    });
    if (!epic) throw new NotFoundException('Epic not found');
    await this.projectAccess.assertProjectAccess(epic.projectId, actor);

    const authorType = actor.actorType === 'client' ? 'client' : actor.actorType === 'team_user' ? 'team_user' : 'admin';
    const thread = await this.prisma.epicFeedbackThread.create({
      data: {
        epicId,
        createdByType: authorType,
        createdById: actor.id,
        createdByName: actor.name ?? 'Member',
        messages: {
          create: {
            authorType,
            authorId: actor.id,
            authorName: actor.name ?? 'Member',
            body: body.slice(0, 3000),
          },
        },
      },
      select: { id: true, status: true },
    });
    return { ok: true, epicId, epicName: epic.name, threadId: thread.id };
  }

  // =========================================================================
  // Batch 4: Inbox, Expenses & Notifications
  // =========================================================================

  private async createInboxItem(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'create inbox items');
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) throw new BadRequestException('title is required');
    const item = await this.prisma.projectInboxItem.create({
      data: {
        ownerId: actor.id,
        title: title.slice(0, 200),
        description: typeof args.description === 'string' ? args.description.slice(0, 5000) : '',
        type: typeof args.type === 'string' ? args.type.slice(0, 40) : 'idea',
        priority: typeof args.priority === 'string' ? args.priority : 'medium',
        notes: typeof args.notes === 'string' ? args.notes.slice(0, 5000) : '',
      },
      select: { id: true, title: true, type: true, status: true, priority: true },
    });
    return { ok: true, item };
  }

  private async updateInboxItem(args: Record<string, unknown>, actor: AuthActor) {
    this.assertInternalAdmin(actor, 'update inbox items');
    const inboxItemId = this.assertUuid(args.inboxItemId, 'inboxItemId');
    const existing = await this.prisma.projectInboxItem.findUnique({
      where: { id: inboxItemId },
      select: { id: true, ownerId: true },
    });
    if (!existing) throw new NotFoundException('Inbox item not found');
    if (!this.isSuperAdmin(actor) && existing.ownerId !== actor.id) {
      throw new ForbiddenException('You do not have access to this inbox item.');
    }

    const data: Record<string, unknown> = {};
    if (typeof args.title === 'string' && args.title.trim()) data.title = args.title.trim().slice(0, 200);
    if (typeof args.description === 'string') data.description = args.description.slice(0, 5000);
    if (typeof args.status === 'string') data.status = args.status.slice(0, 40);
    if (typeof args.priority === 'string') data.priority = args.priority;
    if (typeof args.notes === 'string') data.notes = args.notes.slice(0, 5000);
    if (Object.keys(data).length === 0) throw new BadRequestException('No updatable fields provided.');

    const updated = await this.prisma.projectInboxItem.update({
      where: { id: inboxItemId },
      data,
      select: { id: true, title: true, status: true, priority: true },
    });
    return { ok: true, item: updated };
  }

  private async createExpense(args: Record<string, unknown>, actor: AuthActor) {
    const organizationId = this.assertUuid(args.organizationId, 'organizationId');
    await this.assertOrgAccess(organizationId, actor);

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    const category = typeof args.category === 'string' ? args.category : '';
    const amount = Number(args.amount);
    if (!title || !category || !Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('title, category, and positive amount are required');
    }

    const expenseDate = this.parseOptionalDate(args.expenseDate, 'expenseDate') ?? new Date();
    const renewalDate = this.parseOptionalDate(args.renewalDate, 'renewalDate') ?? null;
    const expense = await this.prisma.organizationExpense.create({
      data: {
        organizationId,
        title: title.slice(0, 160),
        category: category.slice(0, 32),
        amount,
        currency: typeof args.currency === 'string' ? args.currency.slice(0, 10) : 'INR',
        expenseDate,
        vendor: typeof args.vendor === 'string' ? args.vendor.slice(0, 120) : null,
        billingCycle: typeof args.billingCycle === 'string' ? args.billingCycle : 'one_time',
        renewalDate,
        notes: typeof args.notes === 'string' ? args.notes.slice(0, 2000) : null,
        createdById: actor.id,
        createdByName: actor.name ?? 'Member',
      },
      select: { id: true, title: true, category: true, amount: true, currency: true },
    });
    return { ok: true, expense: { ...expense, amount: Number(expense.amount).toFixed(2) } };
  }

  private async updateExpense(args: Record<string, unknown>, actor: AuthActor) {
    const expenseId = this.assertUuid(args.expenseId, 'expenseId');
    const existing = await this.prisma.organizationExpense.findUnique({
      where: { id: expenseId },
      select: { id: true, organizationId: true },
    });
    if (!existing) throw new NotFoundException('Expense not found');
    await this.assertOrgAccess(existing.organizationId, actor);

    const data: Record<string, unknown> = {};
    if (typeof args.title === 'string' && args.title.trim()) data.title = args.title.trim().slice(0, 160);
    if (typeof args.category === 'string') data.category = args.category.slice(0, 32);
    if (args.amount !== undefined) {
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('amount must be positive');
      data.amount = amount;
    }
    if (typeof args.currency === 'string') data.currency = args.currency.slice(0, 10);
    if (typeof args.reimbursementStatus === 'string') data.reimbursementStatus = args.reimbursementStatus;
    if (typeof args.vendor === 'string') data.vendor = args.vendor.slice(0, 120);
    if (typeof args.notes === 'string') data.notes = args.notes.slice(0, 2000);
    if (Object.keys(data).length === 0) throw new BadRequestException('No updatable fields provided.');

    const updated = await this.prisma.organizationExpense.update({
      where: { id: expenseId },
      data,
      select: { id: true, title: true, amount: true, currency: true, reimbursementStatus: true },
    });
    return { ok: true, expense: { ...updated, amount: Number(updated.amount).toFixed(2) } };
  }

  private async markNotificationsRead(args: Record<string, unknown>, actor: AuthActor) {
    if (args.markAllRead === true) {
      const result = await this.prisma.notification.updateMany({
        where: { userId: actor.id, isRead: false },
        data: { isRead: true },
      });
      return { ok: true, updatedCount: result.count };
    }
    if (typeof args.notificationId === 'string') {
      const notificationId = this.assertUuid(args.notificationId, 'notificationId');
      const result = await this.prisma.notification.updateMany({
        where: { id: notificationId, userId: actor.id },
        data: { isRead: true },
      });
      return { ok: true, updatedCount: result.count };
    }
    throw new BadRequestException('Provide notificationId or markAllRead: true');
  }
}
