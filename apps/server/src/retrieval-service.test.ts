import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { expandIeltsConcepts, searchTutorContext } from './retrieval-service';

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

  it('expands Vietnamese and bilingual IELTS concepts with NFD diacritic normalization', () => {
    expect(expandIeltsConcepts('Cách tránh lặp từ trong bài viết')).toEqual(['lexical cohesion referencing synonym']);
    expect(expandIeltsConcepts('luyen dao ngu va cau dieu kien')).toEqual([
      'inversion negative adverbials',
      'conditional mixed inversion',
    ]);
    expect(expandIeltsConcepts('Phân biệt True False Not Given và bẫy YNNG')).toEqual([
      'true false not given yes no qualifier',
      'distractor contrast trap',
    ]);
    expect(expandIeltsConcepts('unknown unrelated phrase')).toEqual([]);
  });

  it('fuses raw and expanded FTS5 results via RRF and handles empty expanded matches gracefully', async () => {
    const bodyA = 'Inversion negative adverbials for band 8';
    const bodyB = 'Dao ngu co ban';
    const queries: string[] = [];
    const chunks = [
      {
        id: 'chunk-a',
        ftsRowid: 11,
        originKind: 'LESSON',
        originId: 'lesson-a',
        textPath: null,
        charStart: 0,
        charEnd: bodyA.length,
        textHash: createHash('sha256').update(bodyA).digest('hex'),
        locator: 'sec-1',
        contentSource: { title: 'Advanced Grammar', sourcePath: null },
      },
      {
        id: 'chunk-b',
        ftsRowid: 12,
        originKind: 'LESSON',
        originId: 'lesson-b',
        textPath: null,
        charStart: 0,
        charEnd: bodyB.length,
        textHash: createHash('sha256').update(bodyB).digest('hex'),
        locator: 'sec-2',
        contentSource: { title: 'Basic Grammar', sourcePath: null },
      },
    ];
    let callIndex = 0;
    const prisma = {
      $queryRaw: async (query: { values: readonly unknown[] }) => {
        queries.push(String(query.values[0] ?? ''));
        callIndex += 1;
        if (callIndex === 1) return [{ rowid: 12, rank: -1.5 }, { rowid: 11, rank: -0.5 }];
        return [{ rowid: 11, rank: -2.0 }];
      },
      $executeRaw: async () => 1,
      contentChunk: { findMany: async () => chunks },
      lesson: {
        findUnique: async ({ where }: { where: { id: string } }) => (
          where.id === 'lesson-a' ? { bodyMarkdown: bodyA } : { bodyMarkdown: bodyB }
        ),
      },
    };

    const citations = await searchTutorContext(prisma as never, 'đảo ngữ', 'GRAMMAR', 5);
    expect(queries).toHaveLength(2);
    expect(queries[1]).toContain('inversion*');
    // chunk-a (rowid 11) appears in both lists: 1/62 + 1/61 > 1/61 (rowid 12)
    expect(citations.map((c) => c.chunkId)).toEqual(['chunk-a', 'chunk-b']);
  });
});
