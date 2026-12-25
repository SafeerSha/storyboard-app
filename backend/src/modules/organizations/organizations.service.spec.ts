import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { OrganizationsService } from './organizations.service.js';

describe('OrganizationsService security boundaries', () => {
  const prismaMock = {
    organization: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), findFirst: vi.fn() },
    organizationMember: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), upsert: vi.fn(), update: vi.fn(), delete: vi.fn() },
    organizationInvite: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    freelancerProfile: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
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
    prismaMock.freelancerProfile.findUnique.mockResolvedValue({
      id: 'user-2',
      reqlyId: 'safeer',
      name: 'Safeer',
      status: 'active',
    });
    prismaMock.organizationMember.findUnique.mockResolvedValue(null);

    const res = await service.lookupMember('org-1', '@safeer', adminActor);
    expect(res.found).toBe(true);
    expect(res.user).toEqual({
      id: 'user-2',
      reqlyId: 'safeer',
      name: 'Safeer',
      alreadyMember: false,
      currentRole: null,
    });
    expect((res.user as Record<string, unknown>).email).toBeUndefined();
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
