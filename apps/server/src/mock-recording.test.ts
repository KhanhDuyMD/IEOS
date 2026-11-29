import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { mockResponseSchema, type MockSkill } from '@ielts/shared';
import { createApp } from './app';
import { getMockRecording, saveMockRecording, type MockExercise } from './mock-service';
import { mockRecordingMaxBytes } from './stt-service';

type RecordingRow = {
  id: string;
  sessionId: string;
  part: string;
  audioPath: string;
  transcript: string | null;
  durationMs: number | null;
  sttProvider: string | null;
  sttModel: string | null;
  metadataJson: string;
};

function exercise(id: string, skill: MockSkill, exerciseType = `MOCK_${skill}`): MockExercise {
  return { id, skill, exerciseType, title: id, promptMarkdown: id, payloadJson: '{}', answerKeyJson: '{}', provenanceJson: '{}' };
}

const exercises = [
  exercise('l1', 'LISTENING'),
  exercise('r1', 'READING'),
  exercise('w1', 'WRITING', 'TASK_1'),
  exercise('w2', 'WRITING', 'TASK_2'),
  exercise('s1', 'SPEAKING', 'PART_1'),
  exercise('s2', 'SPEAKING', 'PART_2'),
  exercise('s3', 'SPEAKING', 'PART_3'),
];

function makeSession(status = 'ACTIVE') {
  return {
    id: 'mock-session',
    status,
    startedAt: new Date('2026-09-15T00:00:00.000Z'),
    metadataJson: JSON.stringify({
      kind: 'mock',
      version: 'mock-v1',
      durationSeconds: 100,
      expiresAt: '2099-01-01T00:00:00.000Z',
      questionIds: { LISTENING: ['l1'], READING: ['r1'], WRITING: ['w1', 'w2'], SPEAKING: ['s1', 's2', 's3'] },
      exerciseSnapshots: Object.fromEntries((['LISTENING', 'READING', 'WRITING', 'SPEAKING'] as const).map((skill) => [skill, exercises.filter((exercise) => exercise.skill === skill).map((exercise) => ({ ...exercise, optionOrder: [], media: [] }))])),
      response: mockResponseSchema.parse({}),
      lastSavedAt: null,
    }),
  };
}

function makePrisma(session = makeSession(), content: MockExercise[] = exercises) {
  let recording: RecordingRow | null = null;
  const prisma = {
    learnerProfile: { upsert: async () => ({ id: 'local-learner', targetListeningBand: 7, targetReadingBand: 7, targetWritingBand: 7, targetSpeakingBand: 7 }) },
    skillState: { upsert: async () => ({}) },
    modelProfile: { upsert: async () => ({}) },
    studySession: { findFirst: async ({ where }: { where: { id: string; learnerId: string; mode: string } }) => where.id === session.id && where.learnerId === 'local-learner' && where.mode === 'MOCK' ? session : null },
    exercise: { findMany: async () => content },
    speakingRecording: {
      create: async ({ data }: { data: RecordingRow }) => { recording = data; return data; },
      findFirst: async ({ where }: { where: { id: string; sessionId: string } }) => recording?.id === where.id && recording.sessionId === where.sessionId ? recording : null,
    },
  };
  return { prisma: prisma as never, getRecording: () => recording };
}

async function withRoot<T>(callback: (root: string) => Promise<T>): Promise<T> {
  const root = await mkdtemp(path.join(tmpdir(), 'ieos-mock-recording-'));
  const previousRoot = process.env.IEOS_ROOT;
  process.env.IEOS_ROOT = root;
  try {
    return await callback(root);
  } finally {
    if (previousRoot === undefined) delete process.env.IEOS_ROOT;
    else process.env.IEOS_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  }
}

