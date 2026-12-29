import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { McpTokensService } from './mcp-tokens.service.js';

describe('McpTokensService', () => {
  const prismaMock = {
    mcpToken: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
  };

  let service: McpTokensService;

  const actor = {
    id: 'user-1',
    actorType: 'freelancer' as const,
    role: 'freelancer',
    name: 'Test User',
    email: 'test@example.com',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new McpTokensService(prismaMock as any);
  });

  it('create stores only SHA-256 hash and returns plaintext token once', async () => {
    prismaMock.mcpToken.count.mockResolvedValue(0);
    prismaMock.mcpToken.create.mockImplementation(async ({ data }) => ({
      id: 'tok-1',
      name: data.name,
      prefix: data.prefix,
      lastUsedAt: null,
      expiresAt: data.expiresAt,
      createdAt: new Date(),
    }));

    const res = await service.create({ name: 'Antigravity', expiresInDays: 90 }, actor);
    expect(res.token.startsWith('reqly_pat_')).toBe(true);

    const expectedHash = createHash('sha256').update(res.token).digest('hex');
    const createArg = prismaMock.mcpToken.create.mock.calls[0][0].data;
    expect(createArg.tokenHash).toBe(expectedHash);
    expect(createArg.userId).toBe(actor.id);
    expect((res.meta as Record<string, unknown>).tokenHash).toBeUndefined();
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'mcp_token.created',
          targetId: 'tok-1',
        }),
      }),
    );
  });

  it('create rejects when active token limit is reached', async () => {
    prismaMock.mcpToken.count.mockResolvedValue(10);
    await expect(service.create({ name: 'Too many' }, actor)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('revoke scopes strictly to the authenticated user', async () => {
    prismaMock.mcpToken.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.revoke('other-users-token', actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(prismaMock.mcpToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'other-users-token',
          userId: actor.id,
          revokedAt: null,
        },
      }),
    );
  });

  it('verifyToken rejects missing prefix, revoked, expired, and disabled users', async () => {
    expect(await service.verifyToken('')).toBeNull();
    expect(await service.verifyToken('invalid_token')).toBeNull();
    expect(prismaMock.mcpToken.findUnique).not.toHaveBeenCalled();

    prismaMock.mcpToken.findUnique.mockResolvedValueOnce({
      id: 'tok-1',
      revokedAt: new Date(),
      expiresAt: null,
      lastUsedAt: null,
      user: {
        id: 'u1',
        email: 'a@b.com',
        name: 'A',
        fullName: null,
        role: 'freelancer',
        status: 'active',
      },
    });
    expect(await service.verifyToken('reqly_pat_revoked')).toBeNull();

    prismaMock.mcpToken.findUnique.mockResolvedValueOnce({
      id: 'tok-2',
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1000),
      lastUsedAt: null,
      user: {
        id: 'u1',
        email: 'a@b.com',
        name: 'A',
        fullName: null,
        role: 'freelancer',
        status: 'active',
      },
    });
    expect(await service.verifyToken('reqly_pat_expired')).toBeNull();

    prismaMock.mcpToken.findUnique.mockResolvedValueOnce({
      id: 'tok-3',
      revokedAt: null,
      expiresAt: null,
      lastUsedAt: null,
      user: {
        id: 'u1',
        email: 'a@b.com',
        name: 'A',
        fullName: null,
        role: 'freelancer',
        status: 'disabled',
      },
    });
    expect(await service.verifyToken('reqly_pat_disabled')).toBeNull();
  });

  it('verifyToken returns super_admin actor for valid active token', async () => {
    const rawToken = 'reqly_pat_valid123456';
    const expectedHash = createHash('sha256').update(rawToken).digest('hex');

    prismaMock.mcpToken.findUnique.mockResolvedValueOnce({
      id: 'tok-ok',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      lastUsedAt: null,
      user: {
        id: 'sa-1',
        email: 'admin@reqly.test',
        name: 'Admin',
        fullName: 'Super Admin',
        role: 'super_admin',
        status: 'active',
      },
    });

    const resolved = await service.verifyToken(rawToken);
    expect(prismaMock.mcpToken.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tokenHash: expectedHash } }),
    );
    expect(resolved).toEqual({
      id: 'sa-1',
      actorType: 'super_admin',
      role: 'super_admin',
      name: 'Super Admin',
      email: 'admin@reqly.test',
    });
  });
});
