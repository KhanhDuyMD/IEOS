import express from 'express';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { attachLocalContentRoutes, attachWebRoutes } from './main';

describe('health endpoint', () => {
  it('returns ok without database access', async () => {
    const response = await request(createApp({} as never)).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});

describe('learning progress reset', () => {
  it('requires exact confirmation before touching the database', async () => {
    const response = await request(createApp({} as never))
      .post('/api/v1/profile/reset')
      .send({ confirmation: 'RESET_PROFILE' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('latest Diagnostic endpoint', () => {
  it('keeps the result envelope consumed by the web store', async () => {
    const diagnosticId = 'diagnostic-fixture';
    const prisma = {
      learnerProfile: { upsert: vi.fn().mockResolvedValue({ targetListeningBand: 6.5, targetReadingBand: 6.5, targetWritingBand: 6.5, targetSpeakingBand: 6.5 }) },
      skillState: { upsert: vi.fn().mockResolvedValue({}) },
      modelProfile: { upsert: vi.fn().mockResolvedValue({}) },
      studySession: {
        findMany: vi.fn().mockResolvedValue([{
          skill: 'LISTENING',
          completedAt: new Date('2026-09-18T00:00:00.000Z'),
          metadataJson: JSON.stringify({ diagnosticId }),
          attempts: [{ isCorrect: true, draftNumber: 1 }],
        }]),
      },
    };

    const response = await request(createApp(prisma as never)).get('/api/v1/diagnostic/latest');

    expect(response.status).toBe(200);
    expect(response.body.result).toMatchObject({ groupId: diagnosticId, status: 'COMPLETED', scored: 1, total: 1 });
    expect(response.body.result.items).toEqual([{ skill: 'LISTENING', isCorrect: true, feedback: 'Đúng.' }]);
  });
});

describe('local content routes', () => {
  it('serves catalog-backed media with content types and byte ranges only', async () => {
    const tempRoot = await mkdtemp(path.join(tmpdir(), 'ieos-local-content-'));
    try {
      const approvedRoot = path.join(tempRoot, 'approved');
      const audioPath = path.join(approvedRoot, 'audio', 'fixture.mp3');
      const passagePath = path.join(approvedRoot, 'passage.pdf');
      const outsidePath = path.join(tempRoot, 'outside.txt');
      await mkdir(path.dirname(audioPath), { recursive: true });
      await writeFile(audioPath, Buffer.from('0123456789'));
      await writeFile(passagePath, Buffer.from('%PDF-1.7\npassage'));
      await writeFile(outsidePath, 'must-not-be-served');
      const catalogPath = path.join(tempRoot, 'source_catalog.json');
      await writeFile(catalogPath, JSON.stringify({
        roots: { ielts: approvedRoot },
        files: [
          { sourceId: 'src-audio', rootId: 'ielts', relativePath: 'audio/fixture.mp3', absolutePath: audioPath, kind: 'audio', extension: '.mp3', bytes: 10 },
          { sourceId: 'src-passage', rootId: 'ielts', relativePath: 'passage.pdf', absolutePath: passagePath, kind: 'pdf', extension: '.pdf', bytes: 16 },
          { sourceId: 'src-missing', rootId: 'ielts', relativePath: 'missing.mp3', absolutePath: path.join(approvedRoot, 'missing.mp3'), kind: 'audio', extension: '.mp3' },
          { sourceId: 'src-outside', rootId: 'ielts', relativePath: '../outside.txt', absolutePath: outsidePath, kind: 'audio', extension: '.mp3', bytes: 17 },
        ],
      }));

      const app = express();
      attachLocalContentRoutes(app, catalogPath);

      const audio = await request(app).get('/api/v1/local-content/src-audio');
      expect(audio.status).toBe(200);
      expect(audio.headers['content-type']).toBe('audio/mpeg');
      expect(audio.headers['accept-ranges']).toBe('bytes');
      expect(audio.body).toEqual(Buffer.from('0123456789'));

      const range = await request(app).get('/api/v1/local-content').query({ ref: 'audio/fixture.mp3' }).set('Range', 'bytes=2-5');
      expect(range.status).toBe(206);
      expect(range.headers['content-range']).toBe('bytes 2-5/10');
      expect(range.body).toEqual(Buffer.from('2345'));

      const invalidRange = await request(app).get('/api/v1/local-content/src-audio').set('Range', 'bytes=20-30');
      expect(invalidRange.status).toBe(416);
      expect(invalidRange.headers['content-range']).toBe('bytes */10');

      const passage = await request(app).get('/api/v1/local-content').query({ sourceId: 'src-passage' });
      expect(passage.status).toBe(200);
      expect(passage.headers['content-type']).toBe('application/pdf');

      for (const ref of ['../outside.txt', 'missing.mp3']) {
        const response = await request(app).get('/api/v1/local-content').query({ ref });
        expect(response.status).toBe(404);
        expect(response.text).not.toContain('must-not-be-served');
      }
      expect((await request(app).get('/api/v1/local-content/src-missing')).status).toBe(404);
      expect((await request(app).get('/api/v1/local-content/src-outside')).status).toBe(404);
      expect((await request(app).get('/api/v1/local-content')).status).toBe(400);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('does not use SPA fallback for API or missing asset paths', async () => {
    const tempRoot = await mkdtemp(path.join(tmpdir(), 'ieos-web-'));
    try {
      await mkdir(path.join(tempRoot, 'assets'), { recursive: true });
      await writeFile(path.join(tempRoot, 'index.html'), 'SPA_INDEX');
      await writeFile(path.join(tempRoot, 'assets', 'app-abc.js'), 'console.log(1);');
      const app = express();
      attachWebRoutes(app, tempRoot);

      const api = await request(app).get('/api/v1/local-content').set('Accept', 'text/html');
      expect(api.status).toBe(404);
      expect(api.text).not.toContain('SPA_INDEX');

      const asset = await request(app).get('/assets/missing.js').set('Accept', 'text/html');
      expect(asset.status).toBe(404);
      expect(asset.text).not.toContain('SPA_INDEX');

      const cachedAsset = await request(app).get('/assets/app-abc.js');
      expect(cachedAsset.status).toBe(200);
      expect(cachedAsset.headers['cache-control']).toContain('max-age=31536000');
      expect(cachedAsset.headers['cache-control']).toContain('immutable');

      const page = await request(app).get('/learn').set('Accept', 'text/html');
      expect(page.status).toBe(200);
      expect(await readFile(path.join(tempRoot, 'index.html'), 'utf8')).toBe(page.text);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
