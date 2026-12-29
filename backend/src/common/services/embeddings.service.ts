import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AiService } from './ai.service.js';

export type EmbeddingEntityType =
  | 'project'
  | 'story'
  | 'epic'
  | 'note'
  | 'task'
  | 'meeting'
  | 'inbox_item'
  | 'inbox_insight';

export type EmbeddingVisibility = 'internal' | 'client';

export interface UpsertEntityEmbeddingInput {
  projectId: string | null;
  entityType: EmbeddingEntityType;
  entityId: string;
  visibility?: EmbeddingVisibility;
  text: string;
}

export interface SearchEmbeddingsOptions {
  query: string;
  projectIds: string[];
  entityTypes?: EmbeddingEntityType[];
  clientOnly?: boolean;
  limit?: number;
  minSimilarity?: number;
}

export interface SearchEmbeddingHit {
  entityType: string;
  entityId: string;
  projectId: string | null;
  projectName: string | null;
  chunkIndex: number;
  visibility: string;
  content: string;
  similarity: number;
}

export const EMBEDDING_DIMENSIONS = 768;
const DEFAULT_CHUNK_SIZE = 1200;
const DEFAULT_CHUNK_OVERLAP = 150;
const DEFAULT_SEARCH_LIMIT = 8;
const MAX_SEARCH_LIMIT = 30;
const DEFAULT_MIN_SIMILARITY = 0.62;

export function computeContentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function chunkText(
  input: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_CHUNK_OVERLAP,
): string[] {
  const normalized = input.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const safeOverlap = Math.max(0, Math.min(overlap, Math.floor(chunkSize / 2)));
  const step = chunkSize - safeOverlap;
  const chunks: string[] = [];

  for (let start = 0; start < normalized.length; start += step) {
    const end = Math.min(normalized.length, start + chunkSize);
    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= normalized.length) break;
  }

  return chunks;
}

export function toVectorLiteral(values: number[], expectedDim = EMBEDDING_DIMENSIONS): string {
  if (!Array.isArray(values) || values.length !== expectedDim) {
    throw new Error(`Invalid embedding dimension: expected ${expectedDim}, got ${values?.length ?? 0}`);
  }
  for (const value of values) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error('Embedding contains non-finite value');
    }
  }
  return `[${values.join(',')}]`;
}

export function buildEntityText(
  entityType: EmbeddingEntityType,
  fields: Record<string, unknown>,
): string {
  const lines: string[] = [`Type: ${entityType}`];
  const push = (label: string, value: unknown): void => {
    if (value == null) return;
    if (Array.isArray(value)) {
      const items = value
        .map((item) => (typeof item === 'string' ? item.trim() : JSON.stringify(item)))
        .filter(Boolean);
      if (items.length > 0) {
        lines.push(`${label}: ${items.join('; ')}`);
      }
      return;
    }
    const str = String(value).trim();
    if (str) lines.push(`${label}: ${str}`);
  };

  push('Title', fields.title ?? fields.name);
  push('Raw Requirement', fields.rawRequirement);
  push('Description', fields.description);
  push('Content', fields.content);
  push('Agenda', fields.agenda);
  push('Notes', fields.notes);
  push('Research Notes', fields.researchNotes);
  push('Acceptance Criteria', fields.acceptanceCriteria);
  push('Assumptions', fields.assumptions);
  push('Clarifications', fields.clarifications);
  push('Blocker Reason', fields.blockerReason);
  push('Tags', fields.tags);
  push('Question Summary', fields.questionSummary);
  push('Response Summary', fields.aiResponseSummary);

  return lines.join('\n').trim();
}

