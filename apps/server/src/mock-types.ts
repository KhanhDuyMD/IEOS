import type { Skill as PrismaSkill } from '@prisma/client';
import { z } from 'zod';
import type { MockPart, MockResponse, MockResult, MockSessionOptions, MockSkill, MockQuestionSnapshot } from '@ielts/shared';
import { mockResponseSchema, mockSessionRevisionSchema, mockSkills } from '@ielts/shared';

export const durationSeconds = 165 * 60;
export const userAuthoredMockSourceId = 'user-authored:ielts-compass';
export const requiredBySkill: Record<MockSkill, number> = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 };
export const prismaMockSkills: PrismaSkill[] = [...mockSkills];
export const partOrder: MockPart[] = ['TASK_1', 'TASK_2', 'PART_1', 'PART_2', 'PART_3'];
export const requiredPartsBySkill: Partial<Record<MockSkill, readonly MockPart[]>> = {
  WRITING: ['TASK_1', 'TASK_2'],
  SPEAKING: ['PART_1', 'PART_2', 'PART_3'],
};
export const mockQuestionIdsSchema = z.object({
  LISTENING: z.array(z.string().min(1)).max(40),
  READING: z.array(z.string().min(1)).max(40),
  WRITING: z.array(z.string().min(1)).max(2),
  SPEAKING: z.array(z.string().min(1)).max(3),
});
export const mockQuestionOptionsSchema = z.object({
  LISTENING: z.record(z.string(), z.array(z.string())).default({}),
  READING: z.record(z.string(), z.array(z.string())).default({}),
  WRITING: z.record(z.string(), z.array(z.string())).default({}),
  SPEAKING: z.record(z.string(), z.array(z.string())).default({}),
});
export const mockSessionIdSchema = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid Mock session ID.');
export const submittedRequestSchema = z.object({ expectedRevision: mockSessionRevisionSchema, response: mockResponseSchema });
export const mockRecordingTargetSchema = z.object({
  sessionId: mockSessionIdSchema,
  exerciseId: z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid Mock exercise ID.'),
  part: z.enum(['PART_1', 'PART_2', 'PART_3']),
});
export const mockRecordingIdSchema = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid recording ID.');
export const mockRecordingSnapshotSchema = z.object({
  recordingId: mockRecordingIdSchema,
  recordingRef: z.string().startsWith('/api/v1/mock/sessions/'),
  exerciseId: z.string().min(1),
  part: z.enum(['PART_1', 'PART_2', 'PART_3']),
  transcript: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  contentType: z.enum(['audio/webm', 'audio/wav', 'audio/ogg', 'audio/mp4']),
  bytes: z.number().int().positive(),
});
export const mockExerciseSnapshotSchema = z.object({
  id: z.string().min(1),
  skill: z.enum(mockSkills),
  exerciseType: z.string().min(1),
  title: z.string(),
  promptMarkdown: z.string(),
  payloadJson: z.string().refine((value) => { try { const parsed = JSON.parse(value); return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed); } catch { return false; } }),
  answerKeyJson: z.string().refine((value) => { try { JSON.parse(value); return true; } catch { return false; } }),
  provenanceJson: z.string().refine((value) => { try { const parsed = JSON.parse(value); return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed); } catch { return false; } }),
  difficulty: z.number().optional(),
  optionOrder: z.array(z.string()),
  media: z.array(z.object({
    kind: z.enum(['AUDIO', 'PASSAGE']),
    ref: z.string().trim().min(1).max(1000),
    sourceId: z.string().trim().min(1).max(120).nullable(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i).nullable(),
  })),
});
export const mockExerciseSnapshotsSchema = z.object({
  LISTENING: z.array(mockExerciseSnapshotSchema).max(40),
  READING: z.array(mockExerciseSnapshotSchema).max(40),
  WRITING: z.array(mockExerciseSnapshotSchema).max(2),
  SPEAKING: z.array(mockExerciseSnapshotSchema).max(3),
});
export const mockMediaCatalogSchema = z.object({
  roots: z.record(z.string(), z.string()),
  files: z.array(z.object({
    sourceId: z.string(),
    rootId: z.string(),
    relativePath: z.string(),
    absolutePath: z.string(),
    kind: z.string(),
    bytes: z.number().int().nonnegative().optional(),
  })),
});
export const mockMediaRootIds = new Set(['ielts', 'edmicro', 'ieos-data-audio']);

export type MockRecordingSnapshot = z.infer<typeof mockRecordingSnapshotSchema>;
export type MockRecordingUpload = {
  sessionId: string;
  exerciseId: string;
  part: string;
  audio: Buffer;
  mimeType: string;
  transcribe?: boolean;
};

export type MockExercise = {
  id: string;
  skill: PrismaSkill;
  exerciseType: string;
  title: string;
  promptMarkdown: string;
  payloadJson: string;
  answerKeyJson: string;
  provenanceJson: string;
  difficulty?: number;
};

export type MockMetadata = {
  kind: 'mock';
  version: 'mock-v1';
  options: MockSessionOptions;
  durationSeconds: number;
  startedAt: string | null;
  expiresAt: string | null;
  questionIds: Record<MockSkill, string[]>;
  questionOptions: Record<MockSkill, Record<string, string[]>>;
  exerciseSnapshots?: z.infer<typeof mockExerciseSnapshotsSchema>;
  revision: number;
  response: MockResponse;
  lastSavedAt: string | null;
  result?: MockResult;
  submittedRequest?: z.infer<typeof submittedRequestSchema>;
  expiredAt?: string;
};

export type MockForm = {
  exercises: Record<MockSkill, MockExercise[]>;
  questions: Record<MockSkill, MockQuestionSnapshot[]>;
};

export class MockServiceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'MockServiceError';
  }
}

export function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
