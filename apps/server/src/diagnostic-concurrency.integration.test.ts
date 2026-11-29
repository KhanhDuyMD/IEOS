import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import type { PracticeExerciseSnapshot, Skill } from '@ielts/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getPracticeExercises: vi.fn(), enqueueDiagnosticStudyPlan: vi.fn().mockResolvedValue({}) }));

vi.mock('./repositories', () => ({ getPracticeExercises: mocks.getPracticeExercises }));
vi.mock('./tutor-service', () => ({ enqueueDiagnosticStudyPlan: mocks.enqueueDiagnosticStudyPlan }));

import { completeDiagnostic, completeDiagnosticRetest, startDiagnostic, startDiagnosticRetest } from './diagnostic-service';

const projectRoot = resolve(__dirname, '../../..');
const skills: Skill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
const fixtures: Array<{ root: string; clients: [PrismaClient, PrismaClient] }> = [];

function exercise(id: string, skill: Skill, exerciseType = 'mcq', audio = false): PracticeExerciseSnapshot {
  return {
    id,
    title: id,
    skill,
    exerciseType,
    promptMarkdown: id,
    options: [],
    explanation: '',
    placeholder: '',
    lesson: null,
    ...(audio ? { media: { kind: 'audio' as const, url: '/audio/listening.mp3', transcript: 'spoken words' } } : {}),
  };
}

function exerciseBanks() {
  const reading = ['reading-1', 'reading-2', 'reading-3'].map((id) => exercise(id, 'READING'));
  const visible: Record<Skill, PracticeExerciseSnapshot[]> = {
    LISTENING: [exercise('listening-audio', 'LISTENING', 'mcq', true), exercise('listening-text', 'LISTENING')],
    READING: reading.slice(0, 2),
    WRITING: [exercise('writing-1', 'WRITING', 'writing-prompt')],
    SPEAKING: [1, 2, 3].map((index) => exercise(`speaking-${index}`, 'SPEAKING', 'speaking-prompt')),
    GRAMMAR: [1, 2, 3].map((index) => exercise(`grammar-${index}`, 'GRAMMAR')),
    VOCABULARY: [1, 2, 3].map((index) => exercise(`vocabulary-${index}`, 'VOCABULARY')),
  };
  return { visible, all: [...new Map([...Object.values(visible).flat(), ...reading].map((item) => [item.id, item])).values()], reading };
}

