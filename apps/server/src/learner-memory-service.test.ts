import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryItem, deleteMemoryItem, getMemoryItem, listMemoryItems, searchMemoryItems, updateMemoryItem } from './learner-memory-service';

const row = {
  id: 'memory-1',
  learnerId: 'learner-1',
  kind: 'LEARNER_FACT' as const,
  content: 'Learner prefers morning practice.',
  metadataJson: '{}',
  embeddingRef: null,
  active: true,
  createdAt: new Date('2026-09-19T00:00:00.000Z'),
  updatedAt: new Date('2026-09-19T00:00:00.000Z'),
};

function prismaFixture() {
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    memoryItem: {
      create: vi.fn().mockResolvedValue(row),
      findFirst: vi.fn().mockResolvedValue(row),
      findMany: vi.fn().mockResolvedValue([row]),
      update: vi.fn().mockResolvedValue({ ...row, content: 'Updated memory.' }),
      delete: vi.fn().mockResolvedValue(row),
    },
  };
}

describe('learner memory service', () => {
  it('creates validated memory without embedding work', async () => {
    const prisma = prismaFixture();
    await createMemoryItem(prisma as never, { learnerId: 'learner-1', kind: 'LEARNER_FACT', content: 'Learner prefers morning practice.', metadata: { source: 'user' } });

    expect(prisma.memoryItem.create).toHaveBeenCalledWith({
      data: {
        learnerId: 'learner-1',
        kind: 'LEARNER_FACT',
        content: 'Learner prefers morning practice.',
        metadataJson: '{"source":"user"}',
        active: true,
      },
    });
    expect(prisma.memoryItem).not.toHaveProperty('embedding');
  });

  it('scopes list and lexical search by learner and active state', async () => {
    const prisma = prismaFixture();
    await listMemoryItems(prisma as never, { learnerId: 'learner-1', kind: 'STRATEGY', active: true, limit: 10 });
    expect(prisma.memoryItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'learner-1', kind: 'STRATEGY', active: true },
      take: 10,
    }));

    await searchMemoryItems(prisma as never, { learnerId: 'learner-1', query: 'morning practice', active: true });
    expect(prisma.memoryItem.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ learnerId: 'learner-1', active: true, OR: [{ content: { contains: 'morning' } }, { content: { contains: 'practice' } }] }),
    }));
  });

  it('records parameterized lexical recall telemetry', async () => {
    const prisma = prismaFixture();
    await searchMemoryItems(prisma as never, { learnerId: 'learner-1', query: 'Morning practice', active: true });

    const query = prisma.$executeRaw.mock.calls[0]?.[0] as { strings: readonly string[]; values: readonly unknown[] };
    expect(query.strings.join('?')).toContain('INSERT INTO "MemoryRecallEvent"');
    expect(query.values).toEqual(expect.arrayContaining([
      'learner-1',
      createHash('sha256').update('morning practice').digest('hex'),
      'learner-memory-lexical',
      1,
      false,
    ]));
  });

  it('keeps search successful when recall telemetry table is absent', async () => {
    const prisma = prismaFixture();
    prisma.$executeRaw.mockRejectedValue(new Error('no such table: MemoryRecallEvent'));

    await expect(searchMemoryItems(prisma as never, { learnerId: 'learner-1', query: 'morning' })).resolves.toEqual([row]);
  });

  it('prevents cross-learner reads, updates, and deletes', async () => {
    const prisma = prismaFixture();
    prisma.memoryItem.findFirst.mockResolvedValue(null);

    await expect(getMemoryItem(prisma as never, { learnerId: 'learner-2', id: 'memory-1' })).rejects.toThrow('Memory item not found');
    await expect(updateMemoryItem(prisma as never, { learnerId: 'learner-2', id: 'memory-1', content: 'No access.' })).rejects.toThrow('Memory item not found');
    await expect(deleteMemoryItem(prisma as never, { learnerId: 'learner-2', id: 'memory-1' })).rejects.toThrow('Memory item not found');
    expect(prisma.memoryItem.update).not.toHaveBeenCalled();
    expect(prisma.memoryItem.delete).not.toHaveBeenCalled();
  });

  it('validates input before touching Prisma and updates scoped rows', async () => {
    const prisma = prismaFixture();
    await expect(createMemoryItem(prisma as never, { learnerId: '', kind: 'LEARNER_FACT', content: 'x' })).rejects.toThrow();
    expect(prisma.memoryItem.create).not.toHaveBeenCalled();

    await updateMemoryItem(prisma as never, { learnerId: 'learner-1', id: 'memory-1', active: false });
    expect(prisma.memoryItem.update).toHaveBeenCalledWith({ where: { id: 'memory-1' }, data: { active: false } });

    await deleteMemoryItem(prisma as never, { learnerId: 'learner-1', id: 'memory-1' });
    expect(prisma.memoryItem.delete).toHaveBeenCalledWith({ where: { id: 'memory-1' } });
  });
});
