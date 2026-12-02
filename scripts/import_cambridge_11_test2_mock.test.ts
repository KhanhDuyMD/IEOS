import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { parsePairInEitherOrderKey } from '../packages/core/src/mock-scoring';
import { afterEach, describe, expect, it } from 'vitest';
import { importCambridge11Test2, mapCandidate, sourceRights } from './import_cambridge_11_test2_mock';

const root = path.resolve(__dirname, '..');
const tempDirs: string[] = [];

function createIsolatedSqliteDb(): { dbPath: string; databaseUrl: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'ieos-cam11-t2-test-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'test.db');
  const db = new DatabaseSync(dbPath);
  try {
    const migrationsDir = path.join(root, 'prisma', 'migrations');
    const folders = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const folder of folders) {
      const sql = readFileSync(path.join(migrationsDir, folder, 'migration.sql'), 'utf8');
      db.exec(sql);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS "ContentSource" (
        "id" TEXT NOT NULL PRIMARY KEY, "catalogSourceId" TEXT NOT NULL, "title" TEXT NOT NULL,
        "author" TEXT, "publisher" TEXT, "edition" TEXT, "sourceKind" TEXT NOT NULL, "sourcePath" TEXT, "sha256" TEXT,
        "rightsStatus" TEXT NOT NULL DEFAULT 'UNKNOWN', "storagePolicy" TEXT NOT NULL DEFAULT 'DERIVED_ONLY',
        "licenseName" TEXT, "licenseUrl" TEXT, "rightsNote" TEXT, "metadataJson" TEXT NOT NULL DEFAULT '{}',
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "ContentSource_catalogSourceId_key" ON "ContentSource"("catalogSourceId");
      ALTER TABLE "Exercise" ADD COLUMN "externalId" TEXT;
      ALTER TABLE "Exercise" ADD COLUMN "lessonId" TEXT;
      ALTER TABLE "Exercise" ADD COLUMN "contentSourceId" TEXT REFERENCES ContentSource(id) ON DELETE SET NULL ON UPDATE CASCADE;
      ALTER TABLE "Exercise" ADD COLUMN "rubricJson" TEXT NOT NULL DEFAULT '{}';
      ALTER TABLE "Exercise" ADD COLUMN "provenanceJson" TEXT NOT NULL DEFAULT '{}';
      CREATE UNIQUE INDEX IF NOT EXISTS "Exercise_externalId_key" ON "Exercise"("externalId");
    `);
  } finally {
    db.close();
  }
  return { dbPath, databaseUrl: `file:${dbPath.replaceAll('\\', '/')}` };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore transient Windows file locks on temp SQLite cleanup.
    }
  }
});

describe('Cambridge 11 Test 2 Mock importer', () => {
  it('maps all 85 items including PAIR_IN_EITHER_ORDER and ALTERNATIVES keys', async () => {
    const candidate = JSON.parse(await readFile(path.join(root, 'content/forms/source-expansion-20261130-cambridge11-test2/cambridge-11-test-2.json'), 'utf8'));
    const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8'));
    const { rows, sourceFiles } = mapCandidate(candidate, catalog.files);
    const findRow = (skill: string, suffix: string) => rows.find((row) => row.externalId === `mock:cambridge-11-test-2:${skill}:${suffix}`)!;
    const counts = Object.fromEntries(['LISTENING', 'READING', 'WRITING', 'SPEAKING'].map((skill) => [skill, rows.filter((row) => row.skill === skill).length]));

    expect(counts).toEqual({ LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 });
    expect(sourceFiles).toHaveLength(5);
    expect(rows.every((row) => Boolean(row.promptMarkdown.trim()))).toBe(true);

    expect(JSON.parse(findRow('LISTENING', '01').payloadJson)).toMatchObject({
      formId: 'cambridge-11-test-2',
      audioRef: 'src-29f64ccbb5697ec4',
      audioSourceId: 'src-29f64ccbb5697ec4',
    });
    expect(JSON.parse(findRow('LISTENING', '03').answerKeyJson).answer).toBe('PE9 7QT');
    expect(JSON.parse(findRow('LISTENING', '09').answerKeyJson).answer).toEqual(['4.30', '4.30 pm', 'half past four']);
    expect(JSON.parse(findRow('LISTENING', '17').payloadJson)).toMatchObject({ passagePdfPages: [37] });
    expect(JSON.parse(findRow('READING', '09').answerKeyJson).answer).toEqual(['frame', 'lifting frame']);
    expect(JSON.parse(findRow('READING', '12').answerKeyJson).answer).toEqual(['cradle', 'lifting cradle']);

    for (const [skill, suffixes, expected] of [
      ['LISTENING', ['11', '12'], ['A', 'B']],
      ['LISTENING', ['13', '14'], ['B', 'D']],
      ['LISTENING', ['15', '16'], ['C', 'E']],
      ['LISTENING', ['27', '28'], ['A', 'D']],
      ['LISTENING', ['29', '30'], ['C', 'E']],
      ['READING', ['25', '26'], ['B', 'C']],
    ] as const) {
      for (const suffix of suffixes) {
        const key = JSON.parse(findRow(skill, suffix).answerKeyJson);
        const parsed = parsePairInEitherOrderKey(key);
        expect(parsed).not.toBeNull();
        expect(parsed?.expectedPair).toEqual(expected);
      }
    }

    expect(JSON.parse(findRow('READING', '01').payloadJson)).toMatchObject({
      passageRef: 'CAMBRIDGE IELTS/CAMBRIDGE 11/Cambridge-IELTS-11-Academic.pdf',
      passagePdfPages: [42, 43],
    });
    expect(JSON.parse(findRow('WRITING', 'TASK_1').payloadJson)).toMatchObject({
      task: 'TASK_1',
      passagePdfPages: [55],
    });
    expect(JSON.parse(findRow('WRITING', 'TASK_1').answerKeyJson)).toEqual({});
    expect(JSON.parse(findRow('SPEAKING', 'PART_1').answerKeyJson)).toEqual({});

    const brokenAudio = JSON.parse(JSON.stringify(candidate));
    brokenAudio.sources.localAudio['1'].sha256 = '0'.repeat(64);
    expect(() => mapCandidate(brokenAudio, catalog.files)).toThrow('does not match the catalog and local-only rights');
  });

  it('imports idempotently into an isolated SQLite database without duplicating rows', { timeout: 30_000 }, async () => {
    const { dbPath, databaseUrl } = createIsolatedSqliteDb();
    const client = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    try {
      const first = await importCambridge11Test2(client, root, { dryRun: false });
      expect(first.blockers).toEqual([]);
      expect(first.rows).toBe(85);
      expect(first.counts).toEqual({ LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 });

      const second = await importCambridge11Test2(client, root, { dryRun: false });
      expect(second.blockers).toEqual([]);
      expect(second.rows).toBe(85);

      const exerciseCount = await client.exercise.count();
      const sourceCount = await client.contentSource.count();
      expect(exerciseCount).toBe(85);
      expect(sourceCount).toBe(5);
    } finally {
      await client.$disconnect();
    }

    const checkDb = new DatabaseSync(dbPath);
    try {
      const integrity = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      const fk = checkDb.prepare('PRAGMA foreign_key_check').all();
      expect(integrity.integrity_check).toBe('ok');
      expect(fk).toEqual([]);
    } finally {
      checkDb.close();
    }
  });

  it('applies local rights override only to scoped roots', () => {
    const rights = { scopeRoots: ['ielts', 'edmicro'], rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', basis: 'User states rights are held for local-only use.' };
    expect(sourceRights({ sourceId: 'src-pdf', rootId: 'ielts' } as never, rights)).toEqual({
      rightsStatus: 'LICENSED',
      storagePolicy: 'FULL_TEXT_ALLOWED',
      rightsNote: rights.basis,
    });
  });
});
