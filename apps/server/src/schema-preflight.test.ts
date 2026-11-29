import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { preflightDatabase } from './schema-preflight';

const projectRoot = path.resolve(__dirname, '../../..');
const appliedMigrations = [
  '0001_init',
  '0002_content_fts',
  '0003_shadowing',
  '0004_study_plan_jobs',
  '0005_quality_contracts',
];
const revisionMigration = '0006_writing_draft_revision';
const fixtureRoots: string[] = [];

type FixtureOptions = { recordRevisionMigration?: boolean; addRevisionColumn?: boolean; createFile?: boolean };

function createFixture(options: FixtureOptions = {}): { root: string; databasePath: string } {
  const root = mkdtempSync(path.join(tmpdir(), 'ieos-schema-preflight-'));
  fixtureRoots.push(root);
  const databasePath = path.join(root, 'fixture.db');
  if (!options.createFile) return { root, databasePath };

  const database = new DatabaseSync(databasePath);
  try {
    for (const migration of appliedMigrations) {
      database.exec(readFileSync(path.join(projectRoot, 'prisma', 'migrations', migration, 'migration.sql'), 'utf8'));
    }
    if (options.addRevisionColumn) {
      database.exec(readFileSync(path.join(projectRoot, 'prisma', 'migrations', revisionMigration, 'migration.sql'), 'utf8'));
    }
    database.exec(`
      CREATE TABLE "_prisma_migrations" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "checksum" TEXT NOT NULL,
        "finished_at" DATETIME,
        "migration_name" TEXT NOT NULL,
        "logs" TEXT,
        "rolled_back_at" DATETIME,
        "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
      );
    `);
    const insertMigration = database.prepare(`
      INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
      VALUES (?, ?, ?, ?, 1)
    `);
    const recorded = options.recordRevisionMigration ? [...appliedMigrations, revisionMigration] : appliedMigrations;
    for (const [index, migration] of recorded.entries()) {
      insertMigration.run(`fixture-migration-${index}`, '0'.repeat(64), '2026-01-01T00:00:00.000Z', migration);
    }
  } finally {
    database.close();
  }
  return { root, databasePath };
}

function datasourceUrl(databasePath: string): string {
  return `file:${databasePath.replace(/\\/g, '/')}`;
}

async function expectDatabaseTargetsFixture(prisma: PrismaClient, fixture: { root: string; databasePath: string }): Promise<void> {
  const databases = await prisma.$queryRawUnsafe<{ name: string; file: string }[]>('PRAGMA database_list');
  const main = databases.find((database) => database.name === 'main');
  expect(main).toBeDefined();
  if (!main) throw new Error('SQLite main database was not listed');
  expect(path.resolve(main.file)).toBe(path.resolve(fixture.databasePath));
  expect(path.relative(fixture.root, path.resolve(main.file))).not.toMatch(/^\.\.(?:[\\/]|$)|^[\\/]/);
}

async function withPrismaFixture(fixture: { root: string; databasePath: string }, check: (prisma: PrismaClient) => Promise<void>): Promise<void> {
  const prisma = new PrismaClient({ datasourceUrl: datasourceUrl(fixture.databasePath) });
  try {
    await check(prisma);
  } finally {
    await prisma.$disconnect();
    rmSync(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

afterEach(() => {
  for (const root of fixtureRoots.splice(0)) rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('database schema preflight', () => {
  it('rejects migration 0005 before profile or session side effects', async () => {
    const fixture = createFixture({ createFile: true });
    await withPrismaFixture(fixture, async (prisma) => {
      await expect(preflightDatabase(prisma, fixture.databasePath)).rejects.toThrow(revisionMigration);
      await expectDatabaseTargetsFixture(prisma, fixture);
      await expect(prisma.learnerProfile.count()).resolves.toBe(0);
      await expect(prisma.studySession.count()).resolves.toBe(0);
    });
  });

  it('rejects a recorded 0006 migration when the revision column is missing', async () => {
    const fixture = createFixture({ createFile: true, recordRevisionMigration: true });
    await withPrismaFixture(fixture, async (prisma) => {
      await expect(preflightDatabase(prisma, fixture.databasePath)).rejects.toThrow(/WritingSubmission\.revision/);
      await expectDatabaseTargetsFixture(prisma, fixture);
    });
  });

  it('accepts a schema after migration 0006', async () => {
    const fixture = createFixture({ createFile: true, recordRevisionMigration: true, addRevisionColumn: true });
    await withPrismaFixture(fixture, async (prisma) => {
      await expect(preflightDatabase(prisma, fixture.databasePath)).resolves.toBeUndefined();
      await expectDatabaseTargetsFixture(prisma, fixture);
    });
  });

  it('rejects a missing database without creating the file', async () => {
    const fixture = createFixture();
    await withPrismaFixture(fixture, async (prisma) => {
      await expect(preflightDatabase(prisma, fixture.databasePath)).rejects.toThrow(/Database file is missing/);
      expect(existsSync(fixture.databasePath)).toBe(false);
    });
  });

  it('resolves DATABASE_URL to the existing Prisma target without connecting', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ieos-database-url-'));
    fixtureRoots.push(root);
    const databasePath = path.join(root, 'configured database.sqlite');
    const previousRoot = process.env.IEOS_ROOT;
    const previousUrl = process.env.DATABASE_URL;
    process.env.IEOS_ROOT = root;
    // Prisma file: paths are raw, not WHATWG percent-encoded URLs.
    process.env.DATABASE_URL = `file:${databasePath.replace(/\\/g, '/')}`;
    vi.resetModules();
    try {
      const { databaseFilePath, prisma } = await import('./db/client');
      expect(databaseFilePath).toBe(databasePath);
      expect(existsSync(databasePath)).toBe(false);
      await prisma.$disconnect();
    } finally {
      if (previousRoot === undefined) delete process.env.IEOS_ROOT;
      else process.env.IEOS_ROOT = previousRoot;
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
      vi.resetModules();
    }
  });
});
