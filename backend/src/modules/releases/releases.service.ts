import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  RELEASE_AUDIENCES,
  SEMVER_REGEX,
  type CreateReleaseDto,
  type ReleaseAudience,
  type ReleaseChangeItemDto,
  type UpdateReleaseDto,
} from './releases.dto.js';

const RELEASE_SELECT = {
  id: true,
  version: true,
  title: true,
  summary: true,
  changes: true,
  audience: true,
  status: true,
  releasedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface SerializedRelease {
  id: string;
  version: string;
  title: string;
  summary: string | null;
  changes: ReleaseChangeItemDto[];
  audience: string;
  status: string;
  releasedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function normalizeChanges(raw: unknown): ReleaseChangeItemDto[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set(['added', 'fixed', 'improved', 'security']);
  const out: ReleaseChangeItemDto[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { type?: unknown; text?: unknown };
    if (
      typeof obj.type === 'string' &&
      validTypes.has(obj.type) &&
      typeof obj.text === 'string' &&
      obj.text.trim().length > 0
    ) {
      out.push({
        type: obj.type as ReleaseChangeItemDto['type'],
        text: obj.text.trim().slice(0, 300),
      });
    }
  }
  return out;
}

function allowedAudiencesForActor(actor: AuthActor): ReleaseAudience[] | null {
  if (actor.actorType === 'super_admin' || actor.actorType === 'freelancer') {
    return null; // Internal workspace sees all published audiences
  }
  if (actor.actorType === 'client') {
    return ['all', 'client'];
  }
  if (actor.actorType === 'team_user') {
    return ['all', 'team'];
  }
  return ['all'];
}

@Injectable()
export class ReleasesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReleasesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    await this.syncFromReleaseJson();
  }

  async syncFromReleaseJson(customPath?: string): Promise<'created' | 'exists' | 'skipped'> {
    const candidates = customPath
      ? [customPath]
      : [
          process.env.RELEASE_NOTES_PATH,
          path.resolve(process.cwd(), '../lib/releases/next-release.json'),
          path.resolve(process.cwd(), 'lib/releases/next-release.json'),
        ].filter((p): p is string => Boolean(p && p.trim()));

    let rawText: string | null = null;
    let resolvedPath: string | null = null;
    for (const candidate of candidates) {
      try {
        rawText = await readFile(candidate, 'utf8');
        resolvedPath = candidate;
        break;
      } catch {
        // Try next candidate
      }
    }

    if (!rawText || !resolvedPath) {
      return 'skipped';
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      this.logger.warn(`Skipping release auto-publish: invalid JSON in ${resolvedPath}`);
      return 'skipped';
    }

    if (!parsed || typeof parsed !== 'object') {
      return 'skipped';
    }

    const obj = parsed as {
      version?: unknown;
      title?: unknown;
      summary?: unknown;
      audience?: unknown;
      changes?: unknown;
    };

    const version = typeof obj.version === 'string' ? obj.version.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : '';
    const summary =
      typeof obj.summary === 'string' && obj.summary.trim().length > 0
        ? obj.summary.trim().slice(0, 500)
        : null;
    const audience: ReleaseAudience =
      typeof obj.audience === 'string' &&
      (RELEASE_AUDIENCES as readonly string[]).includes(obj.audience)
        ? (obj.audience as ReleaseAudience)
        : 'all';
    const changes = normalizeChanges(obj.changes).slice(0, 100);

    if (!SEMVER_REGEX.test(version) || title.length < 2 || changes.length === 0) {
      this.logger.warn(
        `Skipping release auto-publish: incomplete or invalid fields in ${resolvedPath}`,
      );
      return 'skipped';
    }

    try {
      const existing = await this.prisma.appRelease.findUnique({
        where: { version },
        select: { id: true },
      });
      if (existing) {
        return 'exists';
      }

      await this.prisma.appRelease.create({
        data: {
          version,
          title,
          summary,
          changes: changes as unknown as Prisma.InputJsonValue,
          audience,
          status: 'published',
          releasedAt: new Date(),
        },
        select: { id: true },
      });

      this.logger.log(`Auto-published app release v${version} from ${resolvedPath}`);
      return 'created';
    } catch (err) {
      // Never block backend boot if DB migration hasn't run yet or collides concurrently.
      this.logger.warn(
        `Release auto-publish skipped for v${version}: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      return 'skipped';
    }
  }

  private assertSuperAdmin(actor: AuthActor) {
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isSuperAdmin) {
      throw new ForbiddenException('Only super admins can manage app releases.');
    }
  }

  private serialize(row: {
    id: string;
    version: string;
    title: string;
    summary: string | null;
    changes: Prisma.JsonValue;
    audience: string;
    status: string;
    releasedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): SerializedRelease {
    return {
      id: row.id,
      version: row.version,
      title: row.title,
      summary: row.summary,
      changes: normalizeChanges(row.changes),
      audience: row.audience,
      status: row.status,
      releasedAt: row.releasedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async listPublished(actor: AuthActor, limit = 20) {
    const audiences = allowedAudiencesForActor(actor);
    const take = Math.min(Math.max(1, limit || 20), 50);

    const rows = await this.prisma.appRelease.findMany({
      where: {
        status: 'published',
        ...(audiences ? { audience: { in: audiences } } : {}),
      },
      select: RELEASE_SELECT,
      orderBy: [{ releasedAt: 'desc' }, { createdAt: 'desc' }],
      take,
    });

    return { releases: rows.map((r) => this.serialize(r)) };
  }

  async getLatestPublished(actor: AuthActor) {
    const audiences = allowedAudiencesForActor(actor);

    const row = await this.prisma.appRelease.findFirst({
      where: {
        status: 'published',
        ...(audiences ? { audience: { in: audiences } } : {}),
      },
      select: RELEASE_SELECT,
      orderBy: [{ releasedAt: 'desc' }, { createdAt: 'desc' }],
    });

    return { release: row ? this.serialize(row) : null };
  }

  async getPublishedByVersion(actor: AuthActor, version: string) {
    const normalized = version.trim();
    if (!normalized) {
      throw new BadRequestException('Invalid version');
    }
    const audiences = allowedAudiencesForActor(actor);

    const row = await this.prisma.appRelease.findFirst({
      where: {
        version: normalized,
        status: 'published',
        ...(audiences ? { audience: { in: audiences } } : {}),
      },
      select: RELEASE_SELECT,
    });

    if (!row) {
      throw new NotFoundException('Release not found');
    }

    return { release: this.serialize(row) };
  }

  async listAllAdmin(actor: AuthActor) {
    this.assertSuperAdmin(actor);

    const rows = await this.prisma.appRelease.findMany({
      select: RELEASE_SELECT,
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });

    return { releases: rows.map((r) => this.serialize(r)) };
  }

  async create(actor: AuthActor, dto: CreateReleaseDto) {
    this.assertSuperAdmin(actor);

    const version = dto.version.trim();
    const title = dto.title.trim();
    const summary = dto.summary?.trim() ? dto.summary.trim() : null;
    const status = dto.status ?? 'draft';
    const audience = dto.audience ?? 'all';
    const changes = dto.changes.map((c) => ({
      type: c.type,
      text: c.text.trim(),
    }));

    if (status === 'published' && changes.length === 0) {
      throw new BadRequestException(
        'A published release must include at least one change note.',
      );
    }

    const existing = await this.prisma.appRelease.findUnique({
      where: { version },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Version ${version} already exists.`);
    }

    const row = await this.prisma.appRelease.create({
      data: {
        version,
        title,
        summary,
        changes: changes as unknown as Prisma.InputJsonValue,
        audience,
        status,
        releasedAt: status === 'published' ? new Date() : null,
        createdById: actor.id,
      },
      select: RELEASE_SELECT,
    });

    return { release: this.serialize(row) };
  }

  async update(actor: AuthActor, id: string, dto: UpdateReleaseDto) {
    this.assertSuperAdmin(actor);

    const existing = await this.prisma.appRelease.findUnique({
      where: { id },
      select: { id: true, version: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException('Release not found');
    }

    if (dto.version !== undefined) {
      const nextVersion = dto.version.trim();
      if (nextVersion !== existing.version) {
        const collision = await this.prisma.appRelease.findUnique({
          where: { version: nextVersion },
          select: { id: true },
        });
        if (collision) {
          throw new ConflictException(`Version ${nextVersion} already exists.`);
        }
      }
    }

    const data: Prisma.AppReleaseUpdateInput = {};
    if (dto.version !== undefined) data.version = dto.version.trim();
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.summary !== undefined) {
      data.summary = dto.summary.trim() ? dto.summary.trim() : null;
    }
    if (dto.changes !== undefined) {
      const cleaned = dto.changes.map((c) => ({
        type: c.type,
        text: c.text.trim(),
      }));
      if (existing.status === 'published' && cleaned.length === 0) {
        throw new BadRequestException(
          'A published release must include at least one change note.',
        );
      }
      data.changes = cleaned as unknown as Prisma.InputJsonValue;
    }
    if (dto.audience !== undefined) data.audience = dto.audience;

    const row = await this.prisma.appRelease.update({
      where: { id },
      data,
      select: RELEASE_SELECT,
    });

    return { release: this.serialize(row) };
  }

  async publish(actor: AuthActor, id: string) {
    this.assertSuperAdmin(actor);

    const existing = await this.prisma.appRelease.findUnique({
      where: { id },
      select: { id: true, status: true, changes: true },
    });
    if (!existing) {
      throw new NotFoundException('Release not found');
    }

    const changes = normalizeChanges(existing.changes);
    if (changes.length === 0) {
      throw new BadRequestException(
        'Add at least one change note before publishing.',
      );
    }

    const row = await this.prisma.appRelease.update({
      where: { id },
      data: {
        status: 'published',
        releasedAt: existing.status === 'published' ? undefined : new Date(),
      },
      select: RELEASE_SELECT,
    });

    return { release: this.serialize(row) };
  }

  async unpublish(actor: AuthActor, id: string) {
    this.assertSuperAdmin(actor);

    const existing = await this.prisma.appRelease.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Release not found');
    }

    const row = await this.prisma.appRelease.update({
      where: { id },
      data: {
        status: 'draft',
      },
      select: RELEASE_SELECT,
    });

    return { release: this.serialize(row) };
  }

  async remove(actor: AuthActor, id: string) {
    this.assertSuperAdmin(actor);

    const existing = await this.prisma.appRelease.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Release not found');
    }

    await this.prisma.appRelease.delete({ where: { id } });
    return { ok: true };
  }
}
