import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { searchTutorContext } from './retrieval-service';

describe('RAG retrieval', () => {
  it('filters skill before limit and rehydrates the matching chunk range', async () => {
    const body = 'prefix TARGETED guidance suffix';
    const charStart = body.indexOf('TARGETED');
    const charEnd = charStart + 'TARGETED guidance'.length;
    const queries: Array<{ strings: readonly string[] }> = [];
    const telemetry: Array<{ strings: readonly string[]; values: readonly unknown[] }> = [];
    const chunk = {
      id: 'lesson-chunk-1',
      ftsRowid: 7,
      originKind: 'LESSON',
      originId: 'lesson-1',
      textPath: null,
      charStart,
      charEnd,
      textHash: createHash('sha256').update(body.slice(charStart, charEnd)).digest('hex'),
      locator: null,
      contentSource: { title: 'Lesson', sourcePath: null },
    };
    const prisma = {
      $queryRaw: async (query: { strings: readonly string[] }) => {
        queries.push(query);
        return [{ rowid: 7, rank: -1 }];
      },
      $executeRaw: async (query: { strings: readonly string[]; values: readonly unknown[] }) => {
        telemetry.push(query);
        return 1;
      },
      contentChunk: { findMany: async () => [chunk] },
      lesson: { findUnique: async () => ({ bodyMarkdown: body }) },
    };

    const citations = await searchTutorContext(prisma as never, 'targeted', 'GRAMMAR');
    const sql = queries[0]!.strings.join('?');
    const skillFilter = sql.indexOf('AND ("ContentChunk"."skill" = ');

    expect(skillFilter).toBeGreaterThanOrEqual(0);
    expect(skillFilter).toBeLessThan(sql.indexOf('LIMIT'));
    expect(citations[0]?.quote).toBe('TARGETED guidance');
    expect(telemetry[0]?.strings.join('?')).toContain('INSERT INTO "MemoryRecallEvent"');
    expect(telemetry[0]?.values).toEqual(expect.arrayContaining(['local-learner', 'content-fts', 1, false]));
  });

  it('records a miss when lexical retrieval has no candidates', async () => {
    const telemetry: Array<{ strings: readonly string[]; values: readonly unknown[] }> = [];
    const prisma = {
      $queryRaw: async () => [],
      $executeRaw: async (query: { strings: readonly string[]; values: readonly unknown[] }) => {
        telemetry.push(query);
        return 1;
      },
      contentChunk: { findMany: async () => [] },
      lesson: { findUnique: async () => null },
    };

    await expect(searchTutorContext(prisma as never, 'unknown phrase', 'GRAMMAR')).resolves.toEqual([]);
    expect(telemetry[0]?.values).toEqual(expect.arrayContaining(['local-learner', 'content-fts', 0, true]));
  });

  it('fails when rehydrated source no longer matches the stored hash', async () => {
    const body = 'prefix TARGETED guidance suffix';
    const charStart = body.indexOf('TARGETED');
    const charEnd = charStart + 'TARGETED guidance'.length;
    const prisma = {
      $queryRaw: async () => [{ rowid: 7, rank: -1 }],
      contentChunk: {
        findMany: async () => [{
          id: 'lesson-chunk-1',
          ftsRowid: 7,
          originKind: 'LESSON',
          originId: 'lesson-1',
          textPath: null,
          charStart,
          charEnd,
          textHash: '0'.repeat(64),
          locator: null,
          contentSource: { title: 'Lesson', sourcePath: null },
        }],
      },
      lesson: { findUnique: async () => ({ bodyMarkdown: body }) },
    };

    await expect(searchTutorContext(prisma as never, 'targeted', 'GRAMMAR')).rejects.toThrow('Stale citation source');
  });

  it('fails when rehydrated origin source is missing', async () => {
    const body = 'prefix TARGETED guidance suffix';
    const charStart = body.indexOf('TARGETED');
    const charEnd = charStart + 'TARGETED guidance'.length;
    const prisma = {
      $queryRaw: async () => [{ rowid: 7, rank: -1 }],
      contentChunk: {
        findMany: async () => [{
          id: 'lesson-chunk-1',
          ftsRowid: 7,
          originKind: 'LESSON',
          originId: 'lesson-1',
          textPath: null,
          charStart,
          charEnd,
          textHash: createHash('sha256').update(body.slice(charStart, charEnd)).digest('hex'),
          locator: null,
          contentSource: { title: 'Lesson', sourcePath: null },
        }],
      },
      lesson: { findUnique: async () => null },
    };

    await expect(searchTutorContext(prisma as never, 'targeted', 'GRAMMAR')).rejects.toThrow('Missing citation source');
  });
});
