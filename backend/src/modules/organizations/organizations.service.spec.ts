import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { OrganizationsService } from './organizations.service.js';

describe('OrganizationsService security boundaries', () => {
  const prismaMock = {
    organization: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), findFirst: vi.fn() },
    organizationMember: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), upsert: vi.fn(), update: vi.fn(), delete: vi.fn() },
    organizationInvite: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    freelancerProfile: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    project: { count: vi.fn().mockResolvedValue(0) },
    notification: { create: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    $transaction: vi.fn(),
  };

  const orgAccessMock = {
    isSuperAdmin: vi.fn().mockReturnValue(false),
    assertOrgMember: vi.fn(),
    assertOrgAdmin: vi.fn(),
    assertOrgOwner: vi.fn(),
  };

  let service: OrganizationsService;

  const adminActor = {
    id: 'admin-1',
    actorType: 'freelancer' as const,
    role: 'freelancer',
    name: 'Admin User',
    email: 'admin@example.com',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    orgAccessMock.isSuperAdmin.mockReturnValue(false);
    service = new OrganizationsService(prismaMock as any, orgAccessMock as any);
  });

  it('lookupMember returns minimal profile without leaking email', async () => {
    orgAccessMock.assertOrgAdmin.mockResolvedValue({ role: 'owner', isSuperAdmin: false });
    prismaMock.freelancerProfile.findMany.mockResolvedValue([
      {
        id: 'user-2',
        reqlyId: 'safeer',
        name: 'Safeer',
      },
    ]);
    prismaMock.organizationMember.findMany.mockResolvedValue([]);

    const res = await service.lookupMember('org-1', '@safeer', adminActor);
    expect(res.found).toBe(true);
    expect(res.user).toEqual({
      id: 'user-2',
      reqlyId: 'safeer',
      name: 'Safeer',
      alreadyMember: false,
      currentRole: null,
    });
    expect(res.users).toHaveLength(1);
    expect((res.user as Record<string, unknown>).email).toBeUndefined();
  });

  it('lookupMember supports partial @reqlyId search and ignores 1-char queries', async () => {
    orgAccessMock.assertOrgAdmin.mockResolvedValue({ role: 'owner', isSuperAdmin: false });
    const tooShort = await service.lookupMember('org-1', '@s', adminActor);
    expect(tooShort).toEqual({ found: false, user: null, users: [] });
    expect(prismaMock.freelancerProfile.findMany).not.toHaveBeenCalled();

    prismaMock.freelancerProfile.findMany.mockResolvedValue([
      { id: 'u2', reqlyId: 'safeer-dev', name: 'Safeer Dev' },
      { id: 'u1', reqlyId: 'safeer', name: 'Safeer' },
    ]);
    prismaMock.organizationMember.findMany.mockResolvedValue([
      { userId: 'u2', role: 'member', status: 'active' },
    ]);

    const res = await service.lookupMember('org-1', 'safeer', adminActor);
    expect(res.found).toBe(true);
    expect(res.users.map((u) => u.reqlyId)).toEqual(['safeer', 'safeer-dev']);
    expect(res.users[1].alreadyMember).toBe(true);
    expect(res.users[1].currentRole).toBe('member');
    expect((res.users[0] as Record<string, unknown>).email).toBeUndefined();
  });

  it('prevents org admin (non-owner) from adding an admin', async () => {
    orgAccessMock.assertOrgAdmin.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme' },
      role: 'admin',
      isSuperAdmin: false,
    });

    await expect(
      service.addMember('org-1', { reqlyId: 'bob', role: 'admin' }, adminActor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('addMember immediately activates membership and sends notification', async () => {
    orgAccessMock.assertOrgAdmin.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme' },
      role: 'owner',
      isSuperAdmin: false,
    });
    prismaMock.freelancerProfile.findUnique.mockResolvedValue({
      id: 'user-2',
      reqlyId: 'alice',
      name: 'Alice',
      status: 'active',
    });
    prismaMock.organizationMember.findUnique.mockResolvedValue(null);
    prismaMock.organizationMember.upsert.mockResolvedValue({
      id: 'mem-2',
      userId: 'user-2',
      role: 'member',
      status: 'active',
      createdAt: new Date(),
    });

    const res = await service.addMember('org-1', { reqlyId: '@alice', role: 'member' }, adminActor);
    expect(res.added).toBe(true);
    expect(res.member.status).toBe('active');
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-2',
          type: 'organization_member_added',
        }),
      }),
    );
  });

  it('leaveOrganization blocks owners and allows regular members', async () => {
    orgAccessMock.assertOrgMember.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme' },
      membership: { id: 'mem-owner', role: 'owner', status: 'active' },
      role: 'owner',
      isSuperAdmin: false,
    });

    await expect(service.leaveOrganization('org-1', adminActor)).rejects.toThrow(ForbiddenException);

    orgAccessMock.assertOrgMember.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme' },
      membership: { id: 'mem-2', role: 'member', status: 'active' },
      role: 'member',
      isSuperAdmin: false,
    });
    prismaMock.organizationMember.delete.mockResolvedValue({});

    const res = await service.leaveOrganization('org-1', { ...adminActor, id: 'user-2' });
    expect(res).toEqual({ left: true });
    expect(prismaMock.organizationMember.delete).toHaveBeenCalledWith({
      where: { id: 'mem-2' },
    });
  });

  it('remove blocks deleting an organization that still has projects', async () => {
    orgAccessMock.assertOrgOwner.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme', slug: 'acme' },
      role: 'owner',
      isSuperAdmin: false,
    });
    prismaMock.project.count.mockResolvedValue(2);

    await expect(service.remove('org-1', adminActor)).rejects.toThrow(BadRequestException);
    expect(prismaMock.organization.delete).not.toHaveBeenCalled();
  });

  it('remove deletes an empty organization for its owner', async () => {
    orgAccessMock.assertOrgOwner.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme', slug: 'acme' },
      role: 'owner',
      isSuperAdmin: false,
    });
    prismaMock.project.count.mockResolvedValue(0);
    prismaMock.organization.delete.mockResolvedValue({ id: 'org-1' });

    const res = await service.remove('org-1', adminActor);
    expect(res).toEqual({ deleted: true });
    expect(prismaMock.organization.delete).toHaveBeenCalledWith({ where: { id: 'org-1' } });
  });

  it('list returns actual membership role (or null) for super_admin instead of hardcoded owner', async () => {
    orgAccessMock.isSuperAdmin.mockReturnValue(true);
    prismaMock.organization.findMany.mockResolvedValue([
      {
        id: 'org-1',
        name: 'Xmiravo',
        slug: 'xmiravo',
        members: [{ role: 'admin' }],
        _count: { members: 2, projects: 0 },
      },
      {
        id: 'org-2',
        name: 'Other Org',
        slug: 'other-org',
        members: [],
        _count: { members: 1, projects: 1 },
      },
    ]);

    const res = await service.list({
      ...adminActor,
      actorType: 'super_admin',
      role: 'super_admin',
    });
    expect(res.organizations.map((o) => ({ id: o.id, role: o.role }))).toEqual([
      { id: 'org-1', role: 'admin' },
      { id: 'org-2', role: null },
    ]);
  });

  it('prevents org admin (non-owner) from inviting another admin', async () => {
    orgAccessMock.assertOrgAdmin.mockResolvedValue({
      organization: { id: 'org-1', name: 'Acme' },
      role: 'admin',
      isSuperAdmin: false,
    });

    await expect(
      service.createInvite('org-1', { email: 'new@example.com', role: 'admin' }, adminActor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents removing the last active owner', async () => {
    orgAccessMock.assertOrgAdmin.mockResolvedValue({ role: 'owner', isSuperAdmin: false });
    prismaMock.organizationMember.findFirst.mockResolvedValue({
      id: 'mem-owner',
      organizationId: 'org-1',
      role: 'owner',
      status: 'active',
    });
    prismaMock.organizationMember.count.mockResolvedValue(0);

    await expect(
      service.removeMember('org-1', 'mem-owner', adminActor),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invite acceptance when actor email does not match invite email', async () => {
    const rawToken = 'a'.repeat(64);
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    prismaMock.organizationInvite.findUnique.mockResolvedValue({
      id: 'inv-1',
      organizationId: 'org-1',
      email: 'intended@example.com',
      role: 'member',
      tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
      acceptedAt: null,
      revokedAt: null,
      organization: { id: 'org-1', name: 'Acme', slug: 'acme', status: 'active' },
    });
    prismaMock.freelancerProfile.findUnique.mockResolvedValue({
      id: 'attacker-1',
      email: 'attacker@example.com',
    });

    await expect(
      service.acceptInvite({ token: rawToken }, { ...adminActor, id: 'attacker-1' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
