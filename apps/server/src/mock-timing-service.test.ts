import { describe, expect, it } from 'vitest';
import { enterMockSection, exitMockSection, getMockTimingAggregates } from './mock-timing-service';

type SqlQuery = { strings: readonly string[] };

function fakePrisma(rows: unknown[] = [{ skill: 'LISTENING', entries: 1, completed: 1, open: 0, durationMs: 1250 }]) {
  const queries: string[] = [];
  return {
    queries,
    prisma: {
      $executeRaw: async (query: SqlQuery) => {
        queries.push(query.strings.join('?'));
        return 1;
      },
      $queryRaw: async (query: SqlQuery) => {
        const sql = query.strings.join('?');
        queries.push(sql);
        return sql.includes('COUNT(*)') ? rows : [{ id: 'mock-session' }];
      },
    } as never,
  };
}

describe('mock section timing', () => {
  it('persists server enter/exit timestamps and computes duration in SQL', async () => {
    const { prisma, queries } = fakePrisma();

    const entered = await enterMockSection(prisma, 'mock-session', 'LISTENING');
    const exited = await exitMockSection(prisma, 'mock-session', 'LISTENING');

    expect(entered.totalDurationMs).toBe(1250);
    expect(exited.sections.LISTENING).toMatchObject({ entries: 1, completed: 1, open: 0, durationMs: 1250, averageDurationMs: 1250 });
    expect(queries.some((sql) => sql.includes('INSERT INTO "MockSectionTiming"'))).toBe(true);
    expect(queries.some((sql) => sql.includes('julianday') && sql.includes('"durationMs"'))).toBe(true);
    expect(queries.every((sql) => !sql.includes('mock-session') && !sql.includes('LISTENING'))).toBe(true);
  });

  it('returns zero-filled aggregates and ignores unsupported stored skills', async () => {
    const { prisma } = fakePrisma([
      { skill: 'LISTENING', entries: 2, completed: 1, open: 1, durationMs: 900 },
      { skill: 'GRAMMAR', entries: 4, completed: 4, open: 0, durationMs: 4000 },
    ]);

    const result = await getMockTimingAggregates(prisma, 'mock-session');

    expect(result).toEqual({
      sessionId: 'mock-session',
      totalDurationMs: 900,
      sections: {
        LISTENING: { entries: 2, completed: 1, open: 1, durationMs: 900, averageDurationMs: 900 },
        READING: { entries: 0, completed: 0, open: 0, durationMs: 0, averageDurationMs: null },
        WRITING: { entries: 0, completed: 0, open: 0, durationMs: 0, averageDurationMs: null },
        SPEAKING: { entries: 0, completed: 0, open: 0, durationMs: 0, averageDurationMs: null },
      },
    });
  });

  it('rejects invalid session IDs before touching the database', async () => {
    const { prisma, queries } = fakePrisma();

    await expect(enterMockSection(prisma, '../other-db', 'LISTENING')).rejects.toMatchObject({ code: 'INVALID_SESSION_ID', status: 400 });
    expect(queries).toEqual([]);
  });
});
