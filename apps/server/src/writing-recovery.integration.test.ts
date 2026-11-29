import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createProvider: vi.fn(), structured: vi.fn() }));

vi.mock('@ielts/ai-core', () => ({ createProvider: mocks.createProvider }));
vi.mock('./planner-service', () => ({ refreshStudyPlan: vi.fn().mockResolvedValue({ id: 'test-plan' }) }));

import { completeWritingSubmission } from './assessment-service';
import * as repositories from './repositories';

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
  const root = mkdtempSync(join(tmpdir(), 'ieos-writing-recovery-'));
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
  return { root, clients: [new PrismaClient({ datasourceUrl }), new PrismaClient({ datasourceUrl })] as const };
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

async function seedWriting(prisma: PrismaClient, status: 'FAILED' | 'ASSESSING', metadataJson: string) {
  await prisma.learnerProfile.create({ data: { id: 'local-learner', displayName: 'Recovery fixture' } });
  await prisma.skillState.create({ data: { learnerId: 'local-learner', skill: 'WRITING' } });
  await prisma.exercise.create({
    data: { id: 'writing-exercise', skill: 'WRITING', exerciseType: 'TASK_2', title: 'Task 2', promptMarkdown: 'Discuss the topic.' },
  });
  await prisma.studySession.create({
    data: {
      id: 'writing-session', learnerId: 'local-learner', skill: 'WRITING', mode: 'PRACTICE', goal: 'Practice Task 2',
      status, startedAt: new Date(), metadataJson,
    },
  });
  await prisma.writingSubmission.create({
    data: { sessionId: 'writing-session', taskType: 'TASK_2', prompt: 'Discuss the topic.', response: 'People is affected by pollution.', wordCount: 5, revision: 7 },
  });
  await prisma.attempt.create({
    data: { sessionId: 'writing-session', exerciseId: 'writing-exercise', answerText: 'People is affected by pollution.', submittedAt: new Date(), draftNumber: 1, metadataJson: JSON.stringify({ writingRevision: 7 }) },
  });
}