@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  async upsertEntity(input: UpsertEntityEmbeddingInput): Promise<{ upserted: number; skipped: number }> {
    const chunks = chunkText(input.text);
    const visibility: EmbeddingVisibility = input.visibility === 'client' ? 'client' : 'internal';

    if (chunks.length === 0) {
      await this.deleteEntity(input.entityType, input.entityId);
      return { upserted: 0, skipped: 0 };
    }

    const existing = await this.prisma.searchEmbedding.findMany({
      where: {
        entityType: input.entityType,
        entityId: input.entityId,
      },
      select: {
        chunkIndex: true,
        contentHash: true,
        visibility: true,
        projectId: true,
      },
    });
    const existingByIndex = new Map(existing.map((row) => [row.chunkIndex, row]));

    let upserted = 0;
    let skipped = 0;
    const chunksToEmbed: Array<{ index: number; content: string; hash: string }> = [];

    for (let index = 0; index < chunks.length; index++) {
      const content = chunks[index]!;
      const hash = computeContentHash(content);
      const prev = existingByIndex.get(index);
      if (
        prev &&
        prev.contentHash === hash &&
        prev.visibility === visibility &&
        prev.projectId === input.projectId
      ) {
        skipped++;
        continue;
      }
      chunksToEmbed.push({ index, content, hash });
    }

    if (chunksToEmbed.length > 0) {
      const vectors = await this.aiService.embedBatch(chunksToEmbed.map((c) => c.content));
      for (let i = 0; i < chunksToEmbed.length; i++) {
        const chunk = chunksToEmbed[i]!;
        const vector = vectors[i];
        if (!vector) {
          this.logger.warn(
            `Skipping embedding upsert for ${input.entityType}:${input.entityId}#${chunk.index} (no vector returned)`,
          );
          continue;
        }
        const vectorLiteral = toVectorLiteral(vector);
        await this.prisma.$executeRaw`
          INSERT INTO "search_embeddings" (
            "project_id",
            "entity_type",
            "entity_id",
            "chunk_index",
            "visibility",
            "content",
            "content_hash",
            "embedding",
            "updated_at"
          )
          VALUES (
            ${input.projectId}::uuid,
            ${input.entityType},
            ${input.entityId}::uuid,
            ${chunk.index},
            ${visibility},
            ${chunk.content},
            ${chunk.hash},
            ${vectorLiteral}::vector,
            now()
          )
          ON CONFLICT ("entity_type", "entity_id", "chunk_index")
          DO UPDATE SET
            "project_id" = EXCLUDED."project_id",
            "visibility" = EXCLUDED."visibility",
            "content" = EXCLUDED."content",
            "content_hash" = EXCLUDED."content_hash",
            "embedding" = EXCLUDED."embedding",
            "updated_at" = now()
        `;
        upserted++;
      }
    }

    // Remove stale trailing chunks when content shrinks
    await this.prisma.searchEmbedding.deleteMany({
      where: {
        entityType: input.entityType,
        entityId: input.entityId,
        chunkIndex: { gte: chunks.length },
      },
    });

    return { upserted, skipped };
  }

  async deleteEntity(entityType: EmbeddingEntityType, entityId: string): Promise<void> {
    await this.prisma.searchEmbedding.deleteMany({
      where: { entityType, entityId },
    });
  }

  /**
   * Best-effort non-blocking sync for write paths so embedding latency or
   * transient provider errors never fail core CRUD mutations.
   */
  syncEntitySafe(input: UpsertEntityEmbeddingInput): void {
    void this.upsertEntity(input).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Background embedding sync failed for ${input.entityType}:${input.entityId}: ${message}`,
      );
    });
  }

  deleteEntitySafe(entityType: EmbeddingEntityType, entityId: string): void {
    void this.deleteEntity(entityType, entityId).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Background embedding delete failed for ${entityType}:${entityId}: ${message}`,
      );
    });
  }

  async searchSimilar(options: SearchEmbeddingsOptions): Promise<SearchEmbeddingHit[]> {
    const trimmedQuery = options.query.trim();
    if (!trimmedQuery || options.projectIds.length === 0) {
      return [];
    }

    const queryVector = await this.aiService.embedText(trimmedQuery);
    if (!queryVector) return [];

    const vectorLiteral = toVectorLiteral(queryVector);
    const limit = Math.min(Math.max(1, options.limit ?? DEFAULT_SEARCH_LIMIT), MAX_SEARCH_LIMIT);
    const minSimilarity =
      typeof options.minSimilarity === 'number' && Number.isFinite(options.minSimilarity)
        ? Math.max(0, Math.min(1, options.minSimilarity))
        : DEFAULT_MIN_SIMILARITY;
    const escapedQuery = trimmedQuery.replace(/[\\%_]/g, '\\$&');
    const likePattern = `%${escapedQuery}%`;
    const clientOnly = options.clientOnly === true;
    const entityTypes = options.entityTypes?.length ? options.entityTypes : null;

    const entityTypeFilter = entityTypes
      ? Prisma.sql`AND se."entity_type" = ANY(${entityTypes}::text[])`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      Array<{
        entity_type: string;
        entity_id: string;
        project_id: string | null;
        project_name: string | null;
        chunk_index: number;
        visibility: string;
        content: string;
        similarity: number;
      }>
    >`
      SELECT
        se."entity_type",
        se."entity_id",
        se."project_id",
        p."name" AS "project_name",
        se."chunk_index",
        se."visibility",
        se."content",
        1 - (se."embedding" <=> ${vectorLiteral}::vector) AS "similarity"
      FROM "search_embeddings" se
      LEFT JOIN "projects" p ON p."id" = se."project_id"
      WHERE se."embedding" IS NOT NULL
        AND se."project_id" = ANY(${options.projectIds}::uuid[])
        AND (${clientOnly} = false OR se."visibility" = 'client')
        ${entityTypeFilter}
        AND (
          1 - (se."embedding" <=> ${vectorLiteral}::vector) >= ${minSimilarity}
          OR se."content" ILIKE ${likePattern} ESCAPE '\\'
          OR p."name" ILIKE ${likePattern} ESCAPE '\\'
        )
      ORDER BY
        (CASE
          WHEN se."content" ILIKE ${likePattern} ESCAPE '\\' OR p."name" ILIKE ${likePattern} ESCAPE '\\' THEN 1
          ELSE 0
        END) DESC,
        se."embedding" <=> ${vectorLiteral}::vector
      LIMIT ${limit}
    `;

    return rows.map((row) => ({
      entityType: row.entity_type,
      entityId: row.entity_id,
      projectId: row.project_id,
      projectName: row.project_name,
      chunkIndex: row.chunk_index,
      visibility: row.visibility,
      content: row.content,
      similarity: Number(row.similarity),
    }));
  }
}
