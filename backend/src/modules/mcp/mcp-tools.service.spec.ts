import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MCP_TOOL_DEFINITIONS, McpToolsService } from './mcp-tools.service.js';

describe('McpToolsService', () => {
  const projectAccessMock = {
    assertProjectAccess: vi.fn(),
    assertProjectOwnerOrAdmin: vi.fn(),
    getAccessibleProjectIds: vi.fn().mockResolvedValue([]),
  };

  const embeddingsMock = {
    searchSimilar: vi.fn().mockResolvedValue([]),
    syncEntitySafe: vi.fn(),
  };

  const prismaMock = {
    project: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    epic: {
      findMany: vi.fn(),
    },
    story: {
      groupBy: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    storyRevision: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
  };

  let service: McpToolsService;

  const freelancer = {
    id: '11111111-1111-4111-8111-111111111111',
    actorType: 'freelancer' as const,
    role: 'freelancer',
    name: 'Freelancer',
    email: 'f@example.com',
  };

  const superAdmin = {
    id: '22222222-2222-4222-8222-222222222222',
    actorType: 'super_admin' as const,
    role: 'super_admin',
    name: 'Super Admin',
    email: 'sa@example.com',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new McpToolsService(
      prismaMock as any,
      projectAccessMock as any,
      embeddingsMock as any,
    );
  });

  it('registers all 72 expected MCP tools', () => {
    expect(MCP_TOOL_DEFINITIONS).toHaveLength(72);
    const names = MCP_TOOL_DEFINITIONS.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'list_projects',
        'get_project_details',
        'update_project',
        'list_project_members',
        'list_organizations',
        'update_organization',
        'list_organization_members',
        'add_organization_member',
        'remove_organization_member',
        'update_organization_member_role',
        'lookup_organization_member',
        'create_organization',
        'get_organization_details',
        'invite_organization_member',
        'revoke_organization_invite',
        'leave_organization',
        'delete_organization',
        'delete_expense',
        'get_task_details',
        'list_inbox_items',
        'delete_inbox_item',
        'list_notifications',
        'list_clients',
        'create_client',
        'list_remunerations',
        'create_project',
        'add_project_member',
        'remove_project_member',
        'delete_project',
        'list_epics',
        'list_stories',
        'get_story_details',
        'get_pending_reviews',
        'get_epic_spec',
        'create_epic',
        'update_epic',
        'delete_epic',
        'create_story',
        'update_story',
        'delete_story',
        'review_story',
        'assign_story_reviewer',
        'remove_story_reviewer',
        'bulk_assign_stories',
        'add_acceptance_criteria',
        'add_story_feedback',
        'add_epic_feedback',
        'semantic_search',
        'list_tasks',
        'create_task',
        'update_task',
        'bulk_assign_tasks',
        'delete_task',
        'start_task_timer',
        'stop_task_timer',
        'add_task_note',
        'add_manual_time_log',
        'create_note',
        'update_note',
        'delete_note',
        'create_meeting',
        'update_meeting',
        'delete_meeting',
        'create_inbox_item',
        'update_inbox_item',
        'create_expense',
        'update_expense',
        'mark_notifications_read',
        'get_project_analytics',
        'get_team_workload',
        'list_meetings',
        'get_org_expenses_summary',
      ]),
    );
  });

  it('executes semantic_search with project scoping and input validation', async () => {
    const projectId = '33333333-3333-4333-8333-333333333333';
    projectAccessMock.assertProjectAccess.mockResolvedValue({ id: projectId });
    embeddingsMock.searchSimilar.mockResolvedValue([
      {
        entityType: 'story',
        entityId: '44444444-4444-4444-8444-444444444444',
        projectId,
        chunkIndex: 0,
        visibility: 'internal',
        content: 'Type: story\nTitle: Expired session redirect',
        similarity: 0.87,
      },
    ]);

    const res = await service.executeTool(
      'semantic_search',
      { query: 'expired session', projectId, entityTypes: ['story'], limit: 5 },
      freelancer,
    );

    expect(projectAccessMock.assertProjectAccess).toHaveBeenCalledWith(projectId, freelancer);
    expect(embeddingsMock.searchSimilar).toHaveBeenCalledWith({
      query: 'expired session',
      projectIds: [projectId],
      entityTypes: ['story'],
      clientOnly: false,
      limit: 5,
    });
    expect(res).toMatchObject({ query: 'expired session', count: 1 });

    await expect(
      service.executeTool('semantic_search', { query: 'a' }, freelancer),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.executeTool(
        'semantic_search',
        { query: 'valid query', entityTypes: ['users'] },
        freelancer,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('scopes list_projects to owned/member projects for freelancers and all for super_admin', async () => {
    prismaMock.project.findMany.mockResolvedValue([]);
    prismaMock.project.count.mockResolvedValue(0);

    await service.executeTool('list_projects', { status: 'all' }, freelancer);
    expect(prismaMock.project.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { ownerId: freelancer.id },
            { projectMembers: { some: { userId: freelancer.id } } },
          ],
        },
      }),
    );

    await service.executeTool('list_projects', { status: 'all' }, superAdmin);
    expect(prismaMock.project.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it('rejects invalid UUIDs and unknown tools', async () => {
    await expect(
      service.executeTool('get_project_details', { projectId: 'not-a-uuid' }, freelancer),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.executeTool('non_existent_tool', {}, freelancer),
    ).rejects.toThrow(BadRequestException);
  });

  it('propagates ForbiddenException when accessing another users project', async () => {
    projectAccessMock.assertProjectAccess.mockRejectedValueOnce(
      new ForbiddenException('You do not have access to this project'),
    );

    await expect(
      service.executeTool(
        'get_project_details',
        { projectId: '33333333-3333-4333-8333-333333333333' },
        freelancer,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('update_story records a revision snapshot and resets approved status to review', async () => {
    const storyId = '44444444-4444-4444-8444-444444444444';
    const projectId = '33333333-3333-4333-8333-333333333333';

    prismaMock.story.findUnique.mockResolvedValueOnce({
      id: storyId,
      projectId,
      epicId: null,
      title: 'Old title',
      description: 'Desc',
      acceptanceCriteria: ['AC 1'],
      assumptions: [],
      clarifications: [],
      status: 'approved',
    });
    projectAccessMock.assertProjectAccess.mockResolvedValueOnce({ id: projectId });
    prismaMock.storyRevision.findFirst.mockResolvedValueOnce({ revisionNumber: 2 });
    prismaMock.storyRevision.create.mockResolvedValueOnce({});
    prismaMock.story.update.mockResolvedValueOnce({
      id: storyId,
      projectId,
      epicId: null,
      title: 'New title',
      description: 'Desc',
      acceptanceCriteria: ['AC 1'],
      assumptions: [],
      clarifications: [],
      status: 'review',
      updatedAt: new Date(),
    });

    const result = (await service.executeTool(
      'update_story',
      { storyId, title: 'New title' },
      freelancer,
    )) as { status: string };

    expect(prismaMock.storyRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          storyId,
          revisionNumber: 3,
          title: 'Old title',
        }),
      }),
    );
    expect(prismaMock.story.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ title: 'New title', status: 'review' }),
      }),
    );
    expect(result.status).toBe('review');
  });

  it('list_epics without projectId returns accessible projects for selection', async () => {
    prismaMock.project.findMany.mockResolvedValueOnce([
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'REQly',
        status: 'active',
        _count: { epics: 4, stories: 12 },
      },
    ]);

    const res = (await service.executeTool('list_epics', {}, freelancer)) as {
      requiresSelection: boolean;
      projects: Array<{ projectId: string; name: string }>;
    };

    expect(prismaMock.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { ownerId: freelancer.id },
            { projectMembers: { some: { userId: freelancer.id } } },
          ],
        },
      }),
    );
    expect(res.requiresSelection).toBe(true);
    expect(res.projects).toHaveLength(1);
    expect(res.projects[0].name).toBe('REQly');
  });

  it('get_epic_spec without epicId returns accessible epics for selection', async () => {
    prismaMock.epic.findMany.mockResolvedValueOnce([
      {
        id: '55555555-5555-4555-8555-555555555555',
        projectId: '33333333-3333-4333-8333-333333333333',
        name: 'Auth Module',
        status: 'in_progress',
        priority: 'high',
        project: { name: 'REQly' },
        _count: { stories: 5 },
      },
    ]);

    const res = (await service.executeTool('get_epic_spec', {}, freelancer)) as {
      requiresSelection: boolean;
      epics: Array<{ epicId: string; name: string }>;
    };

    expect(res.requiresSelection).toBe(true);
    expect(res.epics).toHaveLength(1);
    expect(res.epics[0].name).toBe('Auth Module');
  });

  it('get_story_details without storyId returns accessible stories for selection', async () => {
    prismaMock.story.findMany.mockResolvedValueOnce([
      {
        id: '44444444-4444-4444-8444-444444444444',
        projectId: '33333333-3333-4333-8333-333333333333',
        epicId: '55555555-5555-4555-8555-555555555555',
        title: 'User login',
        status: 'review',
        project: { name: 'REQly' },
      },
    ]);

    const res = (await service.executeTool('get_story_details', {}, freelancer)) as {
      requiresSelection: boolean;
      stories: Array<{ storyId: string; title: string }>;
    };

    expect(res.requiresSelection).toBe(true);
    expect(res.stories).toHaveLength(1);
    expect(res.stories[0].title).toBe('User login');
  });

  it('computes accurate project analytics and team workload metrics', async () => {
    const projectId = '55555555-5555-5555-5555-555555555555';
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    projectAccessMock.assertProjectAccess.mockResolvedValue({
      id: projectId,
      name: 'Stall Spot',
      status: 'active',
    });
    (prismaMock as any).epic = { findMany: vi.fn().mockResolvedValue([{ id: 'e1', name: 'Chat', status: 'active' }]) };
    (prismaMock as any).story = {
      findMany: vi.fn().mockResolvedValue([
        { id: 's1', title: 'Map', status: 'done', storyType: 'feature', trackingCode: '111111' },
        { id: 'b1', title: 'Filter wrong', status: 'new', storyType: 'bug', trackingCode: '222222' },
      ]),
    };
    (prismaMock as any).task = {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 't1',
          trackingCode: '333333',
          title: 'Stale task',
          status: 'in_progress',
          priority: 'high',
          dueDate: twoDaysAgo,
          updatedAt: fiveDaysAgo,
          assigneeId: 'u-vivek',
          assigneeName: 'Vivek Babu',
          assignees: [],
          timeLogs: [{ durationSeconds: 3600, startedAt: fiveDaysAgo, endedAt: fiveDaysAgo }],
        },
        {
          id: 't2',
          trackingCode: '444444',
          title: 'Done task',
          status: 'done',
          priority: 'medium',
          dueDate: null,
          updatedAt: twoDaysAgo,
          assigneeId: 'u-safeer',
          assigneeName: 'Safeer',
          assignees: [],
          timeLogs: [],
        },
      ]),
    };
    (prismaMock as any).storyReviewer = {
      findMany: vi.fn().mockResolvedValue([
        {
          story: { trackingCode: '222222', title: 'Filter wrong', status: 'new', project: { name: 'Stall Spot' } },
          teamUser: { name: 'Vivek Babu', username: 'vivek' },
        },
      ]),
    };

    const analytics: any = await service.executeTool('get_project_analytics', { projectId }, freelancer);
    expect(analytics.taskCompletionPercent).toBe(50);
    expect(analytics.openBugsCount).toBe(1);
    expect(analytics.overdueTasksCount).toBe(1);
    expect(analytics.staleInProgressTasks).toHaveLength(1);
    expect(analytics.totalLoggedHours).toBe(1);

    const workload: any = await service.executeTool('get_team_workload', { projectId }, freelancer);
    expect(workload.members[0]).toMatchObject({
      name: 'Vivek Babu',
      inProgress: 1,
      overdue: 1,
      openBugs: 1,
      loggedHours: 1,
    });
    expect(workload.members[0].tasks[0]).toMatchObject({
      code: '#333333',
      title: 'Stale task',
      status: 'in_progress',
    });
    expect(workload.members[0].bugs[0]).toMatchObject({
      code: '#222222',
      title: 'Filter wrong',
      status: 'new',
    });
  });

  it('blocks client and team_user actors from get_org_expenses_summary', async () => {
    await expect(
      service.executeTool(
        'get_org_expenses_summary',
        {},
        { id: 'c1', actorType: 'client', role: 'client' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.executeTool(
        'get_org_expenses_summary',
        {},
        { id: 't1', actorType: 'team_user', role: 'member' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('bulk assigns new bugs to current user via bulk_assign_stories', async () => {
    const projectId = '33333333-3333-4333-8333-333333333333';
    const bug1 = '44444444-4444-4444-8444-444444444441';
    const bug2 = '44444444-4444-4444-8444-444444444442';
    const teamUserId = '55555555-5555-4555-8555-555555555555';

    projectAccessMock.assertProjectAccess.mockResolvedValue({ id: projectId });
    prismaMock.story.findMany.mockResolvedValue([
      { id: bug1, projectId, trackingCode: '797534', title: 'Contact Us 404' },
      { id: bug2, projectId, trackingCode: '831399', title: 'Notification badges' },
    ]);
    (prismaMock as any).teamUser = {
      findUnique: vi.fn().mockResolvedValue({ id: teamUserId, name: 'Safeer', username: 'safeer' }),
    };
    (prismaMock as any).storyReviewer = {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      upsert: vi.fn().mockResolvedValue({}),
    };

    const result: any = await service.executeTool(
      'bulk_assign_stories',
      { projectId, storyType: 'bug', status: 'new', assigneeId: teamUserId },
      freelancer,
    );

    expect(result.ok).toBe(true);
    expect(result.assignedCount).toBe(2);
    expect(result.assignee).toEqual({ id: teamUserId, name: 'Safeer' });
    expect((prismaMock as any).storyReviewer.upsert).toHaveBeenCalledTimes(2);
    expect(projectAccessMock.assertProjectAccess).toHaveBeenCalledWith(projectId, freelancer);
  });

  it('denies destructive tools to client and team_user actors', async () => {
    const storyId = '44444444-4444-4444-8444-444444444444';
    await expect(
      service.executeTool('delete_story', { storyId }, { id: 'c1', actorType: 'client', role: 'client' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.executeTool('delete_task', { taskId: storyId }, { id: 't1', actorType: 'team_user', role: 'member' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.executeTool('delete_epic', { epicId: storyId }, { id: 't1', actorType: 'team_user', role: 'member' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('enforces portal separation on review_story', async () => {
    const projectId = '33333333-3333-4333-8333-333333333333';
    const storyId = '44444444-4444-4444-8444-444444444444';
    projectAccessMock.assertProjectAccess.mockResolvedValue({ id: projectId });
    prismaMock.story.findUnique = vi.fn().mockResolvedValue({ id: storyId, projectId, trackingCode: '123456', title: 'Test' });
    prismaMock.story.update = vi.fn().mockResolvedValue({
      id: storyId,
      trackingCode: '123456',
      title: 'Test',
      teamReviewStatus: 'pending',
      clientReviewStatus: 'approved',
    });

    await service.executeTool(
      'review_story',
      { storyId, decision: 'approved' },
      { id: 'c1', actorType: 'client', role: 'client', name: 'Client A' },
    );
    expect(prismaMock.story.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ clientReviewStatus: 'approved' }),
      }),
    );
  });

  it('scopes mark_notifications_read strictly to actor.id', async () => {
    (prismaMock as any).notification = {
      updateMany: vi.fn().mockResolvedValue({ count: 3 }),
    };
    const result: any = await service.executeTool(
      'mark_notifications_read',
      { markAllRead: true },
      freelancer,
    );
    expect(result).toEqual({ ok: true, updatedCount: 3 });
    expect((prismaMock as any).notification.updateMany).toHaveBeenCalledWith({
      where: { userId: freelancer.id, isRead: false },
      data: { isRead: true },
    });
  });

  it('list_organizations returns active memberships for freelancer and blocks clients', async () => {
    await expect(
      service.executeTool('list_organizations', {}, {
        id: 'c1',
        actorType: 'client',
        role: 'client',
        name: 'Client A',
      }),
    ).rejects.toThrow();

    (prismaMock as any).organizationMember = {
      findMany: vi.fn().mockResolvedValue([
        {
          role: 'owner',
          organization: {
            id: '77777777-7777-4777-8777-777777777777',
            name: 'Xmiravo',
            slug: 'xmiravo',
            _count: { projects: 4, members: 3 },
          },
        },
      ]),
    };

    const res: any = await service.executeTool('list_organizations', {}, freelancer);
    expect(res.organizations).toEqual([
      {
        id: '77777777-7777-4777-8777-777777777777',
        name: 'Xmiravo',
        slug: 'xmiravo',
        role: 'owner',
        projectCount: 4,
        memberCount: 3,
      },
    ]);
  });

  it('create_project enforces org membership and rejects unauthorized actors', async () => {
    const orgId = '77777777-7777-4777-8777-777777777777';
    await expect(
      service.executeTool(
        'create_project',
        { name: 'Secret Project' },
        { id: 'c1', actorType: 'client', role: 'client', name: 'Client A' },
      ),
    ).rejects.toThrow();

    (prismaMock as any).organizationMember = {
      findFirst: vi.fn().mockResolvedValueOnce(null),
    };
    await expect(
      service.executeTool(
        'create_project',
        { name: 'Cross Org', organizationId: orgId },
        freelancer,
      ),
    ).rejects.toThrow();

    (prismaMock as any).organizationMember = {
      findFirst: vi.fn().mockResolvedValueOnce({ id: 'm1' }),
    };
    (prismaMock as any).project = {
      create: vi.fn().mockResolvedValue({
        id: '88888888-8888-4888-8888-888888888888',
        name: 'New App',
        description: 'MVP',
        status: 'active',
        organizationId: orgId,
        organization: { id: orgId, name: 'Xmiravo', slug: 'xmiravo' },
        createdAt: new Date(),
      }),
    };

    const res: any = await service.executeTool(
      'create_project',
      { name: 'New App', description: 'MVP', organizationId: orgId },
      freelancer,
    );
    expect(res.ok).toBe(true);
    expect(res.project.name).toBe('New App');
    expect(res.project.organizationId).toBe(orgId);
  });

  it('add_project_member, remove_project_member, and delete_project enforce owner/org rules', async () => {
    const projectId = '88888888-8888-4888-8888-888888888888';
    const orgId = '77777777-7777-4777-8777-777777777777';
    const userId = '99999999-9999-4999-8999-999999999999';

    // Non-owner/client blocked on all three
    await expect(
      service.executeTool('add_project_member', { projectId, userId }, { id: 'c1', actorType: 'client', role: 'client', name: 'C' }),
    ).rejects.toThrow();
    await expect(
      service.executeTool('delete_project', { projectId }, { id: 'c1', actorType: 'client', role: 'client', name: 'C' }),
    ).rejects.toThrow();

    // Cannot remove project owner
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({
      id: projectId,
      name: 'App',
      ownerId: freelancer.id,
      organizationId: orgId,
    });
    await expect(
      service.executeTool('remove_project_member', { projectId, userId: freelancer.id }, freelancer),
    ).rejects.toThrow();

    // add_project_member blocks non-org member
    (prismaMock as any).organizationMember = {
      findUnique: vi.fn().mockResolvedValueOnce(null),
    };
    await expect(
      service.executeTool('add_project_member', { projectId, userId }, freelancer),
    ).rejects.toThrow();

    // delete_project runs transaction cleanly for owner
    (prismaMock as any).teamUser = { updateMany: vi.fn().mockResolvedValue({ count: 0 }) };
    (prismaMock as any).project = { delete: vi.fn().mockResolvedValue({ id: projectId }) };
    const delRes: any = await service.executeTool('delete_project', { projectId }, freelancer);
    expect(delRes).toEqual({ ok: true, projectId, name: 'App', deleted: true });
  });

  it('organization management MCP tools enforce actor, validation, and delegation', async () => {
    const orgId = '77777777-7777-4777-8777-777777777777';
    const memberId = '66666666-6666-4666-8666-666666666666';
    const userId = '99999999-9999-4999-8999-999999999999';
    const client = { id: 'c1', actorType: 'client' as const, role: 'client', name: 'Client' };

    const organizationsServiceMock = {
      update: vi.fn().mockResolvedValue({ id: orgId, name: 'Acme Labs' }),
      listMembers: vi.fn().mockResolvedValue({ members: [], pendingInvites: [] }),
      addMember: vi.fn().mockResolvedValue({ added: true }),
      removeMember: vi.fn().mockResolvedValue({ removed: true }),
      updateMember: vi.fn().mockResolvedValue({ id: memberId, role: 'admin', status: 'active' }),
    };
    const orgAccessMock = {
      assertOrgAdmin: vi.fn().mockResolvedValue({ role: 'owner', isSuperAdmin: false }),
    };
    (prismaMock as any).organizationMember = {
      findUnique: vi.fn().mockResolvedValue({ id: memberId }),
    };

    const orgMcp = new McpToolsService(
      prismaMock as any,
      projectAccessMock as any,
      embeddingsMock as any,
      undefined,
      organizationsServiceMock as any,
      orgAccessMock as any,
    );

    // Clients are blocked on all 5 tools
    for (const [tool, args] of [
      ['update_organization', { organizationId: orgId, name: 'Hacked' }],
      ['list_organization_members', { organizationId: orgId }],
      ['add_organization_member', { organizationId: orgId, userId }],
      ['remove_organization_member', { organizationId: orgId, memberId }],
      ['update_organization_member_role', { organizationId: orgId, memberId, role: 'admin' }],
    ] as const) {
      await expect(orgMcp.executeTool(tool, args, client)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }

    // update_organization rejects empty updates and unsafe logoUrl schemes
    await expect(
      orgMcp.executeTool('update_organization', { organizationId: orgId }, freelancer),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      orgMcp.executeTool(
        'update_organization',
        { organizationId: orgId, logoUrl: 'javascript:alert(1)' },
        freelancer,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      orgMcp.executeTool(
        'update_organization',
        { organizationId: orgId, name: 'Acme Labs', slug: 'acme-labs' },
        freelancer,
      ),
    ).resolves.toEqual({ id: orgId, name: 'Acme Labs' });
    expect(organizationsServiceMock.update).toHaveBeenCalledWith(
      orgId,
      { name: 'Acme Labs', slug: 'acme-labs' },
      freelancer,
    );

    // list_organization_members delegates cleanly
    await expect(
      orgMcp.executeTool('list_organization_members', { organizationId: orgId }, freelancer),
    ).resolves.toEqual({ members: [], pendingInvites: [] });
    expect(organizationsServiceMock.listMembers).toHaveBeenCalledWith(orgId, freelancer);

    // add_organization_member validates identifier and role
    await expect(
      orgMcp.executeTool('add_organization_member', { organizationId: orgId }, freelancer),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      orgMcp.executeTool(
        'add_organization_member',
        { organizationId: orgId, reqlyId: 'alice', role: 'owner' },
        freelancer,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      orgMcp.executeTool(
        'add_organization_member',
        { organizationId: orgId, reqlyId: 'alice', role: 'admin' },
        freelancer,
      ),
    ).resolves.toEqual({ added: true });
    expect(organizationsServiceMock.addMember).toHaveBeenCalledWith(
      orgId,
      { userId: undefined, reqlyId: 'alice', email: undefined, role: 'admin' },
      freelancer,
    );

    // remove_organization_member resolves userId only after assertOrgAdmin
    orgAccessMock.assertOrgAdmin.mockRejectedValueOnce(new ForbiddenException('Not admin'));
    await expect(
      orgMcp.executeTool('remove_organization_member', { organizationId: orgId, userId }, freelancer),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect((prismaMock as any).organizationMember.findUnique).not.toHaveBeenCalled();

    await expect(
      orgMcp.executeTool('remove_organization_member', { organizationId: orgId, userId }, freelancer),
    ).resolves.toEqual({ removed: true });
    expect(organizationsServiceMock.removeMember).toHaveBeenCalledWith(orgId, memberId, freelancer);

    // update_organization_member_role validates fields and delegates
    await expect(
      orgMcp.executeTool(
        'update_organization_member_role',
        { organizationId: orgId, memberId },
        freelancer,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      orgMcp.executeTool(
        'update_organization_member_role',
        { organizationId: orgId, memberId, role: 'admin' },
        freelancer,
      ),
    ).resolves.toEqual({ id: memberId, role: 'admin', status: 'active' });
    expect(organizationsServiceMock.updateMember).toHaveBeenCalledWith(
      orgId,
      memberId,
      { role: 'admin' },
      freelancer,
    );
  });

  it('new org lifecycle, expense, project, task, inbox, notification, client, and remuneration tools enforce auth and safe output', async () => {
    const orgId = '77777777-7777-4777-8777-777777777777';
    const inviteId = '55555555-5555-4555-8555-555555555555';
    const expenseId = '44444444-4444-4444-8444-444444444444';
    const projectId = '88888888-8888-4888-8888-888888888888';
    const taskId = '33333333-3333-4333-8333-333333333333';
    const inboxId = '22222222-2222-4222-8222-222222222222';
    const client = { id: 'c1', actorType: 'client' as const, role: 'client', name: 'Client' };

    const organizationsServiceMock = {
      lookupMember: vi.fn().mockResolvedValue({ found: true, user: { id: 'u1' }, users: [{ id: 'u1' }] }),
      create: vi.fn().mockResolvedValue({ id: orgId, name: 'New Org', role: 'owner' }),
      findOne: vi.fn().mockResolvedValue({ id: orgId, name: 'New Org', role: 'owner' }),
      createInvite: vi.fn().mockResolvedValue({ ok: true, invite: { id: inviteId } }),
      revokeInvite: vi.fn().mockResolvedValue({ revoked: true }),
      leaveOrganization: vi.fn().mockResolvedValue({ left: true }),
      remove: vi.fn().mockResolvedValue({ deleted: true }),
    };
    const expensesServiceMock = {
      remove: vi.fn().mockResolvedValue({ deleted: true, id: expenseId }),
    };
    const projectsServiceMock = {
      update: vi.fn().mockResolvedValue({ id: projectId, name: 'Renamed', status: 'active' }),
    };
    const tasksServiceMock = {
      findOne: vi.fn().mockResolvedValue({ id: taskId, title: 'Fix bug' }),
    };
    const inboxServiceMock = {
      list: vi.fn().mockResolvedValue([{ id: inboxId, title: 'Idea' }]),
      remove: vi.fn().mockResolvedValue({ deleted: true }),
    };
    const clientsServiceMock = {
      list: vi.fn().mockResolvedValue({ clients: [] }),
      create: vi.fn().mockResolvedValue({
        client: { id: 'cl1', name: 'Acme Client', loginId: '123456' },
        temporaryPassword: 'SECRET_PASSWORD',
        initialPassword: 'SECRET_PASSWORD',
        generatedPassword: 'SECRET_PASSWORD',
      }),
    };
    const remunerationServiceMock = {
      listRemunerations: vi.fn().mockResolvedValue([]),
    };

    (prismaMock as any).notification = {
      findMany: vi.fn().mockResolvedValue([{ id: 'n1', title: 'Hello', isRead: false }]),
      count: vi.fn().mockResolvedValue(1),
    };
    (prismaMock as any).project = {
      ...prismaMock.project,
      findUnique: vi.fn().mockResolvedValue({
        id: projectId,
        name: 'App',
        ownerId: freelancer.id,
        organizationId: orgId,
        projectMembers: [],
        projectTeamMembers: [],
      }),
    };

    const fullMcp = new McpToolsService(
      prismaMock as any,
      projectAccessMock as any,
      embeddingsMock as any,
      undefined,
      organizationsServiceMock as any,
      undefined,
      expensesServiceMock as any,
      projectsServiceMock as any,
      tasksServiceMock as any,
      inboxServiceMock as any,
      clientsServiceMock as any,
      remunerationServiceMock as any,
    );

    // Clients are denied on internal-only tools
    for (const [tool, args] of [
      ['lookup_organization_member', { organizationId: orgId, query: 'alice' }],
      ['create_organization', { name: 'Evil Org' }],
      ['delete_organization', { organizationId: orgId }],
      ['delete_expense', { organizationId: orgId, expenseId }],
      ['update_project', { projectId, name: 'X' }],
      ['list_inbox_items', {}],
      ['delete_inbox_item', { inboxItemId: inboxId }],
      ['list_clients', {}],
      ['create_client', { projectId, name: 'C' }],
      ['list_remunerations', {}],
    ] as const) {
      await expect(fullMcp.executeTool(tool, args, client)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }

    // Org lifecycle delegation
    await expect(
      fullMcp.executeTool('lookup_organization_member', { organizationId: orgId, query: 'alice' }, freelancer),
    ).resolves.toMatchObject({ found: true });
    await expect(
      fullMcp.executeTool('create_organization', { name: 'New Org' }, freelancer),
    ).resolves.toMatchObject({ id: orgId });
    await expect(
      fullMcp.executeTool('get_organization_details', { organizationId: orgId }, freelancer),
    ).resolves.toMatchObject({ id: orgId });
    await expect(
      fullMcp.executeTool('invite_organization_member', { organizationId: orgId, reqlyId: 'bob' }, freelancer),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      fullMcp.executeTool('revoke_organization_invite', { organizationId: orgId, inviteId }, freelancer),
    ).resolves.toEqual({ revoked: true });
    await expect(
      fullMcp.executeTool('leave_organization', { organizationId: orgId }, freelancer),
    ).resolves.toEqual({ left: true });
    await expect(
      fullMcp.executeTool('delete_organization', { organizationId: orgId }, freelancer),
    ).resolves.toEqual({ deleted: true });

    // Expense, project, task, inbox, notification delegation
    await expect(
      fullMcp.executeTool('delete_expense', { organizationId: orgId, expenseId }, freelancer),
    ).resolves.toEqual({ deleted: true, id: expenseId });
    await expect(
      fullMcp.executeTool('update_project', { projectId, name: 'Renamed' }, freelancer),
    ).resolves.toMatchObject({ name: 'Renamed' });
    await expect(
      fullMcp.executeTool('list_project_members', { projectId }, freelancer),
    ).resolves.toMatchObject({ projectId, members: [], teamMembers: [] });
    await expect(
      fullMcp.executeTool('get_task_details', { taskId }, freelancer),
    ).resolves.toMatchObject({ id: taskId });
    await expect(
      fullMcp.executeTool('list_inbox_items', { limit: 10 }, freelancer),
    ).resolves.toMatchObject({ total: 1 });
    await expect(
      fullMcp.executeTool('delete_inbox_item', { inboxItemId: inboxId }, freelancer),
    ).resolves.toEqual({ deleted: true });
    await expect(
      fullMcp.executeTool('list_notifications', { unreadOnly: true }, freelancer),
    ).resolves.toMatchObject({ unreadCount: 1, count: 1 });

    // create_client NEVER leaks temporary/initial/generated passwords
    const createdClient: any = await fullMcp.executeTool(
      'create_client',
      { projectId, name: 'Acme Client' },
      freelancer,
    );
    expect(createdClient.client).toEqual({ id: 'cl1', name: 'Acme Client', loginId: '123456' });
    expect(createdClient.temporaryPassword).toBeUndefined();
    expect(createdClient.initialPassword).toBeUndefined();
    expect(createdClient.generatedPassword).toBeUndefined();
    expect(JSON.stringify(createdClient)).not.toContain('SECRET_PASSWORD');

    await expect(fullMcp.executeTool('list_clients', {}, freelancer)).resolves.toEqual({ clients: [] });
    await expect(
      fullMcp.executeTool('list_remunerations', { projectId }, freelancer),
    ).resolves.toEqual([]);
  });
});
