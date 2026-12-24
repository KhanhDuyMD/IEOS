import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createShadowingClip, saveShadowingAttempt } from './shadowing-service';

const sttHooks = vi.hoisted(() => ({ transcribeLocalAudio: vi.fn() }));

vi.mock('./stt-service', async (importOriginal) => ({
  ...await importOriginal<typeof import('./stt-service')>(),
  transcribeLocalAudio: sttHooks.transcribeLocalAudio,
}));

describe('shadowing service', () => {
  it('creates sentence clips from supplied VTT without network access', async () => {
    const upsert = vi.fn().mockImplementation(async ({ create }: { create: { youtubeVideoId: string; sourceUrl: string; title: string | null; captionsJson: string } }) => ({
      id: 'clip-1',
      youtubeVideoId: create.youtubeVideoId,
      sourceUrl: create.sourceUrl,
      title: create.title,
      captionsJson: create.captionsJson,
      createdAt: new Date('2026-09-16T00:00:00.000Z'),
    }));
    const result = await createShadowingClip({ shadowingClip: { upsert } } as never, {
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      title: 'Practice',
      captionsText: '00:00:01.000 --> 00:00:02.000\nThis is one\n\n00:00:02.000 --> 00:00:03.500\nsentence.\n\n00:00:03.500 --> 00:00:04.500\nNext sentence.',
    });

    expect(result.captions).toEqual([
      { id: 'sentence-1', startMs: 1000, endMs: 3500, text: 'This is one sentence.' },
      { id: 'sentence-2', startMs: 3500, endMs: 4500, text: 'Next sentence.' },
    ]);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId_youtubeVideoId: { learnerId: 'local-learner', youtubeVideoId: 'dQw4w9WgXcQ' } },
    }));
  });

  it('stores an attempt and returns replay reference without requiring STT', async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'ieos-shadowing-service-'));
    const previousRoot = process.env.IEOS_ROOT;
    process.env.IEOS_ROOT = tempRoot;
    try {
      const findFirst = vi.fn().mockResolvedValue({
        id: 'clip-1',
        youtubeVideoId: 'dQw4w9WgXcQ',
        sourceUrl: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Practice',
        captionsJson: JSON.stringify([{ id: 'sentence-1', startMs: 0, endMs: 1000, text: 'Repeat this.' }]),
        createdAt: new Date('2026-09-16T00:00:00.000Z'),
      });
      const create = vi.fn().mockImplementation(async ({ data }: { data: { id: string; clipId: string; captionId: string; targetText: string; audioPath: string } }) => ({
        ...data,
        status: 'ACTIVE',
        audioPath: data.audioPath,
        transcript: null,
        durationMs: null,
        metadataJson: '{}',
      }));
      const update = vi.fn().mockImplementation(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
        id: where.id,
        clipId: 'clip-1',
        captionId: 'sentence-1',
        targetText: 'Repeat this.',
        status: data.status,
        audioPath: 'recordings/shadow-clip-1/test.webm',
        transcript: null,
        durationMs: null,
        metadataJson: '{}',
      }));

      const result = await saveShadowingAttempt(
        { shadowingClip: { findFirst }, shadowingAttempt: { create, update } } as never,
        { clipId: 'clip-1', captionId: 'sentence-1', audio: Buffer.from('audio'), mimeType: 'audio/webm', transcribe: false },
      );

      expect(result).toMatchObject({ clipId: 'clip-1', captionId: 'sentence-1', status: 'COMPLETED', targetText: 'Repeat this.' });
      expect(result.recordingRef).toMatch(/^\/api\/v1\/shadowing\/attempts\/.+\/audio$/);
      expect(create).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'COMPLETED' }) }));
      const audioPath = (create.mock.calls[0]?.[0] as { data: { audioPath: string } }).data.audioPath;
      expect(await readFile(path.join(tempRoot, 'data', audioPath))).toEqual(Buffer.from('audio'));
    } finally {
      if (previousRoot === undefined) delete process.env.IEOS_ROOT;
      else process.env.IEOS_ROOT = previousRoot;
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('keeps recording metadata when transcription fails', async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'ieos-shadowing-service-'));
    const previousRoot = process.env.IEOS_ROOT;
    process.env.IEOS_ROOT = tempRoot;
    try {
      const findFirst = vi.fn().mockResolvedValue({
        id: 'clip-1',
        youtubeVideoId: 'dQw4w9WgXcQ',
        sourceUrl: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Practice',
        captionsJson: JSON.stringify([{ id: 'sentence-1', startMs: 0, endMs: 1000, text: 'Repeat this.' }]),
        createdAt: new Date('2026-09-16T00:00:00.000Z'),
      });
      const create = vi.fn().mockImplementation(async ({ data }: { data: { id: string; clipId: string; captionId: string; targetText: string; audioPath: string; metadataJson: string } }) => ({
        ...data,
        status: 'ACTIVE',
        transcript: null,
        durationMs: null,
      }));
      const update = vi.fn().mockImplementation(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
        id: where.id,
        clipId: 'clip-1',
        captionId: 'sentence-1',
        targetText: 'Repeat this.',
        status: data.status,
        audioPath: 'recordings/shadow-clip-1/test.webm',
        transcript: null,
        durationMs: null,
        metadataJson: data.metadataJson,
      }));
      sttHooks.transcribeLocalAudio.mockRejectedValueOnce(new Error('STT unavailable'));

      const result = await saveShadowingAttempt(
        { shadowingClip: { findFirst }, shadowingAttempt: { create, update } } as never,
        { clipId: 'clip-1', captionId: 'sentence-1', audio: Buffer.from('audio'), mimeType: 'audio/webm', transcribe: true },
      );

      expect(result).toMatchObject({ status: 'FAILED', error: 'STT_FAILED' });
      const createdMetadata = JSON.parse((create.mock.calls[0]?.[0] as { data: { metadataJson: string } }).data.metadataJson) as Record<string, unknown>;
      const updatedMetadata = JSON.parse((update.mock.calls[0]?.[0] as { data: { metadataJson: string } }).data.metadataJson) as Record<string, unknown>;
      expect(updatedMetadata).toEqual({ ...createdMetadata, error: 'STT_FAILED' });
      expect(updatedMetadata).toMatchObject({ contentType: 'audio/webm', bytes: 5, sha256: expect.any(String) });
    } finally {
      if (previousRoot === undefined) delete process.env.IEOS_ROOT;
      else process.env.IEOS_ROOT = previousRoot;
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