describe('durable Mock Speaking recordings', () => {
  it('validates recording target against the session snapshot after live Exercise content changes', async () => {
    await withRoot(async () => {
      const changedContent = structuredClone(exercises);
      changedContent.find((item) => item.id === 's1')!.exerciseType = 'PART_2';
      const fixture = makePrisma(makeSession(), changedContent);

      const recording = await saveMockRecording(fixture.prisma, {
        sessionId: 'mock-session', exerciseId: 's1', part: 'PART_1', audio: Buffer.from('snapshot-audio'), mimeType: 'audio/webm',
      });

      expect(recording).toMatchObject({ exerciseId: 's1', part: 'PART_1' });
    });
  });

  it('accepts Safari iOS audio/mp4 recordings', async () => {
    await withRoot(async (root) => {
      const fixture = makePrisma();
      const audio = Buffer.from('mock-m4a-audio');
      const response = await request(createApp(fixture.prisma))
        .post('/api/v1/mock/sessions/mock-session/recordings')
        .query({ exerciseId: 's1', part: 'PART_1', transcribe: 'false' })
        .set('Content-Type', 'audio/mp4')
        .send(audio);

      expect(response.status).toBe(201);
      expect(response.body.contentType).toBe('audio/mp4');
      expect(fixture.getRecording()?.audioPath).toMatch(/\.m4a$/);
      expect(await readFile(path.join(root, 'data', fixture.getRecording()?.audioPath ?? ''))).toEqual(audio);
    });
  });

  it('uploads raw audio, persists metadata, and serves owner-scoped ranges', async () => {
    await withRoot(async (root) => {
      const fixture = makePrisma();
      const audio = Buffer.from('mock-webm-audio');
      const response = await request(createApp(fixture.prisma))
        .post('/api/v1/mock/sessions/mock-session/recordings')
        .query({ exerciseId: 's1', part: 'PART_1', transcribe: 'false' })
        .set('Content-Type', 'audio/webm')
        .send(audio);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ exerciseId: 's1', part: 'PART_1', transcript: null, contentType: 'audio/webm', bytes: audio.length });
      const row = fixture.getRecording();
      expect(row).not.toBeNull();
      expect(row?.audioPath).toMatch(/^recordings\/mock-session\/[A-Za-z0-9-]+\.webm$/);
      expect(JSON.parse(row?.metadataJson ?? '{}')).toMatchObject({ exerciseId: 's1', part: 'PART_1', contentType: 'audio/webm', bytes: audio.length });
      expect(await readFile(path.join(root, 'data', row?.audioPath ?? ''))).toEqual(audio);

      const playback = await request(createApp(fixture.prisma)).get(response.body.recordingRef);
      expect(playback.status).toBe(200);
      expect(playback.headers['content-type']).toBe('audio/webm');
      expect(playback.headers['accept-ranges']).toBe('bytes');
      expect(playback.body).toEqual(audio);

      const range = await request(createApp(fixture.prisma)).get(response.body.recordingRef).set('Range', 'bytes=4-7');
      expect(range.status).toBe(206);
      expect(range.headers['content-range']).toBe(`bytes 4-7/${audio.length}`);
      expect(range.body).toEqual(audio.subarray(4, 8));
    });
  });

  it('rejects wrong owner/mode, inactive sessions, mismatched parts, empty, oversized, and unsafe paths', async () => {
    await withRoot(async () => {
      const wrongOwner = {
        studySession: { findFirst: async ({ where }: { where: unknown }) => { expect(where).toMatchObject({ learnerId: 'local-learner', mode: 'MOCK' }); return null; } },
      } as never;
      await expect(saveMockRecording(wrongOwner, { sessionId: 'mock-session', exerciseId: 's1', part: 'PART_1', audio: Buffer.from('x'), mimeType: 'audio/webm' })).rejects.toMatchObject({ code: 'MOCK_SESSION_NOT_FOUND' });

      const inactive = makePrisma(makeSession('COMPLETED'));
      await expect(saveMockRecording(inactive.prisma, { sessionId: 'mock-session', exerciseId: 's1', part: 'PART_1', audio: Buffer.from('x'), mimeType: 'audio/webm' })).rejects.toMatchObject({ code: 'MOCK_ALREADY_SUBMITTED' });

      const mismatch = makePrisma();
      await expect(saveMockRecording(mismatch.prisma, { sessionId: 'mock-session', exerciseId: 's1', part: 'PART_2', audio: Buffer.from('x'), mimeType: 'audio/webm' })).rejects.toMatchObject({ code: 'MOCK_RECORDING_TARGET_INVALID' });
      await expect(saveMockRecording(mismatch.prisma, { sessionId: '../escape', exerciseId: 's1', part: 'PART_1', audio: Buffer.from('x'), mimeType: 'audio/webm' })).rejects.toMatchObject({ code: 'INVALID_SESSION_ID' });
      await expect(saveMockRecording(mismatch.prisma, { sessionId: 'mock-session', exerciseId: 's1', part: 'PART_1', audio: Buffer.alloc(0), mimeType: 'audio/webm' })).rejects.toMatchObject({ code: 'EMPTY_AUDIO' });
      await expect(saveMockRecording(mismatch.prisma, { sessionId: 'mock-session', exerciseId: 's1', part: 'PART_1', audio: Buffer.alloc(mockRecordingMaxBytes + 1), mimeType: 'audio/webm' })).rejects.toMatchObject({ code: 'AUDIO_TOO_LARGE' });

      const traversal = makePrisma();
      const row = { id: 'recording-id', sessionId: 'mock-session', part: 'PART_1', audioPath: 'recordings/other-session/recording-id.webm', transcript: null, durationMs: null, sttProvider: null, sttModel: null, metadataJson: '{}' };
      (traversal.prisma as { speakingRecording: { findFirst: () => Promise<RecordingRow> } }).speakingRecording.findFirst = async () => row;
      await expect(getMockRecording(traversal.prisma, 'mock-session', 'recording-id')).rejects.toMatchObject({ code: 'MOCK_RECORDING_NOT_FOUND' });
      await expect(getMockRecording(traversal.prisma, '../escape', 'recording-id')).rejects.toMatchObject({ code: 'INVALID_SESSION_ID' });
    });
  });
});
