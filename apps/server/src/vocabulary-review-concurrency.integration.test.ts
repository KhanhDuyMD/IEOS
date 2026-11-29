import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it } from 'vitest';
import { reviewVocabulary, reviewErrorPattern } from './repositories';
import { config } from './config';
import { submitVocabularyReview } from './vocabulary-review';

const projectRoot = resolve(__dirname, '../../..');
const fixtures: Array<{ root: string; clients: [PrismaClient, PrismaClient] }> = [];

function createDatabase() {
  const root = mkdtempSync(join(tmpdir(), 'ieos-vocabulary-concurrency-'));
  const databasePath = join(root, 'vocabulary.db');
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
  const fixture = { root, clients: [new PrismaClient({ datasourceUrl }), new PrismaClient({ datasourceUrl })] as [PrismaClient, PrismaClient] };
  fixtures.push(fixture);
  return fixture;
}

function synchronizeFirstRead(client: PrismaClient, arrive: () => Promise<void>) {
  let firstRead = true;
  return {
    vocabularyItem: {
      findFirst: async (args: Prisma.VocabularyItemFindFirstArgs) => {
        const row = await client.vocabularyItem.findFirst(args);
        if (firstRead) {
          firstRead = false;
          await arrive();
        }
        return row;
      },
      update: (args: Prisma.VocabularyItemUpdateArgs) => client.vocabularyItem.update(args),
      updateMany: (args: Prisma.VocabularyItemUpdateManyArgs) => client.vocabularyItem.updateMany(args),
    },
  };
}

