import 'dotenv/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from '../common/services/ai.service.js';
import {
  buildEntityText,
  type EmbeddingEntityType,
  type EmbeddingVisibility,
  EmbeddingsService,
} from '../common/services/embeddings.service.js';

interface BackfillStats {
  processed: number;
  upserted: number;
  skipped: number;
  errors: number;
}

function parseArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run(): Promise<void> {
  const aiService = new AiService();
  if (!aiService.isConfigured()) {
    console.error('GEMINI_API_KEY is required to run embeddings backfill.');
    process.exitCode = 1;
    return;
  }

  const projectFilter = parseArg('project');
  const batchSizeRaw = Number.parseInt(parseArg('batch') ?? '50', 10);
  const batchSize = Number.isFinite(batchSizeRaw) && batchSizeRaw > 0 ? Math.min(batchSizeRaw, 200) : 50;
  const delayMsRaw = Number.parseInt(parseArg('delay-ms') ?? '150', 10);
  const delayMs = Number.isFinite(delayMsRaw) && delayMsRaw >= 0 ? delayMsRaw : 150;

  const prisma = new PrismaService();
  const embeddings = new EmbeddingsService(prisma, aiService);
  const stats: BackfillStats = { processed: 0, upserted: 0, skipped: 0, errors: 0 };

  const upsertOne = async (
    entityType: EmbeddingEntityType,
    entityId: string,
    projectId: string | null,
    visibility: EmbeddingVisibility,
    fields: Record<string, unknown>,
  ): Promise<void> => {
    stats.processed++;
    try {
      const text = buildEntityText(entityType, fields);
      const res = await embeddings.upsertEntity({
        projectId,
        entityType,
        entityId,
        visibility,
        text,
      });
      stats.upserted += res.upserted;
      stats.skipped += res.skipped;
      if (res.upserted > 0 && delayMs > 0) {
        await sleep(delayMs);
      }
    } catch (err) {
      stats.errors++;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[${entityType}:${entityId}] failed: ${message}`);
    }
  };

  try {
    const projectWhere = projectFilter ? { projectId: projectFilter } : undefined;

    console.log(
      `Starting embeddings backfill${projectFilter ? ` for project ${projectFilter}` : ''} (batch=${batchSize}, delayMs=${delayMs})...`,
    );

    // 0. Projects
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.project.findMany({
        where: projectFilter ? { id: projectFilter } : undefined,
        select: { id: true, name: true, description: true },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne('project', row.id, row.id, 'client', row);
      }
    }

    // 1. Epics
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.epic.findMany({
        where: projectWhere,
        select: { id: true, projectId: true, name: true, description: true },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne('epic', row.id, row.projectId, 'internal', row);
      }
    }

    // 2. Stories
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.story.findMany({
        where: projectWhere,
        select: {
          id: true,
          projectId: true,
          title: true,
          rawRequirement: true,
          description: true,
          acceptanceCriteria: true,
          assumptions: true,
          clarifications: true,
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne('story', row.id, row.projectId, 'internal', row);
      }
    }

    // 3. Project Notes (respect isClientVisible)
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.projectNote.findMany({
        where: projectWhere,
        select: {
          id: true,
          projectId: true,
          title: true,
          content: true,
          tags: true,
          isClientVisible: true,
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne(
          'note',
          row.id,
          row.projectId,
          row.isClientVisible ? 'client' : 'internal',
          row,
        );
      }
    }

    // 4. Tasks
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.task.findMany({
        where: projectWhere,
        select: {
          id: true,
          projectId: true,
          title: true,
          description: true,
          blockerReason: true,
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne('task', row.id, row.projectId, 'internal', row);
      }
    }

    // 5. Meetings (exclude internalNote from embeddings)
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.projectMeeting.findMany({
        where: projectWhere,
        select: {
          id: true,
          projectId: true,
          title: true,
          agenda: true,
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne('meeting', row.id, row.projectId, 'internal', row);
      }
    }

    // 6. Inbox items linked to projects
    for (let skip = 0; ; skip += batchSize) {
      const rows = await prisma.projectInboxItem.findMany({
        where: projectFilter
          ? { convertedProjectId: projectFilter }
          : { convertedProjectId: { not: null } },
        select: {
          id: true,
          convertedProjectId: true,
          title: true,
          description: true,
          notes: true,
          researchNotes: true,
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: batchSize,
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        await upsertOne('inbox_item', row.id, row.convertedProjectId, 'internal', row);
      }
    }

    console.log('Backfill complete:', stats);
    if (stats.errors > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.onModuleDestroy();
  }
}

void run();
