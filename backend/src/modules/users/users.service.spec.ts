import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { UsersService } from './users.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

describe('UsersService.createUser', () => {
  const superAdmin: AuthActor = {
    id: 'a58e7a00-f74a-4e8e-a9ba-b27d0c972b64',
    actorType: 'super_admin',
    role: 'super_admin',
    name: 'Admin',
    email: 'admin@example.com',
    projectId: null,
  };

  const regularFreelancer: AuthActor = {
    id: 'b58e7a00-f74a-4e8e-a9ba-b27d0c972b64',
    actorType: 'freelancer',
    role: 'freelancer',
    name: 'Freelancer',
    email: 'freelancer@example.com',
    projectId: null,
  };

  it('creates a freelancer account when called by super_admin', async () => {
    const mockPrisma = {
      freelancerProfile: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({
          id: '11111111-1111-1111-1111-111111111111',
          email: 'vivekbabu2831@gmail.com',
          name: 'Vivek Babu',
          role: 'freelancer',
          status: 'active',
          createdAt: new Date('2026-12-24T00:00:00Z'),
        }),
      },
      project: {
        updateMany: vi.fn(),
        findMany: vi.fn(),
      },
    } as unknown as PrismaService;

    const service = new UsersService(mockPrisma);
    const result = await service.createUser(
      {
        userType: 'freelancer',
        name: 'Vivek Babu',
        email: 'vivekbabu2831@gmail.com',
        password: 'TestPassword123!',
        role: 'freelancer',
        projectIds: [],
      },
      superAdmin,
    );

    expect(result.success).toBe(true);
    expect(result.user.userType).toBe('freelancer');
    expect(result.user.email).toBe('vivekbabu2831@gmail.com');
    expect((result.user as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('rejects freelancer creation by non-super_admin', async () => {
    const mockPrisma = {} as PrismaService;
    const service = new UsersService(mockPrisma);

    await expect(
      service.createUser(
        {
          userType: 'freelancer',
          name: 'Test',
          email: 'test@example.com',
          password: 'TestPassword123!',
          role: 'freelancer',
          projectIds: [],
        },
        regularFreelancer,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects duplicate email with ConflictException', async () => {
    const mockPrisma = {
      freelancerProfile: {
        findUnique: vi.fn().mockResolvedValue({ id: 'existing-id' }),
      },
    } as unknown as PrismaService;
    const service = new UsersService(mockPrisma);

    await expect(
      service.createUser(
        {
          userType: 'freelancer',
          name: 'Test',
          email: 'dup@example.com',
          password: 'TestPassword123!',
          role: 'freelancer',
          projectIds: [],
        },
        superAdmin,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
