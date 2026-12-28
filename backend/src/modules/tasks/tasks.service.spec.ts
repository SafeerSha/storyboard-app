import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { TasksService } from './tasks.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

describe('TasksService.update', () => {
  const actor: AuthActor = {
    id: 'a58e7a00-f74a-4e8e-a9ba-b27d0c972b64',
    actorType: 'super_admin',
    role: 'super_admin',
    name: 'Safeer',
    email: 'pksafeer8@gmail.com',
    projectId: null,
  };

  const taskId = '573d28e8-c466-40fa-b7af-a7ed3ccf5680';
  const projectId = '22222222-2222-2222-2222-222222222222';

  it('updates single assignee using snake_case fields and syncs assignees array', async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: taskId,
      projectId,
      storyId: null,
      title: 'Test task',
      description: '',
      status: 'todo',
      blockerReason: null,
      priority: 'medium',
      category: null,
      dueDate: null,
      assigneeId: actor.id,
      assigneeType: 'freelancer',
      assigneeName: 'Safeer',
      assigneeEmail: 'pksafeer8@gmail.com',
      assignees: [
        {
          id: actor.id,
          name: 'Safeer',
          type: 'freelancer',
          email: 'pksafeer8@gmail.com',
        },
      ],
      createdById: actor.id,
      createdByType: 'freelancer',
      createdByName: 'Safeer',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const mockPrisma = {
      project: {
        findUnique: vi.fn().mockResolvedValue({ organizationId: 'org-1' }),
      },
      organizationMember: {
        findMany: vi.fn().mockResolvedValue([{ userId: actor.id }]),
      },
      task: {
        findUnique: vi.fn().mockResolvedValue({ id: taskId, projectId, createdById: actor.id }),
        update: updateMock,
      },
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    const result = await service.update(
      taskId,
      {
        assignee_id: actor.id,
        assignee_type: 'freelancer',
        assignee_name: 'Safeer',
        assignee_email: 'pksafeer8@gmail.com',
      },
      actor,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: taskId },
      data: expect.objectContaining({
        assigneeId: actor.id,
        assigneeType: 'freelancer',
        assigneeName: 'Safeer',
        assigneeEmail: 'pksafeer8@gmail.com',
        assignees: [
          {
            id: actor.id,
            name: 'Safeer',
            type: 'freelancer',
            email: 'pksafeer8@gmail.com',
          },
        ],
      }),
    });
    expect(result.assignee_id).toBe(actor.id);
    expect(result.task.assignee_email).toBe('pksafeer8@gmail.com');
  });

  it('clears assignee fields when assignee_id is null', async () => {
    const updateMock = vi.fn().mockResolvedValue({
      id: taskId,
      projectId,
      storyId: null,
      title: 'Test task',
      description: '',
      status: 'todo',
      blockerReason: null,
      priority: 'medium',
      category: null,
      dueDate: null,
      assigneeId: null,
      assigneeType: null,
      assigneeName: null,
      assigneeEmail: null,
      assignees: [],
      createdById: actor.id,
      createdByType: 'freelancer',
      createdByName: 'Safeer',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const mockPrisma = {
      project: {
        findUnique: vi.fn().mockResolvedValue({ organizationId: 'org-1' }),
      },
      organizationMember: {
        findMany: vi.fn().mockResolvedValue([{ userId: actor.id }]),
      },
      task: {
        findUnique: vi.fn().mockResolvedValue({ id: taskId, projectId, createdById: actor.id }),
        update: updateMock,
      },
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    await service.update(taskId, { assignee_id: null }, actor);

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: taskId },
      data: expect.objectContaining({
        assigneeId: null,
        assigneeType: null,
        assigneeName: null,
        assigneeEmail: null,
        assignees: [],
      }),
    });
  });

  it('rejects assigning a user who is not an active member of the project organization', async () => {
    const updateMock = vi.fn();
    const mockPrisma = {
      project: {
        findUnique: vi.fn().mockResolvedValue({ organizationId: 'org-1' }),
      },
      organizationMember: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      task: {
        findUnique: vi.fn().mockResolvedValue({ id: taskId, projectId, createdById: actor.id }),
        update: updateMock,
      },
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    await expect(
      service.update(
        taskId,
        { assignee_id: '99999999-9999-9999-9999-999999999999' },
        actor,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rejects creating a task assigned to a user outside the project organization', async () => {
    const createMock = vi.fn();
    const mockPrisma = {
      project: {
        findUnique: vi.fn().mockResolvedValue({ organizationId: 'org-1' }),
      },
      organizationMember: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      task: {
        create: createMock,
      },
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    await expect(
      service.create(
        {
          projectId,
          title: 'Scoped task',
          assigneeId: '99999999-9999-9999-9999-999999999999',
        },
        actor,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rejects editing a task created by and assigned to another user', async () => {
    const updateMock = vi.fn();
    const otherUserId = '88888888-8888-8888-8888-888888888888';
    const mockPrisma = {
      task: {
        findUnique: vi.fn().mockResolvedValue({
          id: taskId,
          projectId,
          createdById: otherUserId,
          assigneeId: otherUserId,
          assigneeEmail: 'other@example.com',
          assignees: [{ id: otherUserId, email: 'other@example.com', name: 'Other' }],
        }),
        update: updateMock,
      },
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    await expect(
      service.update(taskId, { title: 'Tampered' }, actor),
    ).rejects.toThrow(/Read-only/);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rejects starting a timer for the creator when task is assigned to someone else', async () => {
    const otherUserId = '88888888-8888-8888-8888-888888888888';
    const txMock = vi.fn();
    const mockPrisma = {
      task: {
        findUnique: vi.fn().mockResolvedValue({
          id: taskId,
          projectId,
          createdById: actor.id,
          assigneeId: otherUserId,
          assigneeEmail: 'other@example.com',
          assignees: [{ id: otherUserId, email: 'other@example.com', name: 'Other' }],
          project: { id: projectId, name: 'Test Project' },
        }),
      },
      $transaction: txMock,
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    await expect(service.startTimer(taskId, {}, actor)).rejects.toThrow(/Read-only/);
    expect(txMock).not.toHaveBeenCalled();
  });

  it('rejects starting a timer on a task created by and assigned to another user', async () => {
    const otherUserId = '88888888-8888-8888-8888-888888888888';
    const txMock = vi.fn();
    const mockPrisma = {
      task: {
        findUnique: vi.fn().mockResolvedValue({
          id: taskId,
          projectId,
          createdById: otherUserId,
          assigneeId: otherUserId,
          assigneeEmail: 'other@example.com',
          assignees: [{ id: otherUserId, email: 'other@example.com', name: 'Other' }],
          project: { id: projectId, name: 'Test Project' },
        }),
      },
      $transaction: txMock,
    } as unknown as PrismaService;

    const mockProjectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectAccessService;

    const service = new TasksService(mockPrisma, mockProjectAccess);
    await expect(service.startTimer(taskId, {}, actor)).rejects.toThrow(/Read-only/);
    expect(txMock).not.toHaveBeenCalled();
  });
});
