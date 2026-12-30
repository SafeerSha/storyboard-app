import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { WorkspaceController } from './workspace.controller.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AiService } from '../../common/services/ai.service.js';
import type { EmbeddingsService } from '../../common/services/embeddings.service.js';
import type { StorageService } from '../../common/services/storage.service.js';
import type { McpToolsService } from '../mcp/mcp-tools.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

function createController(overrides?: {
  projectAccess?: Partial<ProjectAccessService>;
  embeddings?: Partial<EmbeddingsService>;
  ai?: Partial<AiService>;
  prisma?: Partial<PrismaService>;
  mcpTools?: Partial<McpToolsService>;
}) {
  const projectAccess = {
    assertProjectAccess: vi.fn().mockResolvedValue({ id: 'p1', name: 'Proj' }),
    getAccessibleProjectIds: vi.fn().mockResolvedValue(['p1', 'p2']),
    ...overrides?.projectAccess,
  } as unknown as ProjectAccessService;

  const embeddings = {
    searchSimilar: vi.fn().mockResolvedValue([]),
    syncEntitySafe: vi.fn(),
    ...overrides?.embeddings,
  } as unknown as EmbeddingsService;

  const ai = {
    isConfigured: vi.fn().mockReturnValue(true),
    generateText: vi.fn().mockResolvedValue('Answer from context'),
    ...overrides?.ai,
  } as unknown as AiService;

  const prisma = {
    workspaceBotConversation: {
      findFirst: vi.fn(),
      create: vi.fn().mockResolvedValue({ id: 'c1' }),
    },
    workspaceBotMessage: {
      create: vi.fn().mockResolvedValue({ id: 'm1' }),
    },
    ...overrides?.prisma,
  } as unknown as PrismaService;

  const controller = new WorkspaceController(
    prisma,
    projectAccess,
    ai,
    embeddings,
    {} as StorageService,
    overrides?.mcpTools as McpToolsService | undefined,
  );

  return { controller, projectAccess, embeddings, ai, prisma };
}

