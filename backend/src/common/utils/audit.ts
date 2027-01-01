import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../auth/auth.types.js';

export interface AuditFieldChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

const MAX_STRING_PREVIEW = 180;

function normalizeAuditValue(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    return trimmed.length > MAX_STRING_PREVIEW
      ? `${trimmed.slice(0, MAX_STRING_PREVIEW)}…`
      : trimmed;
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (item && typeof item === 'object' && 'name' in item) {
        return String((item as { name?: unknown }).name ?? '');
      }
      if (typeof item === 'string') {
        return item.length > 100 ? `${item.slice(0, 100)}…` : item;
      }
      return item;
    });
  }
  return value;
}

function stableEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) {
    return (a ?? null) === (b ?? null);
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  if (typeof a === 'object' && typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

export function diffFieldChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: Array<{ key: string; label: string }>,
): AuditFieldChange[] {
  const changes: AuditFieldChange[] = [];
  for (const { key, label } of fields) {
    const rawBefore = before[key];
    const rawAfter = after[key];
    const normBefore = rawBefore === '' ? null : (rawBefore ?? null);
    const normAfter = rawAfter === '' ? null : (rawAfter ?? null);
    if (stableEquals(normBefore, normAfter)) continue;
    changes.push({
      field: key,
      label,
      from: normalizeAuditValue(normBefore),
      to: normalizeAuditValue(normAfter),
    });
  }
  return changes;
}

export async function recordAuditEvent(
  prisma: PrismaService,
  params: {
    action: string;
    actor: AuthActor;
    targetType: 'story' | 'task';
    targetId: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  if (!prisma?.auditLog || typeof prisma.auditLog.create !== 'function') {
    return;
  }
  await prisma.auditLog
    .create({
      data: {
        action: params.action,
        actorId: params.actor.id,
        actorType: params.actor.actorType,
        actorName: params.actor.name,
        targetType: params.targetType,
        targetId: params.targetId,
        details: (params.details ?? {}) as Prisma.InputJsonValue,
      },
    })
    .catch(() => undefined);
}

export function serializeAuditEntry(row: {
  id: string;
  action: string;
  actorId: string;
  actorType: string;
  actorName: string | null;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
  createdAt: Date;
}) {
  return {
    id: row.id,
    action: row.action,
    actorId: row.actorId,
    actor_id: row.actorId,
    actorType: row.actorType,
    actor_type: row.actorType,
    actorName: row.actorName,
    actor_name: row.actorName,
    targetType: row.targetType,
    target_type: row.targetType,
    targetId: row.targetId,
    target_id: row.targetId,
    details: row.details ?? {},
    createdAt: row.createdAt,
    created_at: row.createdAt,
  };
}