describe('Writing assessment recovery SQLite integration', () => {
  it('retries an expired assessment on request without another startup recovery', async () => {
    const fixture = createDatabase();
    const [worker] = fixture.clients;
    try {
      mocks.structured.mockReset().mockResolvedValue(assessment);
      mocks.createProvider.mockReset().mockReturnValue({ type: 'MOCK', model: 'writing-test', structured: mocks.structured });
      await worker.$connect();
      await expectIsolatedDatabase(worker, fixture.root);
      await seedWriting(worker, 'ASSESSING', JSON.stringify({ exerciseId: 'writing-exercise', writingAssessmentLease: { token: 'expired-token', expiresAt: '2026-01-01T00:00:00.000Z' } }));

      await expect(completeWritingSubmission(worker as never, 'writing-session', 'People is affected by pollution.', 1, 7))
        .resolves.toMatchObject({ sessionId: 'writing-session' });

      expect(mocks.structured).toHaveBeenCalledOnce();
      expect(await worker.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } })).toMatchObject({ status: 'COMPLETED' });
    } finally {
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 30_000);

  it('keeps an assessment claim unavailable while its lease is active', async () => {
    const fixture = createDatabase();
    const [worker] = fixture.clients;
    try {
      mocks.structured.mockReset();
      mocks.createProvider.mockReset();
      await worker.$connect();
      await expectIsolatedDatabase(worker, fixture.root);
      await seedWriting(worker, 'ASSESSING', JSON.stringify({ exerciseId: 'writing-exercise', writingAssessmentLease: { token: 'active-token', expiresAt: new Date(Date.now() + 60_000).toISOString() } }));

      await expect(completeWritingSubmission(worker as never, 'writing-session', 'People is affected by pollution.', 1, 7))
        .rejects.toMatchObject({ status: 409, code: 'WRITING_ASSESSMENT_IN_PROGRESS' });

      expect(mocks.structured).not.toHaveBeenCalled();
      expect(await worker.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } })).toMatchObject({ status: 'ASSESSING' });
    } finally {
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 30_000);

  it('allows only one of two concurrent retries to claim an assessment', async () => {
    const fixture = createDatabase();
    const [worker, contender] = fixture.clients;
    let finishAssessment!: (value: typeof assessment) => void;
    let retries: Promise<{ ok: true } | { ok: false; error: unknown }>[] = [];
    try {
      mocks.structured.mockReset().mockImplementation(() => new Promise((resolveAssessment) => { finishAssessment = resolveAssessment; }));
      mocks.createProvider.mockReset().mockReturnValue({ type: 'MOCK', model: 'writing-test', structured: mocks.structured });
      await Promise.all([worker.$connect(), contender.$connect()]);
      await Promise.all([expectIsolatedDatabase(worker, fixture.root), expectIsolatedDatabase(contender, fixture.root)]);
      await seedWriting(worker, 'FAILED', JSON.stringify({ exerciseId: 'writing-exercise' }));

      retries = [worker, contender].map((prisma) => completeWritingSubmission(prisma as never, 'writing-session', 'People is affected by pollution.', 1, 7)
        .then(() => ({ ok: true as const }), (error: unknown) => ({ ok: false as const, error })));
      await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
      const loser = await Promise.race(retries);
      expect(loser).toMatchObject({ ok: false, error: { status: 409, code: 'WRITING_ASSESSMENT_IN_PROGRESS' } });
      expect(await worker.attempt.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);

      finishAssessment(assessment);
      const results = await Promise.all(retries);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(mocks.structured).toHaveBeenCalledOnce();
      expect(await worker.assessment.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
    } finally {
      if (finishAssessment) {
        finishAssessment(assessment);
        await Promise.all(retries);
      }
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 30_000);

  it('recovers only expired leased assessments and preserves saved retry data', async () => {
    const fixture = createDatabase();
    const [worker, recovery] = fixture.clients;
    try {
      mocks.structured.mockReset();
      mocks.createProvider.mockReset();
      await Promise.all([worker.$connect(), recovery.$connect()]);
      await Promise.all([expectIsolatedDatabase(worker, fixture.root), expectIsolatedDatabase(recovery, fixture.root)]);
      const recover = (repositories as unknown as { recoverExpiredWritingAssessments?: (prisma: PrismaClient, now?: Date) => Promise<number> }).recoverExpiredWritingAssessments;
      expect(recover).toBeTypeOf('function');
      await seedWriting(worker, 'ASSESSING', JSON.stringify({ exerciseId: 'writing-exercise', writingAssessmentLease: { token: 'expired-token', expiresAt: '2026-01-01T00:00:00.000Z' } }));
      await worker.studySession.create({
        data: {
          id: 'legacy-session', learnerId: 'local-learner', skill: 'WRITING', mode: 'PRACTICE', goal: 'Legacy claim',
          status: 'ASSESSING', metadataJson: JSON.stringify({ exerciseId: 'writing-exercise' }),
        },
      });

      await expect(recover!(recovery, new Date('2026-01-02T00:00:00.000Z'))).resolves.toBe(1);

      const session = await worker.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } });
      expect(session.status).toBe('FAILED');
      expect(JSON.parse(session.metadataJson)).not.toHaveProperty('writingAssessmentLease');
      expect(await worker.studySession.findUniqueOrThrow({ where: { id: 'legacy-session' } })).toMatchObject({ status: 'ASSESSING' });
      expect(await worker.writingSubmission.findUniqueOrThrow({ where: { sessionId_draftNumber: { sessionId: 'writing-session', draftNumber: 1 } } }))
        .toMatchObject({ response: 'People is affected by pollution.', revision: 7 });
      expect(await worker.attempt.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
      expect(mocks.structured).not.toHaveBeenCalled();
    } finally {
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 30_000);

  it('fences a stale provider callback when request-time recovery lets a newer retry win', async () => {
    const fixture = createDatabase();
    const [worker, recovery] = fixture.clients;
    let finishOld!: (value: typeof assessment) => void;
    let oldRun: Promise<unknown> | undefined;
    try {
      mocks.structured.mockReset();
      mocks.createProvider.mockReset();
      await Promise.all([worker.$connect(), recovery.$connect()]);
      await Promise.all([expectIsolatedDatabase(worker, fixture.root), expectIsolatedDatabase(recovery, fixture.root)]);
      await seedWriting(worker, 'FAILED', JSON.stringify({ exerciseId: 'writing-exercise' }));
      mocks.createProvider.mockReturnValue({ type: 'MOCK', model: 'writing-test', structured: mocks.structured });
      mocks.structured
        .mockImplementationOnce(() => new Promise((resolveAssessment) => { finishOld = resolveAssessment; }))
        .mockResolvedValueOnce(assessment);

      oldRun = completeWritingSubmission(worker as never, 'writing-session', 'People is affected by pollution.', 1, 7)
        .then((value) => ({ status: 'fulfilled' as const, value }), (reason: unknown) => ({ status: 'rejected' as const, reason }));
      await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
      const claimed = await recovery.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } });
      const metadata = JSON.parse(claimed.metadataJson) as { writingAssessmentLease?: { expiresAt: string } };
      expect(claimed.status).toBe('ASSESSING');
      expect(metadata.writingAssessmentLease).toBeDefined();
      await recovery.studySession.update({
        where: { id: 'writing-session' },
        data: { metadataJson: JSON.stringify({ ...metadata, writingAssessmentLease: { ...metadata.writingAssessmentLease, expiresAt: '2026-01-01T00:00:00.000Z' } }) },
      });
      await expect(completeWritingSubmission(recovery as never, 'writing-session', 'People is affected by pollution.', 1, 7)).resolves.toMatchObject({ sessionId: 'writing-session' });
      finishOld(assessment);
      await expect(oldRun).resolves.toMatchObject({ status: 'rejected' });

      expect(mocks.structured).toHaveBeenCalledTimes(2);
      expect(await worker.studySession.findUniqueOrThrow({ where: { id: 'writing-session' } })).toMatchObject({ status: 'COMPLETED' });
      expect(await worker.writingSubmission.findUniqueOrThrow({ where: { sessionId_draftNumber: { sessionId: 'writing-session', draftNumber: 1 } } }))
        .toMatchObject({ response: 'People is affected by pollution.', revision: 7 });
      expect(await worker.attempt.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
      expect(await worker.assessment.count({ where: { sessionId: 'writing-session', draftNumber: 1 } })).toBe(1);
      expect(await worker.skillAssessmentHistory.count({ where: { learnerId: 'local-learner', skill: 'WRITING' } })).toBe(1);
    } finally {
      if (finishOld) {
        finishOld(assessment);
        await oldRun;
      }
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
      rmSync(fixture.root, { recursive: true, force: true });
    }
  }, 30_000);
});
