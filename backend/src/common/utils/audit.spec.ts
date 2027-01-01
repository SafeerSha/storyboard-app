import { describe, expect, it, vi } from 'vitest';
import { diffFieldChanges, recordAuditEvent, serializeAuditEntry } from './audit.js';

describe('audit utils', () => {
  it('computes field diffs and ignores unchanged or empty-equivalent fields', () => {
    const before = {
      title: 'Old title',
      description: '',
      status: 'todo',
      priority: 'medium',
      acceptanceCriteria: ['a', 'b'],
    };
    const after = {
      title: 'New title',
      description: null,
      status: 'in_progress',
      priority: 'medium',
      acceptanceCriteria: ['a', 'b', 'c'],
    };

    const changes = diffFieldChanges(before, after, [
      { key: 'title', label: 'Title' },
      { key: 'description', label: 'Description' },
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'acceptanceCriteria', label: 'Acceptance Criteria' },
    ]);

    expect(changes).toEqual([
      { field: 'title', label: 'Title', from: 'Old title', to: 'New title' },
      { field: 'status', label: 'Status', from: 'todo', to: 'in_progress' },
      {
        field: 'acceptanceCriteria',
        label: 'Acceptance Criteria',
        from: ['a', 'b'],
        to: ['a', 'b', 'c'],
      },
    ]);
  });

  it('truncates long text fields safely', () => {
    const longText = 'x'.repeat(300);
    const changes = diffFieldChanges(
      { description: 'short' },
      { description: longText },
      [{ key: 'description', label: 'Description' }],
    );
    expect(String(changes[0].to).length).toBeLessThan(200);
    expect(String(changes[0].to).endsWith('…')).toBe(true);
  });

  it('writes audit entries best-effort without throwing on db error', async () => {
    const prisma = {
      auditLog: {
        create: vi.fn().mockRejectedValueOnce(new Error('db down')),
      },
    } as any;
    await expect(
      recordAuditEvent(prisma, {
        action: 'task.updated',
        actor: {
          id: 'u1',
          actorType: 'freelancer',
          name: 'Safeer',
          email: 's@example.com',
          role: 'freelancer',
        },
        targetType: 'task',
        targetId: 't1',
        details: { changes: [] },
      }),
    ).resolves.toBeUndefined();
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('serializes audit entries in both camelCase and snake_case', () => {
    const now = new Date();
    const out = serializeAuditEntry({
      id: 'a1',
      action: 'story.updated',
      actorId: 'u1',
      actorType: 'freelancer',
      actorName: 'Safeer',
      targetType: 'story',
      targetId: 's1',
      details: { changes: [] },
      createdAt: now,
    });
    expect(out.actor_name).toBe('Safeer');
    expect(out.actorName).toBe('Safeer');
    expect(out.target_type).toBe('story');
    expect(out.created_at).toBe(now);
  });
});
