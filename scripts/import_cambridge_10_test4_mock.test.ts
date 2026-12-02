import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { parsePairInEitherOrderKey } from '../packages/core/src/mock-scoring';
import { afterEach, describe, expect, it } from 'vitest';
import { importCambridge10Test4, mapCandidate, sourceRights } from './import_cambridge_10_test4_mock';

const root = path.resolve(__dirname, '..');
const tempDirs: string[] = [];

function createIsolatedSqliteDb(): { dbPath: string; databaseUrl: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'ieos-cam10-t4-test-'));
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
      // Ignore Windows transient file lock on temp dir cleanup.
    }
  }
});

describe('Cambridge 10 Test 4 Mock importer', () => {
  it('maps all 85 items including PAIR_IN_EITHER_ORDER and ALTERNATIVES keys', async () => {
    const candidate = JSON.parse(await readFile(path.join(root, 'content/forms/source-expansion-20261130-cambridge10-test4/cambridge-10-test-4.json'), 'utf8'));
    const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8'));
    const { rows, sourceFiles } = mapCandidate(candidate, catalog.files);
    const findRow = (skill: string, suffix: string) => rows.find((row) => row.externalId === `mock:cambridge-10-test-4:${skill}:${suffix}`)!;
    const counts = Object.fromEntries(['LISTENING', 'READING', 'WRITING', 'SPEAKING'].map((skill) => [skill, rows.filter((row) => row.skill === skill).length]));

    expect(counts).toEqual({ LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 });
    expect(sourceFiles).toHaveLength(6);
    expect(rows.every((row) => Boolean(row.promptMarkdown.trim()))).toBe(true);

    expect(JSON.parse(findRow('LISTENING', '01').payloadJson)).toMatchObject({
      formId: 'cambridge-10-test-4',
      audioRef: candidate.sources.localAudio['1'].sourceId,
      audioSourceId: candidate.sources.localAudio['1'].sourceId,
    });
    expect(JSON.parse(findRow('LISTENING', '04').answerKeyJson).answer).toEqual(['morning', 'mornings']);
    expect(JSON.parse(findRow('LISTENING', '20').answerKeyJson).answer).toEqual(['ladder', 'ladders']);
    expect(JSON.parse(findRow('READING', '02').answerKeyJson).answer).toEqual(['10 times', 'ten times', '10', 'ten']);
    expect(JSON.parse(findRow('READING', '18').answerKeyJson).answer).toEqual(['negative emotions', 'negative feelings', 'feelings']);

    for (const [suffixes, expected] of [
      [['21', '22'], ['A', 'E']],
      [['23', '24'], ['B', 'C']],
    ] as const) {
      for (const suffix of suffixes) {
        const key = JSON.parse(findRow('LISTENING', suffix).answerKeyJson);
        const parsed = parsePairInEitherOrderKey(key);
        expect(parsed).not.toBeNull();
        expect(parsed?.expectedPair).toEqual(expected);
      }
    }

    expect(JSON.parse(findRow('READING', '01').payloadJson)).toMatchObject({
      passageRef: 'Edmicro IELTS - Tài liệu học viên/Sách đề IELTS Cambridge/Cambridge 10/Cambridge IELTS 10.pdf',
      passagePdfPages: [89, 90],
    });
    expect(JSON.parse(findRow('WRITING', 'TASK_1').payloadJson)).toMatchObject({
      task: 'TASK_1',
      passagePdfPages: [102],
    });
    expect(JSON.parse(findRow('WRITING', 'TASK_1').answerKeyJson)).toEqual({});
    expect(JSON.parse(findRow('SPEAKING', 'PART_1').answerKeyJson)).toEqual({});

    const brokenMember = JSON.parse(JSON.stringify(candidate));
    brokenMember.sources.audioArchive.members['1'].memberSha256 = '0'.repeat(64);
    expect(() => mapCandidate(brokenMember, catalog.files)).toThrow('does not match the catalog and local-only rights');
  });

  it('imports idempotently into an isolated SQLite database without duplicating rows', async () => {
    const { dbPath, databaseUrl } = createIsolatedSqliteDb();
    const client = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    try {
      const first = await importCambridge10Test4(client, root, { dryRun: false });
      expect(first.blockers).toEqual([]);
      expect(first.rows).toBe(85);
      expect(first.counts).toEqual({ LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 });

      const second = await importCambridge10Test4(client, root, { dryRun: false });
      expect(second.blockers).toEqual([]);
      expect(second.rows).toBe(85);

      const exerciseCount = await client.exercise.count();
      const sourceCount = await client.contentSource.count();
      expect(exerciseCount).toBe(85);
      expect(sourceCount).toBe(6);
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
  }, 30_000);

  it('applies local rights override only to scoped roots', () => {
    const rights = { scopeRoots: ['ielts', 'edmicro'], rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', basis: 'User states rights are held for local-only use.' };
    expect(sourceRights({ sourceId: 'src-pdf', rootId: 'edmicro' } as never, rights)).toEqual({
      rightsStatus: 'LICENSED',
      storagePolicy: 'FULL_TEXT_ALLOWED',
      rightsNote: rights.basis,
    });
  });
});
