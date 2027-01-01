import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ReleasesService } from './releases.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

const superAdmin: AuthActor = {
  id: '00000000-0000-0000-0000-000000000001',
  actorType: 'super_admin',
  role: 'super_admin',
  name: 'Admin',
};

const freelancer: AuthActor = {
  id: '00000000-0000-0000-0000-000000000002',
  actorType: 'freelancer',
  role: 'freelancer',
  name: 'Freelancer',
};

const clientActor: AuthActor = {
  id: '00000000-0000-0000-0000-000000000003',
  actorType: 'client',
  role: 'client',
  name: 'Client',
  projectId: '00000000-0000-0000-0000-000000000099',
};

const teamActor: AuthActor = {
  id: '00000000-0000-0000-0000-000000000004',
  actorType: 'team_user',
  role: 'team_user',
  name: 'Team User',
};

describe('ReleasesService', () => {
  const mockPrisma = {
    appRelease: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };

  let service: ReleasesService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ReleasesService(mockPrisma as unknown as PrismaService);
  });

  it('filters published releases by audience for client users', async () => {
    mockPrisma.appRelease.findMany.mockResolvedValue([]);
    await service.listPublished(clientActor, 10);

    expect(mockPrisma.appRelease.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'published', audience: { in: ['all', 'client'] } },
        take: 10,
      }),
    );
  });

  it('filters published releases by audience for team users', async () => {
    mockPrisma.appRelease.findMany.mockResolvedValue([]);
    await service.listPublished(teamActor, 5);

    expect(mockPrisma.appRelease.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'published', audience: { in: ['all', 'team'] } },
        take: 5,
      }),
    );
  });

  it('allows internal workspace users to see all published audiences', async () => {
    mockPrisma.appRelease.findMany.mockResolvedValue([]);
    await service.listPublished(freelancer, 20);

    expect(mockPrisma.appRelease.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'published' },
        take: 20,
      }),
    );
  });

  it('blocks non-super-admin from admin endpoints', async () => {
    await expect(service.listAllAdmin(freelancer)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.create(freelancer, {
        version: '0.3.0',
        title: 'Test',
        changes: [{ type: 'added', text: 'New thing' }],
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.publish(clientActor, 'id-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects duplicate version on create', async () => {
    mockPrisma.appRelease.findUnique.mockResolvedValue({ id: 'existing' });
    await expect(
      service.create(superAdmin, {
        version: '0.3.0',
        title: 'Duplicate',
        changes: [{ type: 'fixed', text: 'Bug fix' }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects publishing a release with no change notes', async () => {
    mockPrisma.appRelease.findUnique.mockResolvedValue({
      id: 'rel-1',
      status: 'draft',
      changes: [],
    });
    await expect(service.publish(superAdmin, 'rel-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws NotFoundException when published version is missing', async () => {
    mockPrisma.appRelease.findFirst.mockResolvedValue(null);
    await expect(
      service.getPublishedByVersion(clientActor, '9.9.9'),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates and normalizes a release for super_admin', async () => {
    const now = new Date();
    mockPrisma.appRelease.findUnique.mockResolvedValue(null);
    mockPrisma.appRelease.create.mockResolvedValue({
      id: 'rel-new',
      version: '0.3.0',
      title: 'Release Notes',
      summary: 'See what changed',
      changes: [{ type: 'added', text: 'Added versioning modal' }],
      audience: 'all',
      status: 'draft',
      releasedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const result = await service.create(superAdmin, {
      version: '0.3.0',
      title: '  Release Notes  ',
      summary: '  See what changed ',
      changes: [{ type: 'added', text: '  Added versioning modal  ' }],
      audience: 'all',
      status: 'draft',
    });

    expect(result.release.version).toBe('0.3.0');
    expect(result.release.title).toBe('Release Notes');
    expect(result.release.changes).toEqual([
      { type: 'added', text: 'Added versioning modal' },
    ]);
  });

  it('auto-publishes a valid release from JSON when version does not exist yet', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'reqly-rel-'));
    const file = path.join(dir, 'next-release.json');
    try {
      await writeFile(
        file,
        JSON.stringify({
          version: '0.2.1',
          title: 'Reorder Projects in Flow Map',
          summary: 'Drag and drop to arrange projects.',
          audience: 'internal',
          changes: [{ type: 'added', text: 'Drag and drop project reordering.' }],
        }),
      );
      mockPrisma.appRelease.findUnique.mockResolvedValue(null);
      mockPrisma.appRelease.create.mockResolvedValue({ id: 'rel-auto' });

      const outcome = await service.syncFromReleaseJson(file);
      expect(outcome).toBe('created');
      expect(mockPrisma.appRelease.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            version: '0.2.1',
            status: 'published',
            audience: 'internal',
          }),
        }),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not overwrite an existing release during auto-publish sync', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'reqly-rel-'));
    const file = path.join(dir, 'next-release.json');
    try {
      await writeFile(
        file,
        JSON.stringify({
          version: '0.2.1',
          title: 'Should not overwrite',
          changes: [{ type: 'added', text: 'Ignored' }],
        }),
      );
      mockPrisma.appRelease.findUnique.mockResolvedValue({ id: 'existing-id' });

      const outcome = await service.syncFromReleaseJson(file);
      expect(outcome).toBe('exists');
      expect(mockPrisma.appRelease.create).not.toHaveBeenCalled();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('skips invalid JSON or invalid SemVer safely during auto-publish sync', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'reqly-rel-'));
    const file = path.join(dir, 'next-release.json');
    try {
      await writeFile(
        file,
        JSON.stringify({
          version: 'not-semver',
          title: 'Bad',
          changes: [{ type: 'added', text: 'Nope' }],
        }),
      );
      const outcome = await service.syncFromReleaseJson(file);
      expect(outcome).toBe('skipped');
      expect(mockPrisma.appRelease.create).not.toHaveBeenCalled();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
