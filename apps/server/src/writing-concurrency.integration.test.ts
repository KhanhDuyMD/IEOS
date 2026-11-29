import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createProvider: vi.fn(), structured: vi.fn() }));

vi.mock('@ielts/ai-core', () => ({ createProvider: mocks.createProvider }));
vi.mock('./planner-service', () => ({ refreshStudyPlan: vi.fn().mockResolvedValue({ id: 'test-plan' }) }));

import { completeWritingSubmission } from './assessment-service';
import { saveWritingDraft } from './repositories';

const roots: string[] = [];
const projectRoot = resolve(__dirname, '../../..');
const assessment = {
  overallBand: 6,
  taskResponse: 6,
  coherenceCohesion: 6,
  lexicalResource: 6,
  grammaticalRangeAccuracy: 6,
  confidence: 0.8,
  strengths: [],
  priorityProblems: [],
  evidence: [],
  recommendedFocus: [],
};

function createDatabase() {
  const root = mkdtempSync(join(tmpdir(), 'ieos-writing-concurrency-'));
  roots.push(root);
  const databasePath = join(root, 'writing.db');
  const datasourceUrl = pathToFileURL(databasePath).href.replace(/^file:\/\/\/(?=[A-Za-z]:\/)/, 'file:');
  const schemaPath = join(root, 'schema.prisma');
  const sourceSchema = readFileSync(join(projectRoot, 'prisma', 'schema.prisma'), 'utf8');
  const isolatedSchema = sourceSchema.replace(/url\s*=\s*(?:"[^"]+"|env\("DATABASE_URL"\))/, `url = "${datasourceUrl}"`);
  if (isolatedSchema === sourceSchema) throw new Error('Could not isolate Prisma test database');
  writeFileSync(schemaPath, isolatedSchema);
  const schemaSql = execFileSync(process.execPath, [
    require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', schemaPath, '--script',
  ], { cwd: projectRoot, encoding: 'utf8' });
  const database = new DatabaseSync(databasePath);
  try {
    database.exec(schemaSql);
  } finally {
    database.close();
  }
  const clients = [new PrismaClient({ datasourceUrl }), new PrismaClient({ datasourceUrl })];
  return { root, datasourceUrl, clients };
}

async function expectIsolatedDatabase(prisma: PrismaClient, root: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ name: string; file: string }>>('PRAGMA database_list');
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    if (!row.file) continue;
    const pathFromRoot = relative(resolve(root), resolve(row.file));
    expect(pathFromRoot === '' || (!pathFromRoot.startsWith('..') && !pathFromRoot.includes(':'))).toBe(true);
  }
}

async function seedWriting(prisma: PrismaClient, status: 'WAITING_FOR_USER' | 'COMPLETED' = 'WAITING_FOR_USER') {
  await prisma.learnerProfile.create({ data: { id: 'local-learner', displayName: 'Concurrency fixture' } });
  await prisma.skillState.create({ data: { learnerId: 'local-learner', skill: 'WRITING' } });
  await prisma.exercise.create({
    data: { id: 'writing-exercise', skill: 'WRITING', exerciseType: 'TASK_2', title: 'Task 2', promptMarkdown: 'Discuss the topic.' },
  });
  await prisma.studySession.create({
    data: {
      id: 'writing-session', learnerId: 'local-learner', skill: 'WRITING', mode: 'PRACTICE', goal: 'Practice Task 2',
      status, startedAt: new Date(), metadataJson: JSON.stringify({ exerciseId: 'writing-exercise' }),
    },
  });
}

