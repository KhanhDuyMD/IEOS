import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { mockSkills, type MockSkill } from '@ielts/shared';
import { z } from 'zod';
import { config } from './config';

const sessionIdSchema = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid Mock session ID.');
export const mockTimingSkillSchema = z.enum(mockSkills);

export class MockTimingServiceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'MockTimingServiceError';
  }
}

export type MockTimingSectionAggregate = {
  entries: number;
  completed: number;
  open: number;
  durationMs: number;
  averageDurationMs: number | null;
};

export type MockTimingAggregates = {
  sessionId: string;
  totalDurationMs: number;
  sections: Record<MockSkill, MockTimingSectionAggregate>;
};

type TimingAggregateRow = {
  skill: string;
  entries: number | bigint;
  completed: number | bigint;
  open: number | bigint;
  durationMs: number | bigint | null;
};

function parseSessionId(sessionId: string): string {
  const parsed = sessionIdSchema.safeParse(sessionId);
  if (!parsed.success) throw new MockTimingServiceError(400, 'INVALID_SESSION_ID', 'Mock session ID is invalid.');
  return parsed.data;
}

function parseTarget(sessionId: string, skill: MockSkill): { sessionId: string; skill: MockSkill } {
  const parsedSkill = mockTimingSkillSchema.safeParse(skill);
  if (!parsedSkill.success) throw new MockTimingServiceError(400, 'INVALID_MOCK_SKILL', 'Mock skill is invalid.');
  return { sessionId: parseSessionId(sessionId), skill: parsedSkill.data };
}

async function requireMockSession(prisma: PrismaClient, sessionId: string): Promise<void> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "StudySession"
    WHERE "id" = ${sessionId}
      AND "learnerId" = ${config.learnerId}
      AND "mode" = 'MOCK'
    LIMIT 1
  `);
  if (!rows[0]) throw new MockTimingServiceError(404, 'MOCK_SESSION_NOT_FOUND', 'Mock session not found.');
}

function integer(value: number | bigint | null): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
}

function emptyAggregate(): MockTimingSectionAggregate {
  return { entries: 0, completed: 0, open: 0, durationMs: 0, averageDurationMs: null };
}

export async function getMockTimingAggregates(prisma: PrismaClient, rawSessionId: string): Promise<MockTimingAggregates> {
  const sessionId = parseSessionId(rawSessionId);
  await requireMockSession(prisma, sessionId);
  const rows = await prisma.$queryRaw<TimingAggregateRow[]>(Prisma.sql`
    SELECT
      "skill",
      COUNT(*) AS "entries",
      SUM(CASE WHEN "exitedAt" IS NOT NULL THEN 1 ELSE 0 END) AS "completed",
      SUM(CASE WHEN "exitedAt" IS NULL THEN 1 ELSE 0 END) AS "open",
      COALESCE(SUM(CASE WHEN "durationMs" IS NOT NULL THEN "durationMs" ELSE 0 END), 0) AS "durationMs"
    FROM "MockSectionTiming"
    WHERE "sessionId" = ${sessionId}
    GROUP BY "skill"
    ORDER BY "skill"
  `);
  const sections = Object.fromEntries(mockSkills.map((skill) => [skill, emptyAggregate()])) as Record<MockSkill, MockTimingSectionAggregate>;
  for (const row of rows) {
    const parsedSkill = mockTimingSkillSchema.safeParse(row.skill);
    if (!parsedSkill.success) continue;
    const completed = integer(row.completed);
    const durationMs = integer(row.durationMs);
    sections[parsedSkill.data] = {
      entries: integer(row.entries),
      completed,
      open: integer(row.open),
      durationMs,
      averageDurationMs: completed ? Math.round(durationMs / completed) : null,
    };
  }
  return {
    sessionId,
    totalDurationMs: mockSkills.reduce((total, skill) => total + sections[skill].durationMs, 0),
    sections,
  };
}

export async function enterMockSection(prisma: PrismaClient, rawSessionId: string, rawSkill: MockSkill): Promise<MockTimingAggregates> {
  const { sessionId, skill } = parseTarget(rawSessionId, rawSkill);
  const enteredAt = new Date().toISOString();
  const inserted = await prisma.$executeRaw(Prisma.sql`
    INSERT INTO "MockSectionTiming" ("id", "sessionId", "skill", "enteredAt")
    SELECT ${randomUUID()}, "id", ${skill}, ${enteredAt}
    FROM "StudySession"
    WHERE "id" = ${sessionId}
      AND "learnerId" = ${config.learnerId}
      AND "mode" = 'MOCK'
      AND "status" = 'ACTIVE'
  `);
  if (inserted !== 1) throw new MockTimingServiceError(409, 'MOCK_SESSION_NOT_ACTIVE', 'Mock session is not active.');
  return getMockTimingAggregates(prisma, sessionId);
}

export async function exitMockSection(prisma: PrismaClient, rawSessionId: string, rawSkill: MockSkill): Promise<MockTimingAggregates> {
  const { sessionId, skill } = parseTarget(rawSessionId, rawSkill);
  await requireMockSession(prisma, sessionId);
  const exitedAt = new Date().toISOString();
  const updated = await prisma.$executeRaw(Prisma.sql`
    UPDATE "MockSectionTiming"
    SET
      "exitedAt" = ${exitedAt},
      "durationMs" = CAST(MAX(0, ROUND((julianday(${exitedAt}) - julianday("enteredAt")) * 86400000)) AS INTEGER)
    WHERE "id" = (
      SELECT "id"
      FROM "MockSectionTiming"
      WHERE "sessionId" = ${sessionId}
        AND "skill" = ${skill}
        AND "exitedAt" IS NULL
      ORDER BY "enteredAt" DESC, "id" DESC
      LIMIT 1
    )
      AND "exitedAt" IS NULL
  `);
  if (updated !== 1) throw new MockTimingServiceError(409, 'MOCK_SECTION_NOT_OPEN', 'Mock section has no open timing.');
  return getMockTimingAggregates(prisma, sessionId);
}