function createDatabase() {
  const root = mkdtempSync(join(tmpdir(), 'ieos-diagnostic-concurrency-'));
  const databasePath = join(root, 'diagnostic.db');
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
  const clients = [new PrismaClient({ datasourceUrl }), new PrismaClient({ datasourceUrl })] as [PrismaClient, PrismaClient];
  const fixture = { root, clients };
  fixtures.push(fixture);
  return fixture;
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

async function prepareDiagnostic(prisma: PrismaClient, bank: ReturnType<typeof exerciseBanks>) {
  await prisma.learnerProfile.create({ data: { id: 'local-learner', displayName: 'Diagnostic concurrency fixture' } });
  await prisma.skillState.createMany({ data: skills.map((skill) => ({ learnerId: 'local-learner', skill })) });
  await prisma.exercise.createMany({ data: bank.all.map((item) => ({
    id: item.id,
    skill: item.skill,
    exerciseType: item.exerciseType,
    title: item.title,
    promptMarkdown: item.promptMarkdown,
    answerKeyJson: JSON.stringify({ answer: 'correct' }),
  })) });
  mocks.getPracticeExercises.mockImplementation(async (_client: unknown, skill: Skill) => bank.visible[skill]);
  return startDiagnostic(prisma as never);
}

function transactionBarrier(clients: [PrismaClient, PrismaClient]): [PrismaClient, PrismaClient] {
  let arrivals = 0;
  let release!: () => void;
  const barrier = new Promise<void>((resolveBarrier) => { release = resolveBarrier; });
  return clients.map((client) => new Proxy(client, {
    get(target, property) {
      if (property !== '$transaction') return Reflect.get(target, property, target);
      const transaction = target.$transaction.bind(target);
      return (...args: unknown[]) => {
        arrivals += 1;
        if (arrivals === 2) release();
        return barrier.then(() => Reflect.apply(transaction, target, args));
      };
    },
  })) as [PrismaClient, PrismaClient];
}

afterEach(async () => {
  mocks.getPracticeExercises.mockReset();
  mocks.enqueueDiagnosticStudyPlan.mockReset().mockResolvedValue({});
  for (const fixture of fixtures.splice(0)) {
    await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

describe('Diagnostic SQLite concurrency', () => {
  it('completes baseline and retest once across two clients, then returns persisted replay results', async () => {
    const fixture = createDatabase();
    const [first] = fixture.clients;
    try {
      await Promise.all(fixture.clients.map((client) => client.$connect()));
      await Promise.all(fixture.clients.map((client) => expectIsolatedDatabase(client, fixture.root)));
      const bank = exerciseBanks();
      const queuedAfterCommit: boolean[] = [];
      mocks.enqueueDiagnosticStudyPlan.mockImplementation(async (database: unknown, diagnosticId: string) => {
        const rows = await (database as PrismaClient).studySession.findMany({ where: { learnerId: 'local-learner', mode: 'DIAGNOSTIC' } });
        const group = rows.filter((session) => JSON.parse(session.metadataJson).diagnosticId === diagnosticId);
        queuedAfterCommit.push(group.length === 6 && group.every((session) => session.status === 'COMPLETED'));
        return {};
      });
      const snapshot = await prepareDiagnostic(first, bank);
      expect(snapshot.items.some((item) => item.exercise.id === 'listening-audio')).toBe(false);
      const answers = snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));
      const racers = transactionBarrier(fixture.clients);
      const completions = await Promise.all([
        completeDiagnostic(racers[0] as never, snapshot.groupId, { answers }),
        completeDiagnostic(racers[1] as never, snapshot.groupId, { answers }),
      ]);

      expect(completions[0]).toEqual(completions[1]);
      expect(completions[0]).toMatchObject({ status: 'COMPLETED', scored: 8, total: snapshot.items.length });
      await vi.waitFor(() => expect(queuedAfterCommit).toHaveLength(2));
      expect(queuedAfterCommit).toEqual([true, true]);
      const baselineSessions = await first.studySession.findMany({ where: { learnerId: 'local-learner', mode: 'DIAGNOSTIC' } });
      const baseline = baselineSessions.filter((session) => JSON.parse(session.metadataJson).diagnosticId === snapshot.groupId);
      expect(baseline).toHaveLength(6);
      expect(baseline.every((session) => session.status === 'COMPLETED')).toBe(true);
      expect(await first.attempt.count({ where: { sessionId: { in: baseline.map((session) => session.id) } } })).toBe(snapshot.items.length);
      expect(await first.skillAssessmentHistory.count({ where: { learnerId: 'local-learner' } })).toBe(3);
      for (const skill of ['READING', 'GRAMMAR', 'VOCABULARY'] as const) {
        await expect(first.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: 'local-learner', skill } } })).resolves.toMatchObject({ evidenceCount: 1 });
      }
      await expect(first.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: 'local-learner', skill: 'LISTENING' } } })).resolves.toMatchObject({ evidenceCount: 0 });
      expect(completions[0]!.items.filter((item) => item.skill === 'LISTENING').every((item) => item.isCorrect === null && item.feedback.includes('Không cập nhật band Listening'))).toBe(true);

      const changedAnswers = answers.map((answer) => ({ ...answer, answer: 'wrong replay input' }));
      await expect(completeDiagnostic(first as never, snapshot.groupId, { answers: changedAnswers })).resolves.toEqual(completions[0]);
      expect(await first.attempt.count({ where: { sessionId: { in: baseline.map((session) => session.id) } } })).toBe(snapshot.items.length);
      expect(await first.skillAssessmentHistory.count({ where: { learnerId: 'local-learner' } })).toBe(3);
      const persistedAttempts = await first.attempt.findMany({ where: { sessionId: { in: baseline.map((session) => session.id) } } });
      expect(persistedAttempts.every((attempt) => attempt.answerText === 'correct')).toBe(true);

      const listeningRetest = await startDiagnosticRetest(first as never, 'LISTENING');
      expect(listeningRetest.items.map((item) => item.exercise.id)).toEqual(['listening-text']);
      const listeningResult = await completeDiagnosticRetest(first as never, listeningRetest.groupId, {
        answers: listeningRetest.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' })),
      });
      expect(listeningResult.items).toMatchObject([{ isCorrect: null }]);
      expect(listeningResult.items[0]!.feedback).toContain('đã dùng ở Diagnostic trước');
      expect(await first.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: 'local-learner', skill: 'LISTENING' } } })).toMatchObject({ evidenceCount: 0 });
      expect(await first.skillAssessmentHistory.count({ where: { learnerId: 'local-learner', skill: 'LISTENING' } })).toBe(0);

      bank.visible.LISTENING = [bank.all.find((item) => item.id === 'listening-audio')!];
      const noAudioRetest = await startDiagnosticRetest(first as never, 'LISTENING');
      expect(noAudioRetest.items).toEqual([]);
      await expect(completeDiagnosticRetest(first as never, noAudioRetest.groupId, { answers: [] })).resolves.toMatchObject({ items: [], scored: 0, total: 0 });
      expect(await first.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: 'local-learner', skill: 'LISTENING' } } })).toMatchObject({ evidenceCount: 0 });

      bank.visible.READING = bank.reading;
      const retest = await startDiagnosticRetest(first as never, 'READING');
      expect(retest.items.map((item) => item.exercise.id)).toEqual(['reading-3', 'reading-1', 'reading-2']);
      const retestAnswers = retest.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));
      const retestRacers = transactionBarrier(fixture.clients);
      const retestResults = await Promise.all([
        completeDiagnosticRetest(retestRacers[0] as never, retest.groupId, { answers: retestAnswers }),
        completeDiagnosticRetest(retestRacers[1] as never, retest.groupId, { answers: retestAnswers }),
      ]);
      expect(retestResults[0]).toEqual(retestResults[1]);
      expect(retestResults[0]).toMatchObject({ scored: 1, total: 3 });
      const retestSession = await first.studySession.findFirstOrThrow({ where: { learnerId: 'local-learner', mode: 'DIAGNOSTIC', metadataJson: { contains: `"diagnosticId":"${retest.groupId}"` } } });
      expect(retestSession.status).toBe('COMPLETED');
      expect(await first.attempt.count({ where: { sessionId: retestSession.id } })).toBe(3);
      expect(await first.skillState.findUniqueOrThrow({ where: { learnerId_skill: { learnerId: 'local-learner', skill: 'READING' } } })).toMatchObject({ evidenceCount: 2 });
      expect(await first.skillAssessmentHistory.count({ where: { learnerId: 'local-learner', skill: 'READING' } })).toBe(2);
      await expect(completeDiagnosticRetest(first as never, retest.groupId, {
        answers: retestAnswers.map((answer) => ({ ...answer, answer: 'wrong replay input' })),
      })).resolves.toEqual(retestResults[0]);
      expect(await first.attempt.count({ where: { sessionId: retestSession.id } })).toBe(3);
      expect(await first.skillAssessmentHistory.count({ where: { learnerId: 'local-learner', skill: 'READING' } })).toBe(2);
    } finally {
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    }
  }, 30_000);

  it('rolls back a partial group claim and rejects duplicate retest questions', async () => {
    const fixture = createDatabase();
    const [first] = fixture.clients;
    try {
      await Promise.all(fixture.clients.map((client) => client.$connect()));
      await expectIsolatedDatabase(first!, fixture.root);
      const bank = exerciseBanks();
      const snapshot = await prepareDiagnostic(first!, bank);
      const failedSessionId = snapshot.items.find((item) => item.skill === 'READING')!.sessionId;
      await first!.studySession.update({ where: { id: failedSessionId }, data: { status: 'FAILED' } });
      const answers = snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));

      await expect(completeDiagnostic(first! as never, snapshot.groupId, { answers })).rejects.toThrow('Diagnostic completion claim failed');
      const group = await first!.studySession.findMany({ where: { learnerId: 'local-learner', mode: 'DIAGNOSTIC' } });
      const grouped = group.filter((session) => JSON.parse(session.metadataJson).diagnosticId === snapshot.groupId);
      expect(grouped).toHaveLength(6);
      expect(grouped.find((session) => session.id === failedSessionId)?.status).toBe('FAILED');
      expect(grouped.filter((session) => session.id !== failedSessionId).every((session) => session.status === 'WAITING_FOR_USER')).toBe(true);
      expect(await first!.attempt.count({ where: { sessionId: { in: grouped.map((session) => session.id) } } })).toBe(0);
      expect(await first!.skillAssessmentHistory.count({ where: { learnerId: 'local-learner' } })).toBe(0);

      bank.visible.READING = bank.reading;
      const retest = await startDiagnosticRetest(first! as never, 'READING');
      const duplicateAnswers = retest.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: 'correct' }));
      duplicateAnswers[1] = { ...duplicateAnswers[1]!, exerciseId: duplicateAnswers[0]!.exerciseId };
      await expect(completeDiagnosticRetest(first! as never, retest.groupId, { answers: duplicateAnswers })).rejects.toThrow('Diagnostic retest answer submitted more than once');
      const retestSession = await first!.studySession.findFirstOrThrow({ where: { learnerId: 'local-learner', mode: 'DIAGNOSTIC', metadataJson: { contains: `"diagnosticId":"${retest.groupId}"` } } });
      expect(retestSession.status).toBe('WAITING_FOR_USER');
      expect(await first!.attempt.count({ where: { sessionId: retestSession.id } })).toBe(0);
    } finally {
      await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    }
  }, 30_000);
});