afterEach(async () => {
  mocks.structured.mockReset();
  mocks.createProvider.mockReset();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('Writing SQLite concurrency', () => {
  it('allows one revision CAS winner across two Prisma clients', async () => {
    const fixture = createDatabase();
    const [first, second] = fixture.clients;
    try {
      await Promise.all([first!.$connect(), second!.$connect()]);
      await Promise.all([expectIsolatedDatabase(first!, fixture.root), expectIsolatedDatabase(second!, fixture.root)]);
      await seedWriting(first!);
      await first!.writingSubmission.create({
        data: { sessionId: 'writing-session', taskType: 'TASK_2', prompt: 'Discuss the topic.', response: 'Saved draft.', wordCount: 2, revision: 1 },
      });

      const saves = await Promise.allSettled([
        saveWritingDraft(first! as never, { sessionId: 'writing-session', draftNumber: 1, response: 'First tab.', expectedRevision: 1 }),
        saveWritingDraft(second! as never, { sessionId: 'writing-session', draftNumber: 1, response: 'Second tab.', expectedRevision: 1 }),
      ]);

      expect(saves.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(saves.filter((result) => result.status === 'rejected')).toHaveLength(1);
      const loser = saves.find((result) => result.status === 'rejected');
      expect(loser).toMatchObject({ reason: { status: 409, code: 'WRITING_DRAFT_STALE_REVISION' } });
      const saved = await first!.writingSubmission.findUniqueOrThrow({ where: { sessionId_draftNumber: { sessionId: 'writing-session', draftNumber: 1 } } });
      expect(saved.revision).toBe(2);
      expect(['First tab.', 'Second tab.']).toContain(saved.response);
    } finally {
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    }
  }, 30_000);

  it('gives one concurrent submit a claim and keeps its success from a losing request', async () => {
    const fixture = createDatabase();
    const [first, second] = fixture.clients;
    let release!: (value: typeof assessment) => void;
    let submissions: Promise<{ status: 'fulfilled'; value: unknown } | { status: 'rejected'; reason: unknown }>[] = [];
    try {
      await Promise.all([first!.$connect(), second!.$connect()]);
      await Promise.all([expectIsolatedDatabase(first!, fixture.root), expectIsolatedDatabase(second!, fixture.root)]);
      await seedWriting(first!);
      await first!.writingSubmission.create({
        data: { sessionId: 'writing-session', taskType: 'TASK_2', prompt: 'Discuss the topic.', response: 'People is affected by pollution.', wordCount: 5, revision: 3 },
      });
      mocks.createProvider.mockReturnValue({ type: 'MOCK', model: 'writing-test', structured: mocks.structured });
      mocks.structured.mockImplementation(() => new Promise((resolveAssessment) => { release = resolveAssessment; }));

      submissions = [
        completeWritingSubmission(first! as never, 'writing-session', 'People is affected by pollution.', 1, 3)
          .then((value) => ({ status: 'fulfilled' as const, value }), (reason: unknown) => ({ status: 'rejected' as const, reason })),
        completeWritingSubmission(second! as never, 'writing-session', 'People is affected by pollution.', 1, 3)
          .then((value) => ({ status: 'fulfilled' as const, value }), (reason: unknown) => ({ status: 'rejected' as const, reason })),
      ];
      await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
      await vi.waitFor(async () => {
        const row = await second!.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } });
        expect(row.status).toBe('ASSESSING');
        expect(JSON.parse(row.metadataJson)).toHaveProperty('writingAssessmentLease.token');
        const lease = (JSON.parse(row.metadataJson) as { writingAssessmentLease: { expiresAt: string } }).writingAssessmentLease;
        expect(Date.parse(lease.expiresAt) - Date.now()).toBeGreaterThan(60_000);
        expect(Date.parse(lease.expiresAt) - Date.now()).toBeLessThanOrEqual(90_000);
      });
      release(assessment);
      const results = await Promise.all(submissions);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      const loser = results.find((result) => result.status === 'rejected');
      expect(loser).toMatchObject({ reason: { status: 409, code: 'WRITING_ASSESSMENT_IN_PROGRESS' } });
      expect(mocks.structured).toHaveBeenCalledOnce();
      expect(await first!.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } })).toMatchObject({ status: 'COMPLETED' });
      expect(await first!.attempt.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
      expect(await first!.assessment.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
      expect(await first!.skillAssessmentHistory.count({ where: { learnerId: 'local-learner', skill: 'WRITING' } })).toBe(1);
      const errorCount = await first!.errorEvent.count({ where: { sessionId: 'writing-session' } });
      const replay = await Promise.allSettled([
        completeWritingSubmission(first! as never, 'writing-session', 'People is affected by pollution.', 1, 3),
      ]);
      expect(replay[0]?.status).toBe('rejected');
      expect(mocks.structured).toHaveBeenCalledOnce();
      expect(await first!.assessment.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
      expect(await first!.skillAssessmentHistory.count({ where: { learnerId: 'local-learner', skill: 'WRITING' } })).toBe(1);
      expect(await first!.errorEvent.count({ where: { sessionId: 'writing-session' } })).toBe(errorCount);
    } finally {
      if (release) release(assessment);
      await Promise.all(submissions);
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    }
  }, 30_000);
});
