import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it } from 'vitest';
import { importCambridgeMock } from './import_cambridge_mock';

const root = path.resolve(__dirname, '..');
const tempDirs: string[] = [];

function createIsolatedSqliteDb(): { databaseUrl: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'ieos-cam-mock-test-'));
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
  return { databaseUrl: `file:${dbPath.replace(/\\/g, '/')}` };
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

describe('Parameterized Cambridge mock importer', () => {
  it('validates dry-run manifests and imports idempotently into an isolated SQLite database', async () => {
    const { databaseUrl } = createIsolatedSqliteDb();
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    const manifests = [
      'content/forms/source-expansion-20261206-cambridge3-test2/cambridge-3-test-2.json',
      'content/forms/source-expansion-20261206-cambridge14-test2/cambridge-14-test-2.json',
    ];
    try {
      for (const manifest of manifests) {
        const dry = await importCambridgeMock(prisma, manifest, root, { dryRun: true });
        expect(dry.dryRun).toBe(true);
        expect(dry.rows).toBe(85);
        expect(dry.blockers).toEqual([]);

        const first = await importCambridgeMock(prisma, manifest, root, { dryRun: false });
        expect(first.dryRun).toBe(false);
        expect(first.rows).toBe(85);
        expect(first.blockers).toEqual([]);

        const second = await importCambridgeMock(prisma, manifest, root, { dryRun: false });
        expect(second.rows).toBe(85);
        expect(second.blockers).toEqual([]);
      }
      const total = await prisma.exercise.count();
      expect(total).toBe(170);
    } finally {
      await prisma.$disconnect();
    }
  }, 20_000);
});
