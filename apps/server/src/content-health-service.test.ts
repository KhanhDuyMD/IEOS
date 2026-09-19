import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { createApp } from './app';
import { getContentHealth } from './content-health-service';

function prismaFixture(lessons: unknown[] = [], exercises: unknown[] = [], sources: unknown[] = []): PrismaClient {
  return {
    lesson: { findMany: vi.fn().mockResolvedValue(lessons) },
    exercise: { findMany: vi.fn().mockResolvedValue(exercises) },
    contentSource: { findMany: vi.fn().mockResolvedValue(sources) },
  } as unknown as PrismaClient;
}

async function writeCatalog(root: string, files: unknown[]): Promise<string> {
  const catalogPath = path.join(root, 'content', 'source_catalog.json');
  await mkdir(path.dirname(catalogPath), { recursive: true });
  await writeFile(catalogPath, JSON.stringify({ roots: { ielts: root }, files }));
  return catalogPath;
}

describe('content health', () => {
  it('counts content and checks local media without network access', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'ieos-content-health-'));
    try {
      const audioPath = path.join(root, 'audio', 'ok.wav');
      await mkdir(path.dirname(audioPath), { recursive: true });
      await writeFile(audioPath, 'abc');
      const catalogPath = await writeCatalog(root, [
        { sourceId: 'audio-ok', rootId: 'ielts', relativePath: 'audio/ok.wav', absolutePath: audioPath, kind: 'audio', bytes: 3 },
        { sourceId: 'audio-missing', rootId: 'ielts', relativePath: 'audio/missing.wav', absolutePath: path.join(root, 'audio', 'missing.wav'), kind: 'audio' },
      ]);
      const source = { id: 'source-1', catalogSourceId: 'catalog-1', title: 'Fixture', rightsStatus: 'OPEN_LICENSE', storagePolicy: 'DERIVED_ONLY' };
      const prisma = prismaFixture(
        [{ id: 'lesson-1', skill: 'LISTENING', title: 'Lesson', bodyMarkdown: 'Body', contentSourceId: source.id, provenanceJson: '{"sourceIds":["catalog-1"]}' }],
        [
          { id: 'exercise-1', skill: 'LISTENING', title: 'Audio', promptMarkdown: 'Prompt', lessonId: 'lesson-1', contentSourceId: source.id, payloadJson: JSON.stringify({ metadata: { media: { kind: 'audio', url: '/api/v1/local-content?ref=audio/ok.wav', transcript: 'text' } } }), answerKeyJson: '{}', provenanceJson: '{"sourceIds":["catalog-1"]}' },
          { id: 'exercise-2', skill: 'READING', title: 'Missing', promptMarkdown: 'Prompt', lessonId: null, contentSourceId: source.id, payloadJson: JSON.stringify({ metadata: { media: { kind: 'audio', url: '/api/v1/local-content?ref=audio/missing.wav', transcript: 'text' } } }), answerKeyJson: '{}', provenanceJson: '{"sourceIds":["catalog-1"]}' },
          { id: 'exercise-3', skill: 'LISTENING', title: 'Script', promptMarkdown: 'Prompt', lessonId: null, contentSourceId: source.id, payloadJson: JSON.stringify({ metadata: { media: { kind: 'audio-script', url: null, transcript: 'script' } } }), answerKeyJson: '{}', provenanceJson: '{"sourceIds":["catalog-1"]}' },
        ],
        [source],
      );
      const readFileMock = vi.fn((filePath: string) => readFile(filePath, 'utf8'));
      const statMock = vi.fn((filePath: string) => stat(filePath));

      const report = await getContentHealth(prisma, { catalogPath, fs: { readFile: readFileMock, stat: statMock } });

      expect(report.lessons).toMatchObject({ total: 1, bySkill: { LISTENING: 1 } });
      expect(report.exercises).toMatchObject({ total: 3, bySkill: { LISTENING: 2, READING: 1 } });
      expect(report.sources).toMatchObject({ total: 1, byRightsStatus: { OPEN_LICENSE: 1 }, byStoragePolicy: { DERIVED_ONLY: 1 } });
      expect(report.provenance).toMatchObject({ lessons: { present: 1 }, exercises: { present: 3 }, sourceIds: 1 });
      expect(report.media).toMatchObject({ total: 3, localCandidates: 2, externalCandidates: 0, missingFile: 1, non200Candidates: 1, audioScript: 1, pending: 1, networkChecks: 'SKIPPED' });
      expect(report.media.errors[0]).toMatchObject({ code: 'MISSING_FILE', id: 'exercise-2' });
      expect(report.validation).toMatchObject({ status: 'FAIL', mode: 'DETERMINISTIC_LOCAL', visualRuntimeValidation: 'NOT_CHECKED' });
      expect(readFileMock).toHaveBeenCalledTimes(1);
      expect(statMock).toHaveBeenCalledTimes(2);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('serves route without local-data initialization or writes', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'ieos-content-health-route-'));
    const previousRoot = process.env.IEOS_ROOT;
    try {
      await writeCatalog(root, []);
      process.env.IEOS_ROOT = root;
      const response = await request(createApp(prismaFixture())).get('/api/v1/content/health');
      expect(response.status).toBe(200);
      expect(response.body.lessons.total).toBe(0);
      expect(response.body.exercises.total).toBe(0);
      expect(response.body.sources.total).toBe(0);
    } finally {
      if (previousRoot === undefined) delete process.env.IEOS_ROOT;
      else process.env.IEOS_ROOT = previousRoot;
      await rm(root, { recursive: true, force: true });
    }
  });
});
