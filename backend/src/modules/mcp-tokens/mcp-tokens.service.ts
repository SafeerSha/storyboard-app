import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type { CreateMcpTokenDto } from './mcp-tokens.dto.js';

const MAX_ACTIVE_TOKENS_PER_USER = 10;

@Injectable()
export class McpTokensService {
  constructor(private readonly prisma: PrismaService) {}

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async recordAudit(
    action: string,
    actor: AuthActor,
    targetId: string,
    details?: Record<string, unknown>,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          action,
          actorId: actor.id,
          actorType: actor.actorType,
          actorName: actor.name,
          targetType: 'mcp_token',
          targetId,
          details: (details ?? {}) as any,
        },
      })
      .catch(() => undefined);
  }

  async list(actor: AuthActor) {
    const tokens = await this.prisma.mcpToken.findMany({
      where: { userId: actor.id, revokedAt: null },
      select: {
        id: true,
        name: true,
        prefix: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return { tokens };
  }

  async create(dto: CreateMcpTokenDto, actor: AuthActor) {
    const activeCount = await this.prisma.mcpToken.count({
      where: { userId: actor.id, revokedAt: null },
    });
    if (activeCount >= MAX_ACTIVE_TOKENS_PER_USER) {
      throw new BadRequestException(
        `Maximum of ${MAX_ACTIVE_TOKENS_PER_USER} active MCP tokens allowed. Revoke an unused token first.`,
      );
    }

    const rawToken = `reqly_pat_${randomBytes(24).toString('hex')}`;
    const prefix = `${rawToken.slice(0, 16)}...`;
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const created = await this.prisma.mcpToken.create({
      data: {
        userId: actor.id,
        name: dto.name.trim(),
        prefix,
        tokenHash,
        expiresAt,
      },
      select: {
        id: true,
        name: true,
        prefix: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    await this.recordAudit('mcp_token.created', actor, created.id, {
      prefix,
      expiresAt: expiresAt?.toISOString() ?? null,
    });

    // Return plaintext token exactly once; only its SHA-256 hash is stored.
    return {
      token: rawToken,
      meta: created,
    };
  }

  async revoke(id: string, actor: AuthActor) {
    const updated = await this.prisma.mcpToken.updateMany({
      where: {
        id,
        userId: actor.id,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (updated.count === 0) {
      throw new NotFoundException('Active MCP token not found');
    }

    await this.recordAudit('mcp_token.revoked', actor, id);
    return { revoked: true };
  }

  /**
   * Verifies a plaintext `reqly_pat_...` bearer token by SHA-256 hash.
   * Returns null for missing prefix, unknown hash, revoked, expired, or disabled user.
   */
  async verifyToken(rawToken: string): Promise<AuthActor | null> {
    if (!rawToken || !rawToken.startsWith('reqly_pat_') || rawToken.length > 200) {
      return null;
    }

    const tokenHash = this.hashToken(rawToken);
    const record = await this.prisma.mcpToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        revokedAt: true,
        expiresAt: true,
        lastUsedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            fullName: true,
            role: true,
            status: true,
          },
        },
      },
    });

    if (!record || record.revokedAt) {
      return null;
    }
    if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
      return null;
    }
    if (!record.user || record.user.status !== 'active') {
      return null;
    }

    // Throttle lastUsedAt updates to at most once per minute.
    const now = Date.now();
    if (!record.lastUsedAt || now - record.lastUsedAt.getTime() > 60_000) {
      void this.prisma.mcpToken
        .update({
          where: { id: record.id },
          data: { lastUsedAt: new Date(now) },
        })
        .catch(() => undefined);
    }

    const isSuperAdmin = record.user.role === 'super_admin';
    return {
      id: record.user.id,
      actorType: isSuperAdmin ? 'super_admin' : 'freelancer',
      role: record.user.role,
      name:
        record.user.fullName ||
        record.user.name ||
        record.user.email.split('@')[0] ||
        'Freelancer',
      email: record.user.email,
    };
  }
}
