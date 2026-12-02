import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it } from 'vitest';
import { importCambridge8Test1 } from './import_cambridge_8_test1_mock';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore transient Windows SQLite file-lock cleanup errors
      }
    }
  }
});

describe('importCambridge8Test1', () => {
  it('imports all 85 exercises for cambridge-8-test-1 into an isolated SQLite copy', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'ieos-cam8-test1-'));
    tempDirs.push(tempDir);

    const sourceDb = path.resolve(__dirname, '..', 'data', 'ielts.db');
    const tempDb = path.join(tempDir, 'ielts.db');
    copyFileSync(sourceDb, tempDb);

    const prisma = new PrismaClient({
      datasources: { db: { url: `file:${tempDb.replace(/\\/g, '/')}` } },
    });

    try {
      const summary = await importCambridge8Test1(prisma, path.resolve(__dirname, '..'), { dryRun: false });
      expect(summary.formId).toBe('cambridge-8-test-1');
      expect(summary.rows).toBe(85);
      expect(summary.blockers).toEqual([]);
      expect(summary.counts).toEqual({
        LISTENING: 40,
        READING: 40,
        WRITING: 2,
        SPEAKING: 3,
      });

      const exercises = await prisma.exercise.findMany({
        where: { externalId: { startsWith: 'mock:cambridge-8-test-1:' } },
      });
      expect(exercises).toHaveLength(85);
    } finally {
      await prisma.$disconnect();
    }
  }, 30_000);
});
