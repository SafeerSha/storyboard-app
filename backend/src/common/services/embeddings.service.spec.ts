import { describe, expect, it, vi } from 'vitest';
import {
  buildEntityText,
  chunkText,
  computeContentHash,
  EMBEDDING_DIMENSIONS,
  EmbeddingsService,
  toVectorLiteral,
} from './embeddings.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AiService } from './ai.service.js';

function makeVector(value = 0.1, length = EMBEDDING_DIMENSIONS): number[] {
  return Array.from({ length }, () => value);
}

describe('EmbeddingsService helpers', () => {
  it('returns empty array for blank input when chunking', () => {
    expect(chunkText('   \n  ')).toEqual([]);
  });

  it('keeps short text as a single chunk and splits long text with overlap', () => {
    expect(chunkText('hello world', 100, 10)).toEqual(['hello world']);
    const long = 'a'.repeat(250);
    const chunks = chunkText(long, 100, 20);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0]!.length).toBe(100);
  });

  it('computes deterministic SHA-256 content hashes', () => {
    expect(computeContentHash('abc')).toBe(computeContentHash('abc'));
    expect(computeContentHash('abc')).not.toBe(computeContentHash('abd'));
  });

  it('validates vector dimensions and finite numbers', () => {
    const valid = makeVector(0.25);
    expect(toVectorLiteral(valid).startsWith('[0.25,0.25')).toBe(true);
    expect(() => toVectorLiteral([1, 2, 3])).toThrow(/Invalid embedding dimension/);
    const withNaN = makeVector(0.1);
    withNaN[0] = Number.NaN;
    expect(() => toVectorLiteral(withNaN)).toThrow(/non-finite/);
  });

  it('builds structured entity text skipping empty values', () => {
    const text = buildEntityText('story', {
      title: 'Login fix',
      description: 'Handle expired sessions',
      acceptanceCriteria: ['Redirects to login', 'Shows message'],
      internalNote: undefined,
    });
    expect(text).toContain('Type: story');
    expect(text).toContain('Title: Login fix');
    expect(text).toContain('Acceptance Criteria: Redirects to login; Shows message');
    expect(text).not.toContain('internalNote');
  });
});

describe('EmbeddingsService', () => {
  it('skips re-embedding when content hash, visibility, and project match', async () => {
    const content = 'Story text';
    const hash = computeContentHash(content);
    const prisma = {
      searchEmbedding: {
        findMany: vi.fn().mockResolvedValue([
          { chunkIndex: 0, contentHash: hash, visibility: 'internal', projectId: 'p1' },
        ]),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      $executeRaw: vi.fn(),
    } as unknown as PrismaService;

    const aiService = {
      embedBatch: vi.fn(),
      embedText: vi.fn(),
    } as unknown as AiService;

    const service = new EmbeddingsService(prisma, aiService);
    const result = await service.upsertEntity({
      projectId: 'p1',
      entityType: 'story',
      entityId: 's1',
      text: content,
    });

    expect(result).toEqual({ upserted: 0, skipped: 1 });
    expect(aiService.embedBatch).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('upserts embeddings and prunes stale chunks on update', async () => {
    const prisma = {
      searchEmbedding: {
        findMany: vi.fn().mockResolvedValue([]),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      $executeRaw: vi.fn().mockResolvedValue(1),
    } as unknown as PrismaService;

    const aiService = {
      embedBatch: vi.fn().mockResolvedValue([makeVector(0.5)]),
      embedText: vi.fn(),
    } as unknown as AiService;

    const service = new EmbeddingsService(prisma, aiService);
    const result = await service.upsertEntity({
      projectId: '00000000-0000-0000-0000-000000000001',
      entityType: 'note',
      entityId: '00000000-0000-0000-0000-000000000002',
      visibility: 'client',
      text: 'Updated client-visible note',
    });

    expect(result).toEqual({ upserted: 1, skipped: 0 });
    expect(aiService.embedBatch).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.searchEmbedding.deleteMany).toHaveBeenCalledWith({
      where: {
        entityType: 'note',
        entityId: '00000000-0000-0000-0000-000000000002',
        chunkIndex: { gte: 1 },
      },
    });
  });

  it('never executes a similarity query when projectIds is empty', async () => {
    const prisma = {
      $queryRaw: vi.fn(),
    } as unknown as PrismaService;
    const aiService = {
      embedText: vi.fn(),
    } as unknown as AiService;

    const service = new EmbeddingsService(prisma, aiService);
    const hits = await service.searchSimilar({ query: 'auth bug', projectIds: [] });

    expect(hits).toEqual([]);
    expect(aiService.embedText).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns mapped similarity hits for scoped search', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([
        {
          entity_type: 'story',
          entity_id: '00000000-0000-0000-0000-000000000002',
          project_id: '00000000-0000-0000-0000-000000000001',
          project_name: 'Flow Project',
          chunk_index: 0,
          visibility: 'client',
          content: 'Auth flow',
          similarity: 0.91,
        },
      ]),
    } as unknown as PrismaService;
    const aiService = {
      embedText: vi.fn().mockResolvedValue(makeVector(0.2)),
    } as unknown as AiService;

    const service = new EmbeddingsService(prisma, aiService);
    const hits = await service.searchSimilar({
      query: 'login issue',
      projectIds: ['00000000-0000-0000-0000-000000000001'],
      clientOnly: true,
      limit: 5,
    });

    expect(hits).toEqual([
      {
        entityType: 'story',
        entityId: '00000000-0000-0000-0000-000000000002',
        projectId: '00000000-0000-0000-0000-000000000001',
        projectName: 'Flow Project',
        chunkIndex: 0,
        visibility: 'client',
        content: 'Auth flow',
        similarity: 0.91,
      },
    ]);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
