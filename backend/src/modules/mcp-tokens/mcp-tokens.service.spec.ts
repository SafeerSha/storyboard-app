import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { McpTokensService } from './mcp-tokens.service.js';

describe('McpTokensService', () => {
  const prismaMock = {
    mcpToken: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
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
});
