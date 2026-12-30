import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { ProjectsService } from './projects.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

describe('ProjectsService organization assignment', () => {
  const actor: AuthActor = {
    id: 'user-1',
    actorType: 'freelancer',
    role: 'freelancer',
    name: 'Alice',
    email: 'alice@example.com',
  };

  const prismaMock = {
    organizationMember: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    project: {
      create: vi.fn(),
      update: vi.fn(),
    },
    projectMember: {
      upsert: vi.fn(),
      deleteMany: vi.fn(),
      findMany: vi.fn(),
    },
    freelancerProfile: {
      findUnique: vi.fn(),
    },
    projectTeamMember: {
      findMany: vi.fn(),
    },
    client: {
      findMany: vi.fn(),
    },
  };

  const projectAccessMock = {
    assertProjectAccess: vi.fn(),
    assertProjectOwnerOrAdmin: vi.fn(),
  };

  const orgAccessMock = {
    assertOrgMember: vi.fn(),
  };

  const aiServiceMock = {
    generateText: vi.fn(),
  };

  const storageServiceMock = {
    isConfigured: vi.fn(() => false),
    uploadObject: vi.fn(),
    getObject: vi.fn(),
    deleteObject: vi.fn(),
  };

  let service: ProjectsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ProjectsService(
      prismaMock as any,
      projectAccessMock as any,
      orgAccessMock as any,
      aiServiceMock as any,
      storageServiceMock as any,
    );
  });

  it('auto-attaches newly created project to the owner earliest active organization', async () => {
    prismaMock.organizationMember.findFirst.mockResolvedValue({
      organizationId: 'org-1',
    });
    prismaMock.project.create.mockResolvedValue({
      id: 'proj-1',
      ownerId: 'user-1',
      organizationId: 'org-1',
      organization: { id: 'org-1', name: 'Acme', slug: 'acme' },
      name: 'New Project',
      description: null,
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await service.create({ name: 'New Project' }, actor);

    expect(prismaMock.organizationMember.findFirst).toHaveBeenCalledWith({
      where: { userId: 'user-1', status: 'active' },
      orderBy: { createdAt: 'asc' },
      select: { organizationId: true },
    });
    expect(prismaMock.project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizationId: 'org-1' }),
      }),
    );
    expect(res.organization_id).toBe('org-1');
    expect(res.organization).toEqual({ id: 'org-1', name: 'Acme', slug: 'acme' });
  });

  it('leaves organizationId null when user has no organization yet', async () => {
    prismaMock.organizationMember.findFirst.mockResolvedValue(null);
    prismaMock.project.create.mockResolvedValue({
      id: 'proj-2',
      ownerId: 'user-1',
      organizationId: null,
      organization: null,
      name: 'Solo Project',
      description: null,
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await service.create({ name: 'Solo Project' }, actor);

    expect(prismaMock.project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ organizationId: null }),
      }),
    );
    expect(res.organization_id).toBeNull();
  });

  it('assigns an existing project to an organization the user belongs to', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({});
    orgAccessMock.assertOrgMember.mockResolvedValue({});
    prismaMock.project.update.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-2',
      organization: { id: 'org-2', name: 'Studio', slug: 'studio' },
    });

    const res = await service.update('proj-1', { organizationId: 'org-2' }, actor);

    expect(projectAccessMock.assertProjectOwnerOrAdmin).toHaveBeenCalledWith('proj-1', actor);
    expect(orgAccessMock.assertOrgMember).toHaveBeenCalledWith('org-2', actor);
    expect(prismaMock.project.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'proj-1' },
        data: expect.objectContaining({ organizationId: 'org-2' }),
      }),
    );
    expect(res.organization_id).toBe('org-2');
  });

  it('blocks assigning a project to an organization the user does not belong to', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({});
    orgAccessMock.assertOrgMember.mockRejectedValue(
      new ForbiddenException('You do not have access to this organization'),
    );

    await expect(
      service.update('proj-1', { organizationId: 'org-other' }, actor),
    ).rejects.toThrow(ForbiddenException);
    expect(prismaMock.project.update).not.toHaveBeenCalled();
  });

  it('removes a project from its organization when organizationId is null', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({});
    prismaMock.project.update.mockResolvedValue({
      id: 'proj-1',
      organizationId: null,
      organization: null,
    });

    const res = await service.update('proj-1', { organizationId: null }, actor);

    expect(orgAccessMock.assertOrgMember).not.toHaveBeenCalled();
    expect(prismaMock.project.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'proj-1' },
        data: expect.objectContaining({ organizationId: null }),
      }),
    );
    expect(res.organization_id).toBeNull();
    expect(res.organization).toBeNull();
  });

  it('rejects organization reassignment when actor is not project owner or admin', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockRejectedValue(
      new ForbiddenException('Only project owner can update this project'),
    );

    await expect(
      service.update('proj-1', { organizationId: 'org-1' }, actor),
    ).rejects.toThrow(ForbiddenException);
    expect(prismaMock.project.update).not.toHaveBeenCalled();
  });

  it('getAssignees returns ONLY active organization members when project belongs to an organization', async () => {
    projectAccessMock.assertProjectAccess.mockResolvedValue({
      id: 'proj-1',
      ownerId: 'user-1',
      organizationId: 'org-1',
    });
    prismaMock.organizationMember.findMany.mockResolvedValue([
      {
        role: 'owner',
        user: { id: 'user-1', name: 'Alice', email: 'alice@example.com', role: 'freelancer' },
      },
      {
        role: 'member',
        user: { id: 'user-2', name: 'Bob', email: 'bob@example.com', role: 'freelancer' },
      },
    ]);

    const res = await service.getAssignees('proj-1', actor);

    expect(prismaMock.organizationMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-1', status: 'active' },
      }),
    );
    expect(prismaMock.projectTeamMember.findMany).not.toHaveBeenCalled();
    expect(prismaMock.client.findMany).not.toHaveBeenCalled();
    expect(res.organizationId).toBe('org-1');
    expect(res.assignees).toHaveLength(2);
    expect(res.assignees?.map((a) => a.id)).toEqual(['user-1', 'user-2']);
  });

  it('addProjectMember adds an active organization member to the project', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-1',
    });
    prismaMock.organizationMember.findUnique.mockResolvedValue({ status: 'active' });
    prismaMock.projectMember.upsert.mockResolvedValue({
      projectId: 'proj-1',
      userId: 'user-2',
      user: { id: 'user-2', name: 'Bob', reqlyId: 'bob', email: 'bob@example.com', role: 'freelancer', status: 'active' },
    });

    await service.addProjectMember('proj-1', 'user-2', actor);

    expect(projectAccessMock.assertProjectOwnerOrAdmin).toHaveBeenCalledWith('proj-1', actor);
    expect(prismaMock.projectMember.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_userId: { projectId: 'proj-1', userId: 'user-2' } },
      }),
    );
  });

  it('addProjectMember rejects adding a user who is not an active member of the project organization', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-1',
    });
    prismaMock.organizationMember.findUnique.mockResolvedValue(null);

    await expect(
      service.addProjectMember('proj-1', 'user-outsider', actor),
    ).rejects.toThrow(ForbiddenException);
    expect(prismaMock.projectMember.upsert).not.toHaveBeenCalled();
  });

  it('removeProjectMember deletes the project member assignment', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-1',
    });
    prismaMock.projectMember.deleteMany.mockResolvedValue({ count: 1 });

    const res = await service.removeProjectMember('proj-1', 'user-2', actor);

    expect(projectAccessMock.assertProjectOwnerOrAdmin).toHaveBeenCalledWith('proj-1', actor);
    expect(prismaMock.projectMember.deleteMany).toHaveBeenCalledWith({
      where: { projectId: 'proj-1', userId: 'user-2' },
    });
    expect(res).toEqual({ removed: true });
  });

  it('remove detaches team_users.projectId inside a transaction before deleting the project', async () => {
    projectAccessMock.assertProjectOwnerOrAdmin.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-1',
    });
    const tx = {
      teamUser: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
      project: { delete: vi.fn().mockResolvedValue({ id: 'proj-1' }) },
    };
    (prismaMock as any).$transaction = vi.fn(async (fn: any) => fn(tx));

    const res = await service.remove('proj-1', actor);

    expect(projectAccessMock.assertProjectOwnerOrAdmin).toHaveBeenCalledWith('proj-1', actor);
    expect(tx.teamUser.updateMany).toHaveBeenCalledWith({
      where: { projectId: 'proj-1' },
      data: { projectId: null },
    });
    expect(tx.project.delete).toHaveBeenCalledWith({ where: { id: 'proj-1' } });
    expect(res).toEqual({ deleted: true });
  });
});