describe('WorkspaceController semantic search & RAG', () => {
  it('forces clientOnly=true for client actors', async () => {
    const { controller, embeddings, projectAccess } = createController({
      projectAccess: {
        getAccessibleProjectIds: vi.fn().mockResolvedValue(['p-client']),
      },
    });
    const clientActor: AuthActor = {
      id: 'u-client',
      actorType: 'client',
      role: 'client',
      projectId: 'p-client',
    };

    await controller.semanticSearch({ query: 'login flow', limit: 5 }, clientActor);

    expect(projectAccess.getAccessibleProjectIds).toHaveBeenCalledWith(clientActor);
    expect(embeddings.searchSimilar).toHaveBeenCalledWith({
      query: 'login flow',
      projectIds: ['p-client'],
      entityTypes: undefined,
      clientOnly: true,
      limit: 5,
    });
  });

  it('rejects unauthorized projectId before querying embeddings', async () => {
    const { controller, embeddings } = createController({
      projectAccess: {
        assertProjectAccess: vi.fn().mockRejectedValue(new ForbiddenException('no access')),
      },
    });
    const actor: AuthActor = {
      id: 'u1',
      actorType: 'freelancer',
      role: 'freelancer',
    };

    await expect(
      controller.semanticSearch({ query: 'billing', projectId: 'p-other' }, actor),
    ).rejects.toThrow(ForbiddenException);
    expect(embeddings.searchSimilar).not.toHaveBeenCalled();
  });

  it('injects scoped RAG context into botChat and falls back if vector search fails', async () => {
    const hit = {
      entityType: 'story',
      entityId: 's1',
      projectId: 'p1',
      chunkIndex: 0,
      visibility: 'internal',
      content: 'Story about password reset',
      similarity: 0.88,
    };
    const { controller, ai } = createController({
      embeddings: {
        searchSimilar: vi.fn().mockResolvedValue([hit]),
      },
    });
    const actor: AuthActor = {
      id: 'u1',
      actorType: 'freelancer',
      role: 'freelancer',
    };

    const res = await controller.botChat({ message: 'How does reset work?', projectId: 'p1' }, actor);
    expect(res.sources).toEqual([{ entityType: 'story', entityId: 's1', similarity: 0.88 }]);
    expect(ai.generateText).toHaveBeenCalledWith(
      expect.stringContaining('Story about password reset'),
    );

    const failing = createController({
      embeddings: {
        searchSimilar: vi.fn().mockRejectedValue(new Error('relation "search_embeddings" does not exist')),
      },
    });
    const fallbackRes = await failing.controller.botChat(
      { message: 'Hello', projectId: 'p1' },
      actor,
    );
    expect(fallbackRes.status).toBe('completed');
    expect(fallbackRes.sources).toEqual([]);
  });

  it('skips upfront RAG embedding call on direct live-data queries while keeping it for conceptual questions', async () => {
    const searchSimilar = vi.fn().mockResolvedValue([]);
    const { controller } = createController({
      embeddings: { searchSimilar },
    });
    const actor: AuthActor = { id: 'u1', actorType: 'freelancer', role: 'freelancer' };

    await controller.botChat({ message: 'list active tasks running', projectId: 'p1' }, actor);
    await controller.botChat({ message: 'list tasks under users', projectId: 'p1' }, actor);
    expect(searchSimilar).not.toHaveBeenCalled();

    await controller.botChat({ message: 'why did we choose Cashfree?', projectId: 'p1' }, actor);
    expect(searchSimilar).toHaveBeenCalledTimes(1);
  });

  it('uses runAgentWithTools and returns confirmation_required for pending write actions', async () => {
    const executeTool = vi.fn();
    const runAgentWithTools = vi.fn().mockResolvedValue({
      reply: 'Please confirm create_story',
      toolCalls: [],
      pendingActions: [{ tool: 'create_story', args: { projectId: 'p1', title: 'New' } }],
    });

    const { controller } = createController({
      ai: {
        isConfigured: vi.fn().mockReturnValue(true),
        runAgentWithTools,
      },
      mcpTools: { executeTool },
    });
    const actor: AuthActor = {
      id: 'u1',
      actorType: 'freelancer',
      role: 'freelancer',
    };

    const res = await controller.botChat(
      { message: 'Create a story for auth', projectId: 'p1' },
      actor,
    );

    expect(runAgentWithTools).toHaveBeenCalledWith(
      expect.objectContaining({ allowWrites: false, maxSteps: 10, temperature: 0.3 }),
    );
    expect(res.status).toBe('confirmation_required');
    expect(res.pendingActions).toEqual([
      { tool: 'create_story', args: { projectId: 'p1', title: 'New' } },
    ]);
    expect(executeTool).not.toHaveBeenCalled();
  });

  it('enforces project access on getOverviewFlow and aggregates task timers', async () => {
    const projectId = '00000000-0000-0000-0000-000000000010';
    const started = new Date('2026-12-29T10:00:00.000Z');
    const assertProjectAccess = vi
      .fn()
      .mockResolvedValue({ id: projectId, name: 'Flow', status: 'active', description: '' });

    const { controller } = createController({
      projectAccess: { assertProjectAccess },
      prisma: {
        epic: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'e1', name: 'Core', status: 'in_progress', priority: 'high', sortOrder: 0 },
          ]),
        },
        story: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 's1',
              epicId: 'e1',
              trackingCode: '123456',
              title: 'Auth',
              storyType: 'feature',
              status: 'active',
              clientReviewStatus: 'pending',
              teamReviewStatus: 'pending',
            },
          ]),
        },
        task: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 't1',
              storyId: 's1',
              trackingCode: '654321',
              title: 'JWT setup',
              status: 'in_progress',
              priority: 'high',
              assigneeId: 'u1',
              assigneeName: 'Safeer',
              assignees: [],
              updatedAt: started,
            },
          ]),
        },
        taskTimeLog: {
          findMany: vi.fn().mockResolvedValue([
            { taskId: 't1', durationSeconds: 120, endedAt: started, startedAt: started },
            { taskId: 't1', durationSeconds: 0, endedAt: null, startedAt: started },
          ]),
        },
      } as unknown as Partial<PrismaService>,
    });

    const actor: AuthActor = { id: 'u1', actorType: 'freelancer', role: 'freelancer' };
    const flow = await controller.getOverviewFlow(projectId, actor);

    expect(assertProjectAccess).toHaveBeenCalledWith(projectId, actor);
    expect(flow.tasks[0]).toMatchObject({
      id: 't1',
      totalLoggedSeconds: 120,
      hasActiveTimer: true,
      activeTimerStartedAt: started.toISOString(),
      updatedAt: started.toISOString(),
      assignees: [{ id: 'u1', name: 'Safeer' }],
    });

    const denied = createController({
      projectAccess: {
        assertProjectAccess: vi.fn().mockRejectedValue(new ForbiddenException('no access')),
      },
    });
    await expect(denied.controller.getOverviewFlow('p-other', actor)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('links bug stories to same-project source tasks only and omits raw metadata fields', async () => {
    const projectId = '00000000-0000-0000-0000-000000000020';
    const localTaskId = '11111111-1111-1111-1111-111111111111';
    const foreignTaskId = '99999999-9999-9999-9999-999999999999';
    const assertProjectAccess = vi
      .fn()
      .mockResolvedValue({ id: projectId, name: 'Flow', status: 'active', description: '' });

    const { controller } = createController({
      projectAccess: { assertProjectAccess },
      prisma: {
        epic: { findMany: vi.fn().mockResolvedValue([]) },
        story: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'b-param',
              epicId: null,
              trackingCode: '100001',
              title: 'Bug by param',
              storyType: 'bug',
              status: 'open',
              clientReviewStatus: 'pending',
              teamReviewStatus: 'pending',
              rawRequirement: `taskId=${localTaskId}`,
              description: null,
            },
            {
              id: 'b-code',
              epicId: null,
              trackingCode: '100002',
              title: 'Bug by code',
              storyType: 'bug',
              status: 'open',
              clientReviewStatus: 'pending',
              teamReviewStatus: 'pending',
              rawRequirement: null,
              description: 'Raised from task · TaskCode: #654321',
            },
            {
              id: 'b-foreign',
              epicId: null,
              trackingCode: '100003',
              title: 'Bug referencing foreign task',
              storyType: 'bug',
              status: 'open',
              clientReviewStatus: 'pending',
              teamReviewStatus: 'pending',
              rawRequirement: `taskId=${foreignTaskId}`,
              description: 'internal secret note',
            },
            {
              id: 's-feature',
              epicId: null,
              trackingCode: '100004',
              title: 'Normal feature',
              storyType: 'feature',
              status: 'active',
              clientReviewStatus: 'pending',
              teamReviewStatus: 'pending',
              rawRequirement: `taskId=${localTaskId}`,
              description: null,
            },
          ]),
        },
        task: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: localTaskId,
              storyId: 's-feature',
              trackingCode: '654321',
              title: 'Local task',
              status: 'in_progress',
              priority: 'high',
              assigneeId: 'u1',
              assigneeName: 'Safeer',
              assignees: [],
            },
          ]),
        },
        taskTimeLog: { findMany: vi.fn().mockResolvedValue([]) },
      } as unknown as Partial<PrismaService>,
    });

    const actor: AuthActor = { id: 'u1', actorType: 'freelancer', role: 'freelancer' };
    const flow = await controller.getOverviewFlow(projectId, actor);
    const byId = new Map(flow.stories.map((s) => [s.id, s]));

    expect(byId.get('b-param')?.sourceTaskId).toBe(localTaskId);
    expect(byId.get('b-code')?.sourceTaskId).toBe(localTaskId);
    expect(byId.get('b-foreign')?.sourceTaskId).toBeNull();
    expect(byId.get('s-feature')?.sourceTaskId).toBeNull();
    expect(byId.get('b-foreign')).not.toHaveProperty('rawRequirement');
    expect(byId.get('b-foreign')).not.toHaveProperty('description');
  });

  it('returns canonicalized bug/story assignees without leaking email or username', async () => {
    const projectId = '00000000-0000-0000-0000-000000000030';
    const assertProjectAccess = vi
      .fn()
      .mockResolvedValue({ id: projectId, name: 'Flow', status: 'active', description: '' });

    const { controller } = createController({
      projectAccess: { assertProjectAccess },
      prisma: {
        epic: { findMany: vi.fn().mockResolvedValue([]) },
        story: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'bug-1',
              epicId: null,
              trackingCode: '267378',
              title: 'Market showing when no stall',
              storyType: 'bug',
              status: 'new',
              clientReviewStatus: 'pending',
              teamReviewStatus: 'pending',
              rawRequirement: null,
              description: '',
              reviewers: [
                {
                  teamUserId: 'tu-vivek',
                  teamUser: {
                    id: 'tu-vivek',
                    name: 'Vivek Babu',
                    username: 'vivek',
                    email: 'vivek@example.com',
                  },
                },
              ],
            },
          ]),
        },
        task: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 't1',
              storyId: null,
              trackingCode: '111111',
              title: 'Task by profile id',
              status: 'in_progress',
              priority: 'medium',
              assigneeId: 'prof-vivek',
              assigneeName: 'Vivek Babu',
              assignees: [],
              updatedAt: new Date('2026-01-01T00:00:00.000Z'),
            },
          ]),
        },
        taskTimeLog: { findMany: vi.fn().mockResolvedValue([]) },
        freelancerProfile: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'prof-vivek', email: 'vivek@example.com', reqlyId: 'vivek' },
          ]),
        },
      } as unknown as Partial<PrismaService>,
    });

    const actor: AuthActor = { id: 'u1', actorType: 'freelancer', role: 'freelancer' };
    const flow = await controller.getOverviewFlow(projectId, actor);
    expect(flow.stories[0]?.assignees).toEqual([
      { id: 'prof-vivek', name: 'Vivek Babu', avatarSticker: null },
    ]);
    expect(flow.stories[0]?.assignees[0]).not.toHaveProperty('email');
    expect(flow.stories[0]?.assignees[0]).not.toHaveProperty('username');
  });

  it('enforces ownership and filename validation on getBotImage', async () => {
    const ownerId = '00000000-0000-0000-0000-000000000001';
    const otherId = '00000000-0000-0000-0000-000000000002';
    const filename = '00000000-0000-0000-0000-0000000000aa.png';
    const storage = {
      isConfigured: vi.fn().mockReturnValue(true),
      getObject: vi.fn().mockResolvedValue({
        body: new Uint8Array([1, 2, 3]),
        contentType: 'image/png',
      }),
    } as unknown as StorageService;

    const controller = new WorkspaceController(
      {} as PrismaService,
      {} as ProjectAccessService,
      {} as AiService,
      {} as EmbeddingsService,
      storage,
    );

    const res = {
      setHeader: vi.fn(),
      send: vi.fn(),
    } as unknown as import('express').Response;

    await expect(
      controller.getBotImage(ownerId, filename, { id: otherId, actorType: 'freelancer', role: 'freelancer' }, res),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      controller.getBotImage(ownerId, '../secret.png', { id: ownerId, actorType: 'freelancer', role: 'freelancer' }, res),
    ).rejects.toThrow(BadRequestException);

    await controller.getBotImage(ownerId, filename, { id: ownerId, actorType: 'freelancer', role: 'freelancer' }, res);
    expect(res.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, max-age=86400');
    expect(res.send).toHaveBeenCalledTimes(1);
  });

  it('scopes updateAvatarSticker strictly to the authenticated actor and returns avatarSticker in getOverviewFlow', async () => {
    const fpUpdate = vi.fn().mockResolvedValue({ avatarSticker: 3 });
    const tuUpdate = vi.fn().mockResolvedValue({ avatarSticker: 5 });
    const projectId = '00000000-0000-0000-0000-000000000010';
    const userA = '00000000-0000-0000-0000-0000000000a1';
    const userB = '00000000-0000-0000-0000-0000000000b2';

    const { controller } = createController({
      projectAccess: {
        assertProjectAccess: vi.fn().mockResolvedValue({ id: projectId, name: 'Flow', status: 'active', description: '' }),
      },
      prisma: {
        freelancerProfile: {
          update: fpUpdate,
          findMany: vi.fn().mockResolvedValue([{ id: userA, avatarSticker: 3 }]),
        },
        teamUser: {
          update: tuUpdate,
          findMany: vi.fn().mockResolvedValue([]),
        },
        epic: { findMany: vi.fn().mockResolvedValue([]) },
        story: { findMany: vi.fn().mockResolvedValue([]) },
        task: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 't1',
              storyId: null,
              trackingCode: '111111',
              title: 'Task A',
              status: 'in_progress',
              priority: 'medium',
              assigneeId: userA,
              assigneeName: 'Safeer',
              assignees: [{ id: userA, name: 'Safeer' }, { id: userB, name: 'Vivek' }],
              updatedAt: new Date('2026-01-01T00:00:00.000Z'),
            },
          ]),
        },
        taskTimeLog: { findMany: vi.fn().mockResolvedValue([]) },
      } as unknown as Partial<PrismaService>,
    });

    const fpRes = await controller.updateAvatarSticker(
      { avatarSticker: 3 },
      { id: userA, actorType: 'freelancer', role: 'freelancer' },
    );
    expect(fpRes).toEqual({ avatarSticker: 3 });
    expect(fpUpdate).toHaveBeenCalledWith({
      where: { id: userA },
      data: { avatarSticker: 3 },
      select: { avatarSticker: true },
    });

    const tuRes = await controller.updateAvatarSticker(
      { avatarSticker: 5 },
      { id: userB, actorType: 'team_user', role: 'member' },
    );
    expect(tuRes).toEqual({ avatarSticker: 5 });
    expect(tuUpdate).toHaveBeenCalledWith({
      where: { id: userB },
      data: { avatarSticker: 5 },
      select: { avatarSticker: true },
    });

    const flow = await controller.getOverviewFlow(projectId, {
      id: userA,
      actorType: 'freelancer',
      role: 'freelancer',
    });
    expect(flow.tasks[0]?.assignees).toEqual([
      { id: userA, name: 'Safeer', avatarSticker: 3 },
      { id: userB, name: 'Vivek', avatarSticker: null },
    ]);
  });

  it('validates MIME type and calls transcribeAudio in transcribeBotAudio', async () => {
    const transcribeAudio = vi.fn().mockResolvedValue({ ok: true, text: 'List active tasks' });
    const { controller } = createController({
      ai: { isConfigured: vi.fn().mockReturnValue(true), transcribeAudio },
    });
    const actor: AuthActor = { id: 'u1', actorType: 'freelancer', role: 'freelancer' };

    await expect(
      controller.transcribeBotAudio(undefined, {}, actor),
    ).rejects.toThrow(BadRequestException);

    await expect(
      controller.transcribeBotAudio(
        { mimetype: 'text/html', size: 12, buffer: Buffer.from('<script>') },
        {},
        actor,
      ),
    ).rejects.toThrow(BadRequestException);

    const res = await controller.transcribeBotAudio(
      { mimetype: 'audio/webm;codecs=opus', size: 100, buffer: Buffer.from([1, 2, 3, 4]) },
      { lang: 'en-IN' },
      actor,
    );
    expect(res).toEqual({ text: 'List active tasks' });
    expect(transcribeAudio).toHaveBeenCalledWith(expect.any(Buffer), 'audio/webm', 'en-IN');
  });
});
