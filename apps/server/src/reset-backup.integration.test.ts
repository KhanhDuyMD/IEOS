import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

type WriteFile = typeof import('node:fs/promises').writeFile;
type Rename = typeof import('node:fs/promises').rename;

const fileHooks = vi.hoisted(() => ({
  writeFile: null as ((original: WriteFile, ...args: Parameters<WriteFile>) => ReturnType<WriteFile>) | null,
  rename: null as ((original: Rename, ...args: Parameters<Rename>) => ReturnType<Rename>) | null,
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    writeFile: (...args: Parameters<WriteFile>) => fileHooks.writeFile
      ? fileHooks.writeFile(actual.writeFile, ...args)
      : Reflect.apply(actual.writeFile, actual, args),
    rename: (...args: Parameters<Rename>) => fileHooks.rename
      ? fileHooks.rename(actual.rename, ...args)
      : Reflect.apply(actual.rename, actual, args),
  };
});

const originalIeosRoot = process.env.IEOS_ROOT;
const workspaceRoot = mkdtempSync(join(tmpdir(), 'ieos-reset-backup-workspace-'));
const fixtureRoots: string[] = [];
const clients: PrismaClient[] = [];
const projectRoot = resolve(__dirname, '../../..');

function createDatabase() {
  const root = mkdtempSync(join(tmpdir(), 'ieos-reset-backup-db-'));
  fixtureRoots.push(root);
  const databasePath = join(root, 'reset.db');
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
  const fixtureClients = [new PrismaClient({ datasourceUrl }), new PrismaClient({ datasourceUrl })];
  clients.push(...fixtureClients);
  return { root, databasePath, fixtureClients };
}

async function expectIsolatedDatabase(prisma: PrismaClient, root: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ name: string; file: string }>>('PRAGMA database_list');
  const databasePaths = rows.filter((row) => row.file).map((row) => resolve(row.file));
  expect(databasePaths).toContain(resolve(root, 'reset.db'));
  for (const databasePath of databasePaths) {
    const pathFromRoot = relative(resolve(root), databasePath);
    expect(pathFromRoot === '' || (!pathFromRoot.startsWith('..') && !pathFromRoot.includes(':'))).toBe(true);
  }
}

