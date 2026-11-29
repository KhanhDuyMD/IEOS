import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it } from 'vitest';
import { completePlanTask } from './plan-execution-service';
import { submitPracticeAttempt } from './repositories';

const projectRoot = resolve(__dirname, '../../..');
const fixtures: Array<{ root: string; clients: [PrismaClient, PrismaClient] }> = [];

function createDatabase() {
  const root = mkdtempSync(join(tmpdir(), 'ieos-plan-practice-'));
  try {
    const databasePath = join(root, 'practice.db');
    const datasourceUrl = pathToFileURL(databasePath).href.replace(/^file:\/\/\/(?=[A-Za-z]:\/)/, 'file:');
    const schemaPath = join(root, 'schema.prisma');
    const sourceSchema = readFileSync(join(projectRoot, 'prisma', 'schema.prisma'), 'utf8');
    const isolatedSchema = sourceSchema.replace(/url\s*=\s*(?:"[^"]+"|env\("DATABASE_URL"\))/, `url = "${datasourceUrl}"`);
    if (isolatedSchema === sourceSchema) throw new Error('Could not isolate Prisma test database');
    writeFileSync(schemaPath, isolatedSchema);
    // shortcut: skips migration-only FTS tables, add them if this test covers content search.
    const schemaSql = execFileSync(process.execPath, [
      require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', schemaPath, '--script',
    ], { cwd: projectRoot, encoding: 'utf8' });
    const database = new DatabaseSync(databasePath);
    try {
      database.exec(schemaSql);
    } finally {
      database.close();
    }
    const fixture = { root, clients: [new PrismaClient({ datasourceUrl }), new PrismaClient({ datasourceUrl })] as [PrismaClient, PrismaClient] };
    fixtures.push(fixture);
    return fixture;
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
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

async function seedPlan(prisma: PrismaClient) {
  await prisma.learnerProfile.createMany({ data: [
    { id: 'local-learner', displayName: 'Plan practice fixture' },
    { id: 'other-learner', displayName: 'Foreign fixture' },
  ] });
  await prisma.exercise.createMany({ data: ['question-1', 'question-2', 'outside-question'].map((id) => ({
    id,
    skill: 'READING',
    exerciseType: 'short-answer',
    title: id,
    promptMarkdown: 'Answer the question.',
    answerKeyJson: '{"answer":"yes"}',
    source: 'USER_IMPORTED',
  })) });
  await prisma.exercise.create({
    data: { id: 'listening-question', skill: 'LISTENING', exerciseType: 'short-answer', title: 'Listening', promptMarkdown: 'Answer.', answerKeyJson: '{"answer":"yes"}', source: 'USER_IMPORTED' },
  });
  const exercises = ['question-1', 'question-2'].map((id) => ({ id, title: id, type: 'short-answer', provenance: { sourceId: 'test', sourceTitle: 'Test', rights: 'USER_OWNED', locator: null } }));
  await prisma.studyPlan.create({
    data: {
      id: 'plan-1',
      learnerId: 'local-learner',
      startDate: new Date('2026-11-02T00:00:00.000Z'),
      endDate: new Date('2026-11-03T00:00:00.000Z'),
      rationaleJson: 'Plan Practice fixture',
      allocationJson: JSON.stringify([{
        taskId: 'task-1', skill: 'READING', minutes: 15, priority: 1, objective: 'Read', reason: 'test',
        taskStatus: 'ACTIVE', taskStartedAt: '2026-11-02T00:00:00.000Z', lesson: null, exercises,
      }]),
    },
  });
  await prisma.studySession.create({
    data: {
      id: 'plan-session', learnerId: 'local-learner', studyPlanId: 'plan-1', skill: 'READING', mode: 'PRACTICE',
      goal: 'Read', status: 'ACTIVE', startedAt: new Date('2026-11-02T00:00:00.000Z'),
      metadataJson: JSON.stringify({ planTaskId: 'task-1', exerciseIds: ['question-1', 'question-2'] }),
    },
  });
}

function gateTransactions(clients: [PrismaClient, PrismaClient]): [PrismaClient, PrismaClient] {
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
  for (const fixture of fixtures.splice(0)) {
    await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

describe('plan-linked Practice attempts', () => {
  it('stores two attempts on task session and derives completion accuracy from them', async () => {
    const fixture = createDatabase();
    const [first] = fixture.clients;
    await Promise.all(fixture.clients.map((client) => client.$connect()));
    await Promise.all(fixture.clients.map((client) => expectIsolatedDatabase(client, fixture.root)));
    await seedPlan(first!);

    const firstAttempt = await submitPracticeAttempt(first! as never, 'READING', 'question-1', 'yes', 'plan-session');
    const secondAttempt = await submitPracticeAttempt(first! as never, 'READING', 'question-2', 'no', 'plan-session');
    const completed = await completePlanTask(first! as never, 'task-1', { durationSeconds: 30, accuracy: 1 });
    const plan = await first!.studyPlan.findUniqueOrThrow({ where: { id: 'plan-1' } });
    const session = await first!.studySession.findUniqueOrThrow({ where: { id: 'plan-session' } });

    expect(firstAttempt).toMatchObject({ sessionId: 'plan-session', isCorrect: true });
    expect(secondAttempt).toMatchObject({ sessionId: 'plan-session', isCorrect: false });
    expect(completed).toMatchObject({ sessionId: 'plan-session', accuracy: 0.5, task: { taskAccuracy: 0.5 } });
    expect(session.status).toBe('COMPLETED');
    expect(await first!.studySession.count({ where: { learnerId: 'local-learner' } })).toBe(1);
    expect(await first!.attempt.count({ where: { sessionId: 'plan-session' } })).toBe(2);
    expect(JSON.parse(plan.allocationJson)[0].taskAccuracy).toBe(0.5);
  }, 30_000);

  it('rejects foreign, terminal, task-skill-mismatched, and unallocated exercise sessions', async () => {
    const fixture = createDatabase();
    const [first] = fixture.clients;
    await Promise.all(fixture.clients.map((client) => client.$connect()));
    await Promise.all(fixture.clients.map((client) => expectIsolatedDatabase(client, fixture.root)));
    await seedPlan(first!);
    await first!.studySession.createMany({ data: [
      { id: 'foreign-session', learnerId: 'other-learner', studyPlanId: 'plan-1', skill: 'READING', mode: 'PRACTICE', goal: 'Foreign', status: 'ACTIVE', metadataJson: '{"planTaskId":"task-1","exerciseIds":["question-1"]}' },
      { id: 'terminal-session', learnerId: 'local-learner', studyPlanId: 'plan-1', skill: 'READING', mode: 'PRACTICE', goal: 'Terminal', status: 'COMPLETED', metadataJson: '{"planTaskId":"task-1","exerciseIds":["question-1"]}' },
      { id: 'wrong-skill-session', learnerId: 'local-learner', studyPlanId: 'plan-1', skill: 'LISTENING', mode: 'PRACTICE', goal: 'Wrong skill', status: 'ACTIVE', metadataJson: '{"planTaskId":"task-1","exerciseIds":["listening-question"]}' },
    ] });

    await expect(submitPracticeAttempt(first! as never, 'READING', 'question-1', 'yes', 'foreign-session')).rejects.toThrow();
    await expect(submitPracticeAttempt(first! as never, 'READING', 'question-1', 'yes', 'terminal-session')).rejects.toThrow();
    await expect(submitPracticeAttempt(first! as never, 'LISTENING', 'listening-question', 'yes', 'wrong-skill-session')).rejects.toThrow();
    await expect(submitPracticeAttempt(first! as never, 'READING', 'outside-question', 'yes', 'plan-session')).rejects.toThrow();
    expect(await first!.attempt.count()).toBe(0);
  }, 30_000);

  it('does not commit a Practice attempt after concurrent task finish', async () => {
    const fixture = createDatabase();
    const [first, second] = fixture.clients;
    await Promise.all(fixture.clients.map((client) => client.$connect()));
    await Promise.all(fixture.clients.map((client) => expectIsolatedDatabase(client, fixture.root)));
    await seedPlan(first!);
    const [submitClient, finishClient] = gateTransactions(fixture.clients);
    const race = await Promise.allSettled([
      submitPracticeAttempt(submitClient as never, 'READING', 'question-1', 'yes', 'plan-session'),
      completePlanTask(finishClient as never, 'task-1', { durationSeconds: 10 }),
    ]);
    expect(race).toHaveLength(2);

    const current = await first!.studySession.findUniqueOrThrow({ where: { id: 'plan-session' } });
    if (current.status === 'ACTIVE') await completePlanTask(first! as never, 'task-1', { durationSeconds: 10 });
    const countAtFinish = await first!.attempt.count({ where: { sessionId: 'plan-session' } });
    await expect(submitPracticeAttempt(second! as never, 'READING', 'question-2', 'yes', 'plan-session')).rejects.toThrow();
    expect(await first!.attempt.count({ where: { sessionId: 'plan-session' } })).toBe(countAtFinish);
    expect((await first!.studySession.findUniqueOrThrow({ where: { id: 'plan-session' } })).status).toBe('COMPLETED');
    const plan = await first!.studyPlan.findUniqueOrThrow({ where: { id: 'plan-1' } });
    const task = JSON.parse(plan.allocationJson)[0];
    const attempts = await first!.attempt.findMany({ where: { sessionId: 'plan-session' }, select: { isCorrect: true } });
    const expectedAccuracy = attempts.length ? attempts.filter((attempt) => attempt.isCorrect === true).length / attempts.length : null;
    expect(task.taskAccuracy).toBe(expectedAccuracy);
  }, 30_000);
});