function synchronizeFirstErrorPatternRead(client: PrismaClient, arrive: () => Promise<void>) {
  let firstRead = true;
  return {
    errorPattern: {
      findFirst: async (args: Prisma.ErrorPatternFindFirstArgs) => {
        const row = await client.errorPattern.findFirst(args);
        if (firstRead) {
          firstRead = false;
          await arrive();
        }
        return row;
      },
      updateMany: (args: Prisma.ErrorPatternUpdateManyArgs) => client.errorPattern.updateMany(args),
    },
  };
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

afterEach(async () => {
  for (const fixture of fixtures.splice(0)) {
    await Promise.all(fixture.clients.map((client) => client.$disconnect()));
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

describe('Vocabulary review SQLite concurrency', () => {
  it('applies cloze and repository transitions to latest state across two clients', async () => {
    const fixture = createDatabase();
    const [first, second] = fixture.clients;
    await Promise.all([first.$connect(), second.$connect()]);
    await Promise.all([expectIsolatedDatabase(first, fixture.root), expectIsolatedDatabase(second, fixture.root)]);
    await first.learnerProfile.create({ data: { id: config.learnerId, displayName: 'Vocabulary concurrency fixture' } });
    await first.vocabularyItem.create({
      data: { id: 'vocabulary-1', learnerId: config.learnerId, lemma: 'sustainable', definition: 'able to continue', status: 'RECOGNISED', masteryScore: 0.1 },
    });

    let waiting = 0;
    let release!: () => void;
    const bothRead = new Promise<void>((resolveReads) => { release = resolveReads; });
    const arrive = async () => {
      waiting++;
      if (waiting === 2) release();
      await bothRead;
    };

    await Promise.all([
      submitVocabularyReview(synchronizeFirstRead(first, arrive) as never, 'vocabulary-1', { answer: 'sustainable' }, new Date('2026-09-16T00:00:00.000Z')),
      reviewVocabulary(synchronizeFirstRead(second, arrive) as never, 'vocabulary-1', true, true),
    ]);

    const saved = await first.vocabularyItem.findUniqueOrThrow({ where: { id: 'vocabulary-1' } });
    expect(saved.status).toBe('USABLE');
    expect(saved.masteryScore).toBeCloseTo(0.42);
    expect(saved.timesRecalled).toBe(2);
    expect(saved.timesUsedWriting).toBe(1);
  }, 30_000);

  it('produces 0.5 (not 0.25) when two clients concurrently review correct from mastery 0 on a stale read', async () => {
    const fixture = createDatabase();
    const [first, second] = fixture.clients;
    await Promise.all([first.$connect(), second.$connect()]);
    await Promise.all([expectIsolatedDatabase(first, fixture.root), expectIsolatedDatabase(second, fixture.root)]);
    await first.learnerProfile.create({ data: { id: config.learnerId, displayName: 'Error pattern concurrency fixture' } });
    await first.errorPattern.create({
      data: { id: 'error-start-0', learnerId: config.learnerId, skill: 'GRAMMAR', category: 'VERB', subtype: 'TENSE', fingerprint: 'f1', masteryScore: 0, status: 'ACTIVE' },
    });

    let waiting = 0;
    let release!: () => void;
    const bothRead = new Promise<void>((resolveReads) => { release = resolveReads; });
    const arrive = async () => {
      waiting++;
      if (waiting === 2) release();
      await bothRead;
    };

    const before = Date.now();
    await Promise.all([
      reviewErrorPattern(synchronizeFirstErrorPatternRead(first, arrive) as never, 'error-start-0', true),
      reviewErrorPattern(synchronizeFirstErrorPatternRead(second, arrive) as never, 'error-start-0', true),
    ]);
    const after = Date.now();

    const saved = await first.errorPattern.findUniqueOrThrow({ where: { id: 'error-start-0' } });
    expect(saved.masteryScore).toBeCloseTo(0.5);
    expect(saved.status).toBe('IMPROVING');
    expect(saved.nextReviewAt).not.toBeNull();
    expect(saved.nextReviewAt!.getTime()).toBeGreaterThanOrEqual(before + 3 * 24 * 60 * 60 * 1000 - 1_000);
    expect(saved.nextReviewAt!.getTime()).toBeLessThanOrEqual(after + 3 * 24 * 60 * 60 * 1000 + 1_000);
  }, 30_000);

  it.each([
    { label: 'correct first then incorrect', firstWins: true, expectedMastery: 0.2, expectedStatus: 'ACTIVE', expectedDays: 1 },
    { label: 'incorrect first then correct', firstWins: false, expectedMastery: 0.25, expectedStatus: 'IMPROVING', expectedDays: 3 },
  ] as const)('matches valid serial outcome for concurrent correct/incorrect interleaving ($label)', async ({ firstWins, expectedMastery, expectedStatus, expectedDays }) => {
    const fixture = createDatabase();
    const [first, second] = fixture.clients;
    await Promise.all([first.$connect(), second.$connect()]);
    await Promise.all([expectIsolatedDatabase(first, fixture.root), expectIsolatedDatabase(second, fixture.root)]);
    await first.learnerProfile.create({ data: { id: config.learnerId, displayName: 'Error pattern interleaving fixture' } });
    await first.errorPattern.create({
      data: { id: 'error-interleave', learnerId: config.learnerId, skill: 'GRAMMAR', category: 'VERB', subtype: 'TENSE', fingerprint: 'f2', masteryScore: 0.15, status: 'ACTIVE' },
    });

    let waiting = 0;
    let releaseReads!: () => void;
    const bothRead = new Promise<void>((resolveReads) => { releaseReads = resolveReads; });
    const arrive = async () => {
      waiting++;
      if (waiting === 2) releaseReads();
      await bothRead;
    };

    let releaseWinner!: () => void;
    const winnerCommitted = new Promise<void>((resolveWinner) => { releaseWinner = resolveWinner; });
    const wrapClient = (client: PrismaClient, isWinner: boolean) => {
      let firstRead = true;
      let firstUpdate = true;
      return {
        errorPattern: {
          findFirst: async (args: Prisma.ErrorPatternFindFirstArgs) => {
            const row = await client.errorPattern.findFirst(args);
            if (firstRead) {
              firstRead = false;
              await arrive();
            }
            return row;
          },
          updateMany: async (args: Prisma.ErrorPatternUpdateManyArgs) => {
            if (firstUpdate) {
              firstUpdate = false;
              if (!isWinner) await winnerCommitted;
            }
            const result = await client.errorPattern.updateMany(args);
            if (isWinner && result.count === 1) releaseWinner();
            return result;
          },
        },
      };
    };

    const before = Date.now();
    await Promise.all([
      reviewErrorPattern(wrapClient(first, firstWins) as never, 'error-interleave', true),
      reviewErrorPattern(wrapClient(second, !firstWins) as never, 'error-interleave', false),
    ]);
    const after = Date.now();

    const saved = await first.errorPattern.findUniqueOrThrow({ where: { id: 'error-interleave' } });
    expect(saved.masteryScore).toBeCloseTo(expectedMastery);
    expect(saved.status).toBe(expectedStatus);
    expect(saved.nextReviewAt).not.toBeNull();
    const expectedMs = expectedDays * 24 * 60 * 60 * 1000;
    expect(saved.nextReviewAt!.getTime()).toBeGreaterThanOrEqual(before + expectedMs - 1_000);
    expect(saved.nextReviewAt!.getTime()).toBeLessThanOrEqual(after + expectedMs + 1_000);
  }, 30_000);
});