async function expectHealthyDatabase(prisma: PrismaClient) {
  await expect(prisma.$queryRawUnsafe<Array<{ integrity_check: string }>>('PRAGMA integrity_check'))
    .resolves.toEqual([{ integrity_check: 'ok' }]);
  await expect(prisma.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA foreign_key_check')).resolves.toEqual([]);
}

async function seedResetRows(prisma: PrismaClient, root: string) {
  await prisma.learnerProfile.create({ data: { id: 'local-learner', displayName: 'Local learner private name' } });
  await prisma.learnerProfile.create({ data: { id: 'other-learner', displayName: 'Other learner must stay private' } });
  await prisma.skillState.create({ data: { id: 'state-local', learnerId: 'local-learner', skill: 'WRITING', estimatedBand: 6.5, evidenceCount: 2 } });
  await prisma.skillState.create({ data: { id: 'state-other', learnerId: 'other-learner', skill: 'READING', estimatedBand: 7, evidenceCount: 3 } });
  await prisma.skillAssessmentHistory.create({
    data: { id: 'history-before', learnerId: 'local-learner', skillStateId: 'state-local', skill: 'WRITING', band: 6.5, confidence: 0.8, evidenceCount: 2, source: 'reset-fixture' },
  });
  await prisma.studyPlan.create({
    data: {
      id: 'plan-local', learnerId: 'local-learner', startDate: new Date('2026-11-01T00:00:00.000Z'), endDate: new Date('2026-11-02T00:00:00.000Z'),
      rationaleJson: '{}', allocationJson: '{}',
    },
  });
  await prisma.studySession.create({
    data: {
      id: 'session-local', learnerId: 'local-learner', studyPlanId: 'plan-local', skill: 'WRITING', mode: 'PRACTICE', goal: 'Reset fixture',
      status: 'COMPLETED', startedAt: new Date('2026-11-01T00:00:00.000Z'),
    },
  });
  const recordingPath = join(root, 'recording.wav');
  writeFileSync(recordingPath, 'recording fixture');
  await prisma.speakingRecording.create({ data: { id: 'recording-local', sessionId: 'session-local', part: 'PART_1', audioPath: recordingPath } });
  await prisma.mockSectionTiming.create({ data: { id: 'timing-local', sessionId: 'session-local', skill: 'WRITING', enteredAt: new Date('2026-11-01T00:00:00.000Z'), durationMs: 1200 } });
  await prisma.memoryItem.create({ data: { id: 'memory-local', learnerId: 'local-learner', kind: 'LEARNER_FACT', content: 'reset fixture memory' } });
  await prisma.modelProfile.create({
    data: {
      id: 'provider-private', learnerId: 'local-learner', name: 'Private provider', providerType: 'OPENAI_COMPATIBLE',
      baseUrl: 'https://private-provider.example', apiKey: 'IEOS_RESET_TEST_PRIVATE_API_KEY', strongModel: 'test-strong', fastModel: 'test-fast',
    },
  });
  await prisma.shadowingClip.createMany({
    data: [
      { id: 'shadowing-local', learnerId: 'local-learner', youtubeVideoId: 'local-video', sourceUrl: 'https://youtu.be/local-video', captionsJson: '[]' },
      { id: 'shadowing-other', learnerId: 'other-learner', youtubeVideoId: 'other-video', sourceUrl: 'https://youtu.be/other-video', captionsJson: '[]' },
    ],
  });
  await prisma.shadowingAttempt.createMany({
    data: [
      { id: 'shadowing-attempt-local', learnerId: 'local-learner', clipId: 'shadowing-local', captionId: 'sentence-1', targetText: 'Local shadowing attempt.' },
      { id: 'shadowing-attempt-other', learnerId: 'other-learner', clipId: 'shadowing-other', captionId: 'sentence-1', targetText: 'Other learner private attempt.' },
    ],
  });
  await prisma.agentRun.createMany({
    data: [
      { id: 'agent-run-local', runId: 'run-local', learnerId: 'local-learner', agentRole: 'reviewer', provider: 'fixture', model: 'fixture', promptVersion: 'v1', status: 'SUCCESS', inputSummary: 'Local run', outputSummary: 'Local result', latencyMs: 1 },
      { id: 'agent-run-other', runId: 'run-other', learnerId: 'other-learner', agentRole: 'reviewer', provider: 'fixture', model: 'fixture', promptVersion: 'v1', status: 'SUCCESS', inputSummary: 'Other learner private run', outputSummary: 'Private result', latencyMs: 1 },
    ],
  });
}

async function expectResetRowsIntact(prisma: PrismaClient) {
  expect(await prisma.studyPlan.findMany({ select: { id: true } })).toEqual([{ id: 'plan-local' }]);
  expect(await prisma.studySession.findMany({ select: { id: true } })).toEqual([{ id: 'session-local' }]);
  expect(await prisma.speakingRecording.findMany({ select: { id: true } })).toEqual([{ id: 'recording-local' }]);
  expect(await prisma.mockSectionTiming.findMany({ select: { id: true } })).toEqual([{ id: 'timing-local' }]);
  expect(await prisma.skillAssessmentHistory.findMany({ select: { id: true } })).toEqual([{ id: 'history-before' }]);
  expect(await prisma.memoryItem.findMany({ select: { id: true } })).toEqual([{ id: 'memory-local' }]);
  await expect(prisma.skillState.findUniqueOrThrow({ where: { id: 'state-local' } }))
    .resolves.toMatchObject({ estimatedBand: 6.5, evidenceCount: 2 });
  await expect(prisma.modelProfile.findUniqueOrThrow({ where: { id: 'provider-private' } }))
    .resolves.toMatchObject({ apiKey: 'IEOS_RESET_TEST_PRIVATE_API_KEY' });
}

function backupFiles() {
  const backupDirectory = join(workspaceRoot, 'data', 'backups');
  try {
    return readdirSync(backupDirectory).map((name) => join(backupDirectory, name)).sort();
  } catch {
    return [];
  }
}

beforeAll(() => {
  process.env.IEOS_ROOT = workspaceRoot;
});

afterEach(async () => {
  fileHooks.writeFile = null;
  fileHooks.rename = null;
  await Promise.all(clients.splice(0).map((client) => client.$disconnect()));
  for (const root of fixtureRoots.splice(0)) rmSync(root, { recursive: true, force: true });
  rmSync(join(workspaceRoot, 'data', 'backups'), { recursive: true, force: true });
});

afterAll(() => {
  if (originalIeosRoot === undefined) delete process.env.IEOS_ROOT;
  else process.env.IEOS_ROOT = originalIeosRoot;
  rmSync(workspaceRoot, { recursive: true, force: true });
});

describe('learning reset backup SQLite integration', () => {
  it('backs up pre-reset commits and cascade children without collisions or provider secrets', async () => {
    const { resetLearningProgress } = await import('./repositories');
    const fixture = createDatabase();
    const [resetClient, writerClient] = fixture.fixtureClients;
    await Promise.all(fixture.fixtureClients.map((client) => client.$connect()));
    await Promise.all(fixture.fixtureClients.map((client) => expectIsolatedDatabase(client, fixture.root)));
    await seedResetRows(resetClient!, fixture.root);
    await writerClient!.skillAssessmentHistory.create({
      data: { id: 'history-before-lock', learnerId: 'local-learner', skillStateId: 'state-local', skill: 'WRITING', band: 6.2, confidence: 0.7, evidenceCount: 1, source: 'writer-before-reset' },
    });

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T12:34:56.789Z'));
    try {
      const first = await resetLearningProgress(resetClient!);
      const second = await resetLearningProgress(resetClient!);

      expect(first.deleted).toMatchObject({ plans: 1, sessions: 1, histories: 2, memories: 1, skills: 1 });
      expect(first.backupPath).not.toBe(second.backupPath);
      const firstPath = join(workspaceRoot, first.backupPath);
      const secondPath = join(workspaceRoot, second.backupPath);
      expect(backupFiles()).toEqual([firstPath, secondPath].sort());
      const backup = JSON.parse(readFileSync(firstPath, 'utf8')) as {
        profile: { id: string; displayName: string };
        history: Array<{ id: string }>;
        mockSectionTimings: Array<{ id: string }>;
        shadowingClips: Array<{ id: string; attempts: Array<{ id: string }> }>;
        agentRuns: Array<{ id: string }>;
      };
      expect(backup.profile).toMatchObject({ id: 'local-learner', displayName: 'Local learner private name' });
      expect(backup.history.map((row) => row.id)).toEqual(expect.arrayContaining(['history-before', 'history-before-lock']));
      expect(backup.history).toHaveLength(2);
      expect(backup.mockSectionTimings.map((row) => row.id)).toEqual(['timing-local']);
      expect(backup.shadowingClips).toMatchObject([{ id: 'shadowing-local', attempts: [{ id: 'shadowing-attempt-local' }] }]);
      expect(backup.agentRuns.map((row) => row.id)).toEqual(['agent-run-local']);
      const backupText = readFileSync(firstPath, 'utf8');
      expect(backupText).toContain('recording-local');
      expect(backupText).not.toContain('Other learner must stay private');
      expect(backupText).not.toContain('other-learner');
      expect(backupText).not.toContain('shadowing-other');
      expect(backupText).not.toContain('shadowing-attempt-other');
      expect(backupText).not.toContain('agent-run-other');
      expect(backupText).not.toContain('Other learner private attempt.');
      expect(backupText).not.toContain('Other learner private run');
      expect(backupText).not.toContain('IEOS_RESET_TEST_PRIVATE_API_KEY');
      expect(backupText).not.toContain('https://private-provider.example');
      expect(await resetClient!.mockSectionTiming.count()).toBe(0);
      expect(await resetClient!.skillAssessmentHistory.count()).toBe(0);
      expect(await resetClient!.speakingRecording.count()).toBe(0);
      expect(await resetClient!.studyPlan.count()).toBe(0);
      expect(await resetClient!.memoryItem.count()).toBe(0);
      expect(existsSync(join(fixture.root, 'recording.wav'))).toBe(true);
      expect(await resetClient!.learnerProfile.findMany({ orderBy: { id: 'asc' }, select: { id: true } })).toEqual([{ id: 'local-learner' }, { id: 'other-learner' }]);
      expect(await resetClient!.skillState.findMany({ orderBy: { id: 'asc' }, select: { id: true, estimatedBand: true } }))
        .toEqual([{ id: 'state-local', estimatedBand: 5 }, { id: 'state-other', estimatedBand: 7 }]);
      await expectHealthyDatabase(resetClient!);
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);

  it('rejects a competing write while the reset holds the SQLite write lock', async () => {
    const { resetLearningProgress } = await import('./repositories');
    const fixture = createDatabase();
    const [resetClient, writerClient] = fixture.fixtureClients;
    await Promise.all(fixture.fixtureClients.map((client) => client.$connect()));
    await Promise.all(fixture.fixtureClients.map((client) => expectIsolatedDatabase(client, fixture.root)));
    await seedResetRows(resetClient!, fixture.root);

    let markBackupWritten!: () => void;
    let releaseBackup!: () => void;
    const backupWritten = new Promise<void>((resolveBackup) => { markBackupWritten = resolveBackup; });
    const backupGate = new Promise<void>((resolveBackup) => { releaseBackup = resolveBackup; });
    fileHooks.writeFile = async (writeFile, file, ...args) => {
      const result = await writeFile(file, ...args);
      if (String(file).includes('learning-reset-')) {
        markBackupWritten();
        await backupGate;
      }
      return result;
    };
    const resetPromise = resetLearningProgress(resetClient!);
    await backupWritten;

    const writer = await Promise.allSettled([writerClient!.$transaction(async (tx) => (
      tx.skillAssessmentHistory.create({
        data: { id: 'history-after-lock', learnerId: 'local-learner', skillStateId: 'state-local', skill: 'WRITING', band: 6.1, confidence: 0.7, evidenceCount: 1, source: 'writer-behind-reset' },
      })
    ), { timeout: 10_000 })]);
    releaseBackup();
    const reset = await resetPromise;
    fileHooks.writeFile = null;

    expect(JSON.parse(readFileSync(join(workspaceRoot, reset.backupPath), 'utf8')).history.map((row: { id: string }) => row.id))
      .toEqual(['history-before']);
    expect(writer[0]!.status).toBe('rejected');
    if (writer[0]!.status === 'rejected') expect(String(writer[0]!.reason)).toMatch(/busy|locked|timeout|conflict/i);
    expect(await resetClient!.skillAssessmentHistory.count()).toBe(0);
    expect(await resetClient!.studySession.count()).toBe(0);
    await expectHealthyDatabase(resetClient!);
  }, 30_000);

  it('keeps reset rows on backup, delete, and commit failures', async () => {
    const { resetLearningProgress } = await import('./repositories');
    const fixture = createDatabase();
    const [resetClient, observerClient] = fixture.fixtureClients;
    await Promise.all(fixture.fixtureClients.map((client) => client.$connect()));
    await Promise.all(fixture.fixtureClients.map((client) => expectIsolatedDatabase(client, fixture.root)));
    await seedResetRows(resetClient!, fixture.root);

    fileHooks.writeFile = async () => { throw new Error('forced backup write failure'); };
    await expect(resetLearningProgress(resetClient!)).rejects.toThrow('forced backup write failure');
    await expectResetRowsIntact(observerClient!);
    expect(backupFiles()).toEqual([]);
    fileHooks.writeFile = null;

    fileHooks.rename = async () => { throw new Error('forced backup rename failure'); };
    await expect(resetLearningProgress(resetClient!)).rejects.toThrow('forced backup rename failure');
    await expectResetRowsIntact(observerClient!);
    expect(backupFiles()).toEqual([]);
    fileHooks.rename = null;

    const database = new DatabaseSync(fixture.databasePath);
    try {
      database.exec(`CREATE TRIGGER fail_reset_delete BEFORE DELETE ON "StudySession" BEGIN SELECT RAISE(ABORT, 'forced delete failure'); END;`);
    } finally {
      database.close();
    }
    await expect(resetLearningProgress(resetClient!)).rejects.toThrow();
    await expectResetRowsIntact(observerClient!);
    const deleteFailureBackups = backupFiles();
    expect(deleteFailureBackups).toHaveLength(1);
    expect(JSON.parse(readFileSync(deleteFailureBackups[0]!, 'utf8')).sessions.map((row: { id: string }) => row.id)).toEqual(['session-local']);

    const commitFailureDatabase = new DatabaseSync(fixture.databasePath);
    try {
      commitFailureDatabase.exec(`
        DROP TRIGGER fail_reset_delete;
        CREATE TABLE ResetCommitFailure (parentId TEXT NOT NULL, FOREIGN KEY(parentId) REFERENCES LearnerProfile(id) DEFERRABLE INITIALLY DEFERRED);
        CREATE TRIGGER fail_reset_commit BEFORE DELETE ON "StudySession" BEGIN INSERT INTO ResetCommitFailure(parentId) VALUES ('missing-learner'); END;
      `);
    } finally {
      commitFailureDatabase.close();
    }
    await expect(resetLearningProgress(resetClient!)).rejects.toThrow();
    await expectResetRowsIntact(observerClient!);
    const allBackups = backupFiles();
    expect(allBackups).toHaveLength(2);
    for (const backupPath of allBackups) {
      expect(JSON.parse(readFileSync(backupPath, 'utf8')).sessions.map((row: { id: string }) => row.id)).toEqual(['session-local']);
    }
    expect(allBackups.some((backupPath) => backupPath.endsWith('.tmp'))).toBe(false);
    await expectHealthyDatabase(observerClient!);
  }, 30_000);
});
