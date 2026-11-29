import { createHash, randomInt, randomUUID } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Prisma, PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import { z } from 'zod';
import type {
  MockPart,
  MockQuestionSnapshot,
  MockReadinessSnapshot,
  MockResponse,
  MockResult,
  MockSectionResult,
  MockSessionOptions,
  MockSessionSnapshot,
  MockSkill,
  MockStimulusRef,
  SpeakingAssessment,
} from '@ielts/shared';
import {
  isPairInEitherOrderMode,
  parsePairInEitherOrderKey,
  scorePairInEitherOrderEntries,
  type PairInEitherOrderExercise,
} from '@ielts/core';
import { mockResponseSchema, mockResultSchema, mockSessionOptionsSchema, mockSessionRevisionSchema, mockSkills } from '@ielts/shared';
import { assessSpeakingTranscript } from './assessment-service';
import { config } from './config';
import { assertMockRecordingFile, mockRecordingMaxBytes, persistMockRecordingFile, recordingFormatFor, removeMockRecordingFile, resolveMockRecordingFile, transcribeLocalAudio } from './stt-service';

const durationSeconds = 165 * 60;
const userAuthoredMockSourceId = 'user-authored:ielts-compass';
const requiredBySkill: Record<MockSkill, number> = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 };
const prismaMockSkills: PrismaSkill[] = [...mockSkills];
const partOrder: MockPart[] = ['TASK_1', 'TASK_2', 'PART_1', 'PART_2', 'PART_3'];
const requiredPartsBySkill: Partial<Record<MockSkill, readonly MockPart[]>> = {
  WRITING: ['TASK_1', 'TASK_2'],
  SPEAKING: ['PART_1', 'PART_2', 'PART_3'],
};
const mockQuestionIdsSchema = z.object({
  LISTENING: z.array(z.string().min(1)).max(40),
  READING: z.array(z.string().min(1)).max(40),
  WRITING: z.array(z.string().min(1)).max(2),
  SPEAKING: z.array(z.string().min(1)).max(3),
});
const mockQuestionOptionsSchema = z.object({
  LISTENING: z.record(z.string(), z.array(z.string())).default({}),
  READING: z.record(z.string(), z.array(z.string())).default({}),
  WRITING: z.record(z.string(), z.array(z.string())).default({}),
  SPEAKING: z.record(z.string(), z.array(z.string())).default({}),
});
const mockSessionIdSchema = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid Mock session ID.');
const submittedRequestSchema = z.object({ expectedRevision: mockSessionRevisionSchema, response: mockResponseSchema });
const mockRecordingTargetSchema = z.object({
  sessionId: mockSessionIdSchema,
  exerciseId: z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid Mock exercise ID.'),
  part: z.enum(['PART_1', 'PART_2', 'PART_3']),
});
const mockRecordingIdSchema = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, 'Invalid recording ID.');
const mockRecordingSnapshotSchema = z.object({
  recordingId: mockRecordingIdSchema,
  recordingRef: z.string().startsWith('/api/v1/mock/sessions/'),
  exerciseId: z.string().min(1),
  part: z.enum(['PART_1', 'PART_2', 'PART_3']),
  transcript: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  contentType: z.enum(['audio/webm', 'audio/wav', 'audio/ogg', 'audio/mp4']),
  bytes: z.number().int().positive(),
});
const mockExerciseSnapshotSchema = z.object({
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
const mockExerciseSnapshotsSchema = z.object({
  LISTENING: z.array(mockExerciseSnapshotSchema).max(40),
  READING: z.array(mockExerciseSnapshotSchema).max(40),
  WRITING: z.array(mockExerciseSnapshotSchema).max(2),
  SPEAKING: z.array(mockExerciseSnapshotSchema).max(3),
});
const mockMediaCatalogSchema = z.object({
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
const mockMediaRootIds = new Set(['ielts', 'edmicro', 'ieos-data-audio']);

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

type MockMetadata = {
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

type MockForm = {
  exercises: Record<MockSkill, MockExercise[]>;
  questions: Record<MockSkill, MockQuestionSnapshot[]>;
};

export class MockServiceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'MockServiceError';
  }
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function refsFrom(record: Record<string, unknown>, kind: 'AUDIO' | 'PASSAGE'): string[] {
  const keys = kind === 'AUDIO' ? ['audioRef', 'audioPath', 'audioFile', 'audio'] : ['passageRef', 'passagePath', 'passageId'];
  const refs: string[] = [];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) refs.push(value.trim());
    if (isRecord(value)) {
      for (const nestedKey of ['ref', 'path', 'file', 'id']) {
        const nested = value[nestedKey];
        if (typeof nested === 'string' && nested.trim()) refs.push(nested.trim());
      }
    }
  }
  return refs;
}

function catalogRelativePdf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized) || normalized.split('/').some((segment) => segment === '.' || segment === '..') || !/\.pdf$/i.test(normalized)) return null;
  return normalized;
}

function catalogSourceId(value: unknown): string | null {
  return typeof value === 'string' && /^src-[a-z0-9]+$/i.test(value.trim()) ? value.trim() : null;
}

function passageRefs(payload: Record<string, unknown>, provenance: Record<string, unknown>): string[] {
  const explicitPath = [payload, provenance]
    .flatMap((record) => refsFrom(record, 'PASSAGE'))
    .map(catalogRelativePdf)
    .find((ref): ref is string => ref !== null);
  if (explicitPath) return [explicitPath];

  const sourcePaths = [payload.sourcePath, payload.relativePath, provenance.sourcePath, provenance.relativePath];
  const catalogPath = sourcePaths.map(catalogRelativePdf).find((ref): ref is string => ref !== null);
  if (catalogPath) return [catalogPath];
  const hasPdfEvidence = sourcePaths.some((value) => typeof value === 'string' && /\.pdf$/i.test(value.trim()));
  if (!hasPdfEvidence) return [];
  const sourceId = catalogSourceId(provenance.sourceId) ?? catalogSourceId(payload.sourceId);
  return sourceId ? [sourceId] : [];
}

export function stimulusRefs(exercise: MockExercise): MockStimulusRef[] {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const records = [payload, provenance, ...(isRecord(payload.stimulus) ? [payload.stimulus] : [])];
  const refs: MockStimulusRef[] = [];
  for (const kind of ['AUDIO', 'PASSAGE'] as const) {
    const candidates = kind === 'PASSAGE' ? passageRefs(payload, provenance) : records.flatMap((record) => refsFrom(record, kind));
    for (const ref of candidates) {
      if (!refs.some((item) => item.kind === kind && item.ref === ref)) refs.push({ kind, ref });
    }
  }
  return refs;
}

function exercisePart(exercise: MockExercise): MockPart | null {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const hints = [payload.part, payload.task, payload.section, provenance.part, exercise.exerciseType, exercise.title]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toUpperCase()
    .replace(/[_-]/g, ' ');
  const match = hints.match(/TASK\s*([12])|PART\s*([123])/);
  if (!match) return null;
  if (match[1]) return `TASK_${match[1]}` as MockPart;
  return `PART_${match[2]}` as MockPart;
}

function hasAnswerKey(exercise: MockExercise): boolean {
  const raw = parseJson<Record<string, unknown>>(exercise.answerKeyJson, {});
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  if (isPairInEitherOrderMode(raw, payload)) {
    return parsePairInEitherOrderKey(raw, payload) !== null;
  }
  const value = raw.answer ?? raw.answers ?? raw.acceptedAnswers;
  const values = Array.isArray(value) ? value : [value];
  return values.length > 0 && values.every((item) => typeof item === 'string' ? Boolean(item.trim()) : typeof item === 'number' && Number.isFinite(item));
}

function normalizeAnswer(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function slashAlternatives(value: string): string[] {
  const parts = value.split('/').map((part) => part.trim());
  if (parts.length > 2 && !/\s/.test(value)) return parts;
  if (parts.length !== 2) return [value];
  const left = parts[0];
  const right = parts[1];
  if (!left || !right) return [value];
  const leftWords = left.split(/\s+/);
  const rightWords = right.split(/\s+/);
  if (leftWords.length === 1 && rightWords.length > 1) return [`${left} ${rightWords.slice(1).join(' ')}`, right];
  if (leftWords.length > 1 && rightWords.length === 1) return [left, `${leftWords.slice(0, -1).join(' ')} ${right}`];
  return [left, right];
}

function optionalAnswerFragments(value: string): string[] {
  // shortcut: expansion grows exponentially with optional groups; use pattern matching if source keys gain many groups.
  const match = value.match(/\(([^()]*)\)/);
  return match
    ? [...optionalAnswerFragments(value.replace(match[0], match[1] ?? '')), ...optionalAnswerFragments(value.replace(match[0], ''))]
    : [value];
}

function answerAlternatives(value: string): string[] {
  return value.split(/\s+\/\s+|\s+or\s+/i).flatMap((part) => optionalAnswerFragments(part.trim())
    .flatMap((alternative) => alternative.includes('/') ? slashAlternatives(alternative) : [alternative]))
    .map(normalizeAnswer).filter(Boolean);
}

function answerKeyValues(exercise: MockExercise): string[] {
  const raw = parseJson<Record<string, unknown>>(exercise.answerKeyJson, {});
  const value = raw.answer ?? raw.answers ?? raw.acceptedAnswers;
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => {
    if (typeof item === 'string') return answerAlternatives(item);
    if (typeof item === 'number') return [normalizeAnswer(String(item))];
    return [];
  });
}

function objectiveAnswerCorrectness(exercise: MockExercise, item: MockResponse['LISTENING'][number]): boolean | null {
  const answer = item.answer?.trim() ?? '';
  if (!answer) return null;
  const keys = answerKeyValues(exercise);
  return keys.length ? keys.includes(normalizeAnswer(answer)) : null;
}

function scoreObjectiveSkill(
  exercises: readonly MockExercise[],
  items: readonly MockResponse['LISTENING'][number][],
): Map<string, boolean | null> {
  const scores = new Map<string, boolean | null>();
  const pairExercises: PairInEitherOrderExercise[] = [];
  const standardById = new Map<string, MockExercise>();

  for (const exercise of exercises) {
    const raw = parseJson<Record<string, unknown>>(exercise.answerKeyJson, {});
    const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
    if (isPairInEitherOrderMode(raw, payload)) {
      const parsed = parsePairInEitherOrderKey(raw, payload);
      if (parsed) pairExercises.push({ id: exercise.id, ...parsed });
      else scores.set(exercise.id, null);
    } else {
      standardById.set(exercise.id, exercise);
    }
  }

  if (pairExercises.length > 0) {
    for (const [exerciseId, isCorrect] of scorePairInEitherOrderEntries(pairExercises, items)) {
      scores.set(exerciseId, isCorrect);
    }
  }

  for (const item of items) {
    const exercise = standardById.get(item.exerciseId);
    if (exercise) scores.set(item.exerciseId, objectiveAnswerCorrectness(exercise, item));
  }

  return scores;
}

function hasResponseContent(item: MockResponse['LISTENING'][number]): boolean {
  return [item.answer, item.transcript, item.recordingRef].some((value) => typeof value === 'string' && value.trim().length > 0);
}

function eligible(exercise: MockExercise, skill: MockSkill): boolean {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  if (payload.practiceOnly === true || isRecord(payload.payload) && payload.payload.practiceOnly === true) return false;
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const hash = provenance.sourceSha256 ?? provenance.sha256 ?? provenance.sourceHash;
  const locator = provenance.locator ?? provenance.locators ?? provenance.page ?? provenance.pdfPage ?? provenance.section;
  const sourceId = String(provenance.sourceId ?? '');
  const sourceIdValid = /^src-[a-z0-9]+$/i.test(sourceId) || sourceId === userAuthoredMockSourceId && provenance.rightsStatus === 'USER_OWNED' && provenance.storagePolicy === 'FULL_TEXT_ALLOWED';
  if (!exercise.promptMarkdown.trim() || !exerciseFormId(exercise) || !sourceIdValid || !/^[0-9a-f]{64}$/i.test(String(hash ?? '')) || !locator || !(provenance.sourcePath || provenance.relativePath)) return false;
  if (skill === 'LISTENING') {
    // ponytail: keep legacy rows with persisted audio hash eligible; backfill audioSourceId on verified re-import.
    return hasAnswerKey(exercise) && stimulusRefs(exercise).some((ref) => ref.kind === 'AUDIO')
      && /^[0-9a-f]{64}$/i.test(String(payload.audioSha256 ?? provenance.audioSha256 ?? ''));
  }
  if (skill === 'READING') {
    return hasAnswerKey(exercise) && stimulusRefs(exercise).some((ref) => ref.kind === 'PASSAGE')
      && /^src-[a-z0-9]+$/i.test(String(payload.passageSourceId ?? provenance.passageSourceId ?? provenance.sourceId ?? ''))
      && /^[0-9a-f]{64}$/i.test(String(payload.passageSha256 ?? provenance.passageSha256 ?? provenance.sourceSha256 ?? ''));
  }
  return exercisePart(exercise) !== null;
}

function exerciseFormId(exercise: MockExercise): string | null {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  for (const record of [payload, provenance]) {
    for (const key of ['formId', 'form']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return null;
}

function isGeneralTraining(exercise: MockExercise): boolean {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  return /general(?:[-_\s]+training|training)|\bGT\b/i.test([
    exercise.title,
    JSON.stringify(payload),
    JSON.stringify(provenance),
  ].join(' '));
}

function exerciseDifficulty(exercise: MockExercise): number {
  return Number.isFinite(exercise.difficulty) ? exercise.difficulty! : 5;
}

function sameForm(exercise: MockExercise, formId: string | undefined): boolean {
  if (!formId) return true;
  const normalized = formId.trim().toLowerCase().replaceAll('_', '-');
  if (normalized === 'academic') return !isGeneralTraining(exercise);
  if (normalized === 'general-training') return isGeneralTraining(exercise);
  return exerciseFormId(exercise)?.toLowerCase() === normalized;
}

function secureRandom(): number {
  return randomInt(0, 2_147_483_647) / 2_147_483_647;
}

function shuffle<T>(items: readonly T[], random: () => number = secureRandom): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex]!, shuffled[index]!];
  }
  return shuffled;
}

function chooseByDifficulty(candidates: MockExercise[], count: number, difficulty: number | undefined, random: () => number): MockExercise[] {
  if (difficulty === undefined) return shuffle(candidates, random).slice(0, count).sort(sortExercises);
  const ranked = [...candidates].sort((left, right) => Math.abs(exerciseDifficulty(left) - difficulty) - Math.abs(exerciseDifficulty(right) - difficulty));
  const selected: MockExercise[] = [];
  for (let index = 0; index < ranked.length && selected.length < count;) {
    const distance = Math.abs(exerciseDifficulty(ranked[index]!) - difficulty);
    const group: MockExercise[] = [];
    while (index < ranked.length && Math.abs(exerciseDifficulty(ranked[index]!) - difficulty) === distance) {
      group.push(ranked[index]!);
      index += 1;
    }
    selected.push(...shuffle(group, random).slice(0, count - selected.length));
  }
  return selected.sort(sortExercises);
}

function sortExercises(left: MockExercise, right: MockExercise): number {
  const leftPart = exercisePart(left);
  const rightPart = exercisePart(right);
  const leftRank = leftPart ? partOrder.indexOf(leftPart) : partOrder.length;
  const rightRank = rightPart ? partOrder.indexOf(rightPart) : partOrder.length;
  return leftRank - rightRank || left.id.localeCompare(right.id);
}

function hasRequiredStimulus(exercise: MockExercise, skill: MockSkill): boolean {
  const kind = skill === 'LISTENING' ? 'AUDIO' : skill === 'READING' ? 'PASSAGE' : null;
  return kind === null || stimulusRefs(exercise).some((ref) => ref.kind === kind);
}

export function orderMockCandidates(exercises: MockExercise[], skill: MockSkill): MockExercise[] {
  return [...exercises].sort((left, right) => Number(hasRequiredStimulus(right, skill)) - Number(hasRequiredStimulus(left, skill)) || sortExercises(left, right));
}

function selectRequiredExercises(candidates: Record<MockSkill, MockExercise[]>, skill: MockSkill, options: MockSessionOptions, random: () => number): MockExercise[] {
  const parts = requiredPartsBySkill[skill];
  if (parts) return parts.flatMap((part) => chooseByDifficulty(candidates[skill].filter((exercise) => exercisePart(exercise) === part), 1, options.difficulty, random));
  return chooseByDifficulty(candidates[skill].filter((exercise) => hasRequiredStimulus(exercise, skill)), requiredBySkill[skill], options.difficulty, random);
}

async function loadExercises(prisma: PrismaClient): Promise<MockExercise[]> {
  return prisma.exercise.findMany({
    where: { source: 'USER_IMPORTED', skill: { in: prismaMockSkills } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, skill: true, exerciseType: true, title: true, promptMarkdown: true, payloadJson: true, answerKeyJson: true, difficulty: true, provenanceJson: true },
  });
}

function candidatesBySkill(exercises: MockExercise[], options: MockSessionOptions): Record<MockSkill, MockExercise[]> {
  const eligibleExercises = exercises.filter((item) => sameForm(item, options.formId ?? options.form) && eligible(item, item.skill as MockSkill));
  const groups = new Map<string, MockExercise[]>();
  for (const item of eligibleExercises) {
    const formId = exerciseFormId(item);
    if (formId) groups.set(formId, [...(groups.get(formId) ?? []), item]);
  }
  const score = (items: MockExercise[]) => mockSkills.reduce((total, skill) => {
    const candidates = items.filter((item) => item.skill === skill);
    const parts = requiredPartsBySkill[skill];
    return total + (parts ? parts.filter((part) => candidates.some((item) => exercisePart(item) === part)).length : Math.min(requiredBySkill[skill], candidates.length));
  }, 0);
  const matching = [...groups.entries()].sort(([leftId, left], [rightId, right]) => score(right) - score(left) || leftId.localeCompare(rightId))[0]?.[1] ?? [];
  return {
    LISTENING: orderMockCandidates(matching.filter((item) => item.skill === 'LISTENING' && eligible(item, 'LISTENING')), 'LISTENING'),
    READING: orderMockCandidates(matching.filter((item) => item.skill === 'READING' && eligible(item, 'READING')), 'READING'),
    WRITING: matching.filter((item) => item.skill === 'WRITING' && eligible(item, 'WRITING')).sort(sortExercises),
    SPEAKING: matching.filter((item) => item.skill === 'SPEAKING' && eligible(item, 'SPEAKING')).sort(sortExercises),
  };
}

function evaluateReadiness(exercises: MockExercise[], options: MockSessionOptions = {}): { snapshot: MockReadinessSnapshot; candidates: Record<MockSkill, MockExercise[]> } {
  const candidates = candidatesBySkill(exercises, options);
  const sections = mockSkills.map((skill) => {
    const items = candidates[skill];
    const selected = selectRequiredExercises(candidates, skill, options, () => 0);
    const required = requiredBySkill[skill];
    const refs = items.flatMap(stimulusRefs).filter((item, index, all) => all.findIndex((candidate) => candidate.kind === item.kind && candidate.ref === item.ref) === index);
    const requiredStimulusKind = skill === 'LISTENING' ? 'AUDIO' : skill === 'READING' ? 'PASSAGE' : null;
    return {
      skill,
      available: items.length,
      required,
      hasStimulus: requiredStimulusKind === null || selected.length === required && selected.every((item) => stimulusRefs(item).some((ref) => ref.kind === requiredStimulusKind)),
      stimulusRefs: refs,
    };
  });
  const blockers = sections.flatMap((section) => {
    const messages: string[] = [];
    if (section.available < section.required) messages.push(`${section.skill}: cần ${section.required} mục, hiện có ${section.available}.`);
    if (!section.hasStimulus && (section.skill === 'LISTENING' || section.skill === 'READING')) messages.push(`${section.skill}: thiếu ${section.skill === 'LISTENING' ? 'audio' : 'passage'} reference cho đủ form.`);
    for (const part of requiredPartsBySkill[section.skill] ?? []) {
      if (!candidates[section.skill].some((exercise) => exercisePart(exercise) === part)) messages.push(`${section.skill}: thiếu ${part}.`);
    }
    return messages;
  });
  const title = mockSkills.flatMap((skill) => candidates[skill]).map((item) => parseJson<Record<string, unknown>>(item.payloadJson, {}).formTitle).find((value): value is string => typeof value === 'string' && Boolean(value.trim()));
  return {
    candidates,
    snapshot: {
      id: options.formId === 'ieos-composite-mock-2'
        ? 'academic-mock-v2'
        : options.formId === 'ieos-composite-academic-mock-1' || !options.formId
          ? 'academic-mock-v1'
          : options.formId,
      title: title ?? 'IELTS Academic Mock Test',
      status: blockers.length ? 'DRAFT' : 'READY',
      durationSeconds,
      sections,
      blockers,
    },
  };
}

function questionOptions(exercise: MockExercise): string[] {
  const payload = parseJson<{ options?: unknown }>(exercise.payloadJson, {});
  return Array.isArray(payload.options) ? payload.options.filter((item): item is string => typeof item === 'string') : [];
}

function snapshotExercise(exercise: MockExercise): z.infer<typeof mockExerciseSnapshotSchema> {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const media = stimulusRefs(exercise).map((stimulus) => {
    const sourceId = stimulus.kind === 'AUDIO'
      ? payload.audioSourceId ?? provenance.audioSourceId
      : payload.passageSourceId ?? provenance.passageSourceId ?? provenance.sourceId;
    const sha256 = stimulus.kind === 'AUDIO'
      ? payload.audioSha256 ?? provenance.audioSha256
      : payload.passageSha256 ?? provenance.passageSha256 ?? provenance.sourceSha256;
    return { ...stimulus, sourceId: typeof sourceId === 'string' ? sourceId : null, sha256: typeof sha256 === 'string' ? sha256 : null };
  });
  if (media.some((item) => !item.sha256 || !/^[0-9a-f]{64}$/i.test(item.sha256))) throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media reference or SHA-256 is unavailable.');
  const parsed = mockExerciseSnapshotSchema.safeParse({
    ...exercise,
    optionOrder: questionOptions(exercise),
    media,
  });
  if (!parsed.success) throw new MockServiceError(409, 'MOCK_CONTENT_INVALID', 'Mock content could not be snapshotted.');
  return parsed.data;
}

function snapshotExercises(form: MockForm): z.infer<typeof mockExerciseSnapshotsSchema> {
  return mockExerciseSnapshotsSchema.parse(Object.fromEntries(mockSkills.map((skill) => [skill, form.exercises[skill].map(snapshotExercise)])));
}

function questionSnapshot(exercise: MockExercise, lockedOptions?: string[]): MockQuestionSnapshot {
  return {
    id: exercise.id,
    title: exercise.title,
    skill: exercise.skill as MockSkill,
    exerciseType: exercise.exerciseType,
    promptMarkdown: exercise.promptMarkdown,
    part: exercisePart(exercise),
    stimuli: stimulusRefs(exercise),
    options: lockedOptions ?? questionOptions(exercise),
  };
}

function questionOptionsBySkill(form: MockForm): Record<MockSkill, Record<string, string[]>> {
  return Object.fromEntries(mockSkills.map((skill) => [skill, Object.fromEntries(form.questions[skill].map((question) => [question.id, question.options]))])) as Record<MockSkill, Record<string, string[]>>;
}

export function buildForm(candidates: Record<MockSkill, MockExercise[]>, options: MockSessionOptions = {}, random: () => number = secureRandom): MockForm {
  const matching = candidatesBySkill(mockSkills.flatMap((skill) => candidates[skill]), options);
  const exercises = Object.fromEntries(mockSkills.map((skill) => [skill, selectRequiredExercises(matching, skill, options, random)])) as Record<MockSkill, MockExercise[]>;
  if (mockSkills.some((skill) => exercises[skill].length !== requiredBySkill[skill])) throw new MockServiceError(409, 'MOCK_FORM_INVALID', 'Mock form does not contain the exact required section composition.');
  return {
    exercises,
    questions: Object.fromEntries(mockSkills.map((skill) => [skill, exercises[skill].map((exercise) => questionSnapshot(exercise))])) as Record<MockSkill, MockQuestionSnapshot[]>,
  };
}

export async function getMockReadiness(prisma: PrismaClient, input: MockSessionOptions = {}): Promise<MockReadinessSnapshot> {
  return evaluateReadiness(await loadExercises(prisma), parseSessionOptions(input)).snapshot;
}

function emptyResponse(): MockResponse {
  return mockResponseSchema.parse({});
}

function metadataFromJson(value: string): MockMetadata {
  const raw = parseJson<Record<string, unknown>>(value, {});
  const response = mockResponseSchema.safeParse(raw.response);
  const questionIds = mockQuestionIdsSchema.safeParse(raw.questionIds);
  const options = mockSessionOptionsSchema.safeParse(raw.options ?? {});
  const questionOptions = mockQuestionOptionsSchema.safeParse(raw.questionOptions ?? {});
  const exerciseSnapshots = raw.exerciseSnapshots === undefined ? undefined : mockExerciseSnapshotsSchema.safeParse(raw.exerciseSnapshots);
  const submittedRequest = raw.submittedRequest === undefined ? undefined : submittedRequestSchema.safeParse(raw.submittedRequest);
  const duration = raw.durationSeconds === undefined ? durationSeconds : raw.durationSeconds;
  const startedAt = raw.startedAt === null || raw.startedAt === undefined ? null : z.string().datetime().safeParse(raw.startedAt);
  const expiresAt = raw.expiresAt === null || raw.expiresAt === undefined ? null : z.string().datetime().safeParse(raw.expiresAt);
  const lastSavedAt = raw.lastSavedAt === null || raw.lastSavedAt === undefined ? null : z.string().datetime().safeParse(raw.lastSavedAt);
  const revision = mockSessionRevisionSchema.safeParse(raw.revision === undefined ? 0 : raw.revision);
  if (
    raw.kind !== 'mock'
    || raw.version !== 'mock-v1'
    || (startedAt !== null && !startedAt.success)
    || (expiresAt !== null && !expiresAt.success)
    || !Number.isInteger(duration)
    || Number(duration) <= 0
    || !response.success
    || !questionIds.success
    || !options.success
    || !questionOptions.success
    || (exerciseSnapshots !== undefined && !exerciseSnapshots.success)
    || (submittedRequest !== undefined && !submittedRequest.success)
    || (lastSavedAt !== null && !lastSavedAt.success)
    || !revision.success
  ) throw new MockServiceError(500, 'MOCK_METADATA_INVALID', 'Mock session metadata is invalid.');
  let result: MockResult | undefined;
  if (raw.result != null) {
    const parsedResult = mockResultSchema.safeParse(raw.result);
    if (!parsedResult.success) throw new MockServiceError(500, 'MOCK_METADATA_INVALID', 'Mock session result metadata is invalid.');
    result = parsedResult.data;
  }
  return {
    kind: 'mock',
    version: 'mock-v1',
    options: options.data,
    durationSeconds: Number(duration),
    startedAt: startedAt === null ? null : startedAt.data,
    expiresAt: expiresAt === null ? null : expiresAt.data,
    questionIds: questionIds.data,
    questionOptions: questionOptions.data,
    ...(exerciseSnapshots?.success ? { exerciseSnapshots: exerciseSnapshots.data } : {}),
    revision: revision.data,
    response: response.data,
    lastSavedAt: lastSavedAt === null ? null : lastSavedAt.data,
    ...(result ? { result } : {}),
    ...(submittedRequest?.success ? { submittedRequest: submittedRequest.data } : {}),
    ...(typeof raw.expiredAt === 'string' ? { expiredAt: raw.expiredAt } : {}),
  };
}

export function mockSessionExpired(expiresAt: string, now = new Date()): boolean {
  const expiry = Date.parse(expiresAt);
  return !Number.isFinite(expiry) || now.getTime() >= expiry;
}

export function mergeMockResponses(current: MockResponse, incoming: MockResponse): MockResponse {
  const merged = {} as MockResponse;
  for (const skill of mockSkills) {
    const byExercise = new Map(current[skill].map((item) => [item.exerciseId, item]));
    for (const item of incoming[skill]) byExercise.set(item.exerciseId, item);
    merged[skill] = [...byExercise.values()];
  }
  return mockResponseSchema.parse(merged);
}

function staleRevisionError(): MockServiceError {
  return new MockServiceError(409, 'MOCK_STALE_REVISION', 'Mock session changed since this tab last loaded it. Copy your unsaved answers, then reload the saved session before continuing.');
}

function nextRevision(revision: number): number {
  if (revision === Number.MAX_SAFE_INTEGER) throw new MockServiceError(409, 'MOCK_REVISION_EXHAUSTED', 'Mock session revision limit reached. Start a new Mock session.');
  return revision + 1;
}

async function findSession(prisma: PrismaClient, sessionId: string) {
  const parsedSessionId = mockSessionIdSchema.safeParse(sessionId);
  if (!parsedSessionId.success) throw new MockServiceError(400, 'INVALID_SESSION_ID', 'Mock session ID is invalid.');
  const session = await prisma.studySession.findFirst({ where: { id: parsedSessionId.data, learnerId: config.learnerId, mode: 'MOCK' } });
  if (!session) throw new MockServiceError(404, 'MOCK_SESSION_NOT_FOUND', 'Mock session not found.');
  return { session, metadata: metadataFromJson(session.metadataJson) };
}

function unavailableMockContent(): MockServiceError {
  return new MockServiceError(409, 'MOCK_CONTENT_UNAVAILABLE', 'Original Mock content is unavailable for this session.');
}

function pathInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function samePath(left: string, right: string): boolean {
  return path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
}

async function assertSnapshotMedia(snapshots: z.infer<typeof mockExerciseSnapshotsSchema>): Promise<void> {
  const media = mockSkills.flatMap((skill) => snapshots[skill].flatMap((exercise) => exercise.media));
  if (!media.length) return;
  const checked = new Set<string>();

  const root = process.env.IEOS_ROOT ? path.resolve(process.env.IEOS_ROOT) : path.resolve(__dirname, '../../../');
  let catalog: z.infer<typeof mockMediaCatalogSchema>;
  try {
    catalog = mockMediaCatalogSchema.parse(JSON.parse(await readFile(path.join(root, 'content', 'source_catalog.json'), 'utf8')));
  } catch {
    throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
  }

  for (const item of media) {
    if (!item.sha256 || !/^[0-9a-f]{64}$/i.test(item.sha256)) throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media reference or SHA-256 is unavailable.');
    const cacheKey = `${item.kind}\0${item.ref}\0${item.sourceId ?? ''}\0${item.sha256.toLowerCase()}`;
    if (checked.has(cacheKey)) continue;
    const ref = item.ref.trim().replaceAll('\\', '/');
    if (!ref || ref.startsWith('/') || /^[A-Za-z]:\//.test(ref) || ref.split('/').some((segment) => segment === '.' || segment === '..')) {
      throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media reference is unavailable.');
    }
    const matches = catalog.files.filter((file) => file.relativePath.replaceAll('\\', '/') === ref || file.sourceId === ref);
    const file = matches.length === 1 ? matches[0] : undefined;
    if (!file || item.sourceId && item.sourceId !== file.sourceId || !mockMediaRootIds.has(file.rootId) || file.kind.toLowerCase() !== (item.kind === 'AUDIO' ? 'audio' : 'pdf')) {
      throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
    }

    const rootPath = path.resolve(catalog.roots[file.rootId]!);
    const filePath = path.resolve(file.absolutePath);
    if (!samePath(filePath, path.resolve(rootPath, file.relativePath)) || !pathInside(rootPath, filePath)) throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
    let bytes: Buffer;
    try {
      const [rootRealPath, fileRealPath] = await Promise.all([realpath(rootPath), realpath(filePath)]);
      const fileStats = await stat(fileRealPath);
      if (!fileStats.isFile() || !pathInside(rootRealPath, fileRealPath)) throw new Error('Invalid media file.');
      bytes = await readFile(fileRealPath);
    } catch {
      throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
    }
    if (file.bytes !== undefined && bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== item.sha256.toLowerCase()) {
      throw new MockServiceError(409, 'MOCK_MEDIA_CHANGED', 'Mock media changed after this session started.');
    }
    checked.add(cacheKey);
  }
}

async function sessionForm(metadata: MockMetadata): Promise<MockForm> {
  const snapshots = metadata.exerciseSnapshots;
  if (!snapshots) throw unavailableMockContent();
  for (const skill of mockSkills) {
    const ids = snapshots[skill].map((exercise) => exercise.id);
    if (snapshots[skill].some((exercise) => exercise.skill !== skill) || ids.length !== metadata.questionIds[skill].length || ids.some((id, index) => id !== metadata.questionIds[skill][index])) {
      throw unavailableMockContent();
    }
    for (const snapshot of snapshots[skill]) {
      const { optionOrder, media, ...exercise } = snapshot;
      const current = snapshotExercise(exercise);
      if (JSON.stringify(current.optionOrder) !== JSON.stringify(optionOrder)) throw unavailableMockContent();
      if (current.media.length !== media.length || current.media.some((item, index) => item.kind !== media[index]?.kind || item.ref !== media[index]?.ref || item.sourceId !== media[index]?.sourceId)) {
        throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media snapshot is incomplete.');
      }
      if (current.media.some((item, index) => item.sha256 !== media[index]?.sha256)) {
        throw new MockServiceError(409, 'MOCK_MEDIA_CHANGED', 'Mock media hash changed in this session snapshot.');
      }
    }
  }
  await assertSnapshotMedia(snapshots);
  const exercises = Object.fromEntries(mockSkills.map((skill) => [skill, snapshots[skill]])) as unknown as Record<MockSkill, MockExercise[]>;
  return {
    exercises,
    questions: Object.fromEntries(mockSkills.map((skill) => [skill, snapshots[skill].map((exercise) => questionSnapshot(exercise, exercise.optionOrder))])) as Record<MockSkill, MockQuestionSnapshot[]>,
  };
}

function recordingRef(sessionId: string, recordingId: string): string {
  return `/api/v1/mock/sessions/${encodeURIComponent(sessionId)}/recordings/${encodeURIComponent(recordingId)}`;
}

function recordingSnapshot(input: {
  recordingId: string;
  sessionId: string;
  exerciseId: string;
  part: 'PART_1' | 'PART_2' | 'PART_3';
  transcript: string | null;
  durationMs: number | null;
  contentType: string;
  bytes: number;
}): MockRecordingSnapshot {
  return mockRecordingSnapshotSchema.parse({ ...input, recordingRef: recordingRef(input.sessionId, input.recordingId) });
}

export async function saveMockRecording(prisma: PrismaClient, input: MockRecordingUpload): Promise<MockRecordingSnapshot> {
  const parsedTarget = mockRecordingTargetSchema.safeParse({ sessionId: input.sessionId, exerciseId: input.exerciseId, part: input.part });
  if (!parsedTarget.success) {
    const code = parsedTarget.error.issues.some((issue) => issue.path[0] === 'sessionId') ? 'INVALID_SESSION_ID' : 'MOCK_RECORDING_TARGET_INVALID';
    throw new MockServiceError(400, code, code === 'INVALID_SESSION_ID' ? 'Mock session ID is invalid.' : 'Recording target is invalid.');
  }
  const target = parsedTarget.data;
  if (!Buffer.isBuffer(input.audio) || input.audio.length === 0) throw new MockServiceError(400, 'EMPTY_AUDIO', 'Audio is empty.');
  if (input.audio.length > mockRecordingMaxBytes) throw new MockServiceError(413, 'AUDIO_TOO_LARGE', 'Audio exceeds the 25 MB limit.');
  const format = recordingFormatFor(input.mimeType);
  if (!format) throw new MockServiceError(415, 'UNSUPPORTED_AUDIO_TYPE', 'Only WebM, WAV, OGG, and MP4 audio are supported.');

  const found = await findSession(prisma, target.sessionId);
  await assertActive(prisma, found.session, found.metadata);
  const form = await sessionForm(found.metadata);
  const exercise = form.exercises.SPEAKING.find((item) => item.id === target.exerciseId && exercisePart(item) === target.part);
  if (!exercise) throw new MockServiceError(400, 'MOCK_RECORDING_TARGET_INVALID', 'Recording exercise and speaking part do not belong to this Mock session.');

  const recordingId = randomUUID();
  let stored: Awaited<ReturnType<typeof persistMockRecordingFile>>;
  try {
    stored = await persistMockRecordingFile(found.session.id, recordingId, input.audio, input.mimeType);
  } catch (error) {
    throw new MockServiceError(500, 'MOCK_RECORDING_WRITE_FAILED', error instanceof Error ? error.message : 'Recording could not be stored.');
  }

  let transcript: string | null = null;
  let durationMs: number | null = null;
  let transcriptionStatus: 'SKIPPED' | 'COMPLETED' | 'FAILED' = 'SKIPPED';
  if (input.transcribe) {
    try {
      const result = await transcribeLocalAudio(input.audio, input.mimeType);
      transcript = result.text.trim() || null;
      durationMs = result.duration === null ? null : Math.round(result.duration * 1000);
      transcriptionStatus = 'COMPLETED';
    } catch {
      transcriptionStatus = 'FAILED';
    }
  }

  const snapshot = recordingSnapshot({
    recordingId,
    sessionId: found.session.id,
    exerciseId: target.exerciseId,
    part: target.part,
    transcript,
    durationMs,
    contentType: format.contentType,
    bytes: stored.bytes,
  });
  try {
    await prisma.speakingRecording.create({
      data: {
        id: recordingId,
        sessionId: found.session.id,
        part: target.part,
        audioPath: stored.relativePath,
        transcript,
        durationMs,
        sttProvider: input.transcribe ? 'faster-whisper-local' : null,
        sttModel: input.transcribe ? 'faster-whisper-base' : null,
        metadataJson: JSON.stringify({ version: 'mock-speaking-recording-v1', exerciseId: target.exerciseId, part: target.part, contentType: stored.contentType, bytes: stored.bytes, sha256: stored.sha256, recordingRef: snapshot.recordingRef, transcriptionStatus }),
      },
    });
  } catch (error) {
    await removeMockRecordingFile(stored.filePath);
    throw error;
  }
  return snapshot;
}

export type MockRecordingPlayback = { filePath: string; contentType: string };

export async function getMockRecording(prisma: PrismaClient, sessionId: string, recordingId: string): Promise<MockRecordingPlayback> {
  const found = await findSession(prisma, sessionId);
  const parsedRecordingId = mockRecordingIdSchema.safeParse(recordingId);
  if (!parsedRecordingId.success) throw new MockServiceError(404, 'MOCK_RECORDING_NOT_FOUND', 'Mock recording not found.');
  const recording = await prisma.speakingRecording.findFirst({
    where: { id: parsedRecordingId.data, sessionId: found.session.id },
    select: { id: true, audioPath: true },
  });
  if (!recording) throw new MockServiceError(404, 'MOCK_RECORDING_NOT_FOUND', 'Mock recording not found.');
  const stored = resolveMockRecordingFile(found.session.id, recording.id, recording.audioPath);
  if (!stored || !(await assertMockRecordingFile(stored.filePath))) throw new MockServiceError(404, 'MOCK_RECORDING_NOT_FOUND', 'Mock recording not found.');
  return stored;
}

async function expireSession(prisma: PrismaClient, session: { id: string; status: 'ACTIVE' | 'ABANDONED'; metadataJson: string }, metadata: MockMetadata): Promise<boolean> {
  const expiredAt = new Date();
  const form = await sessionForm(metadata);
  const expiredMetadata: MockMetadata = { ...metadata, revision: nextRevision(metadata.revision), expiredAt: expiredAt.toISOString(), result: buildMockResult(form.exercises, metadata.response, expiredAt) };
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.studySession.updateMany({
      where: { id: session.id, learnerId: config.learnerId, mode: 'MOCK', status: session.status, metadataJson: session.metadataJson },
      data: { status: 'ABANDONED', completedAt: expiredAt, summary: 'Mock session expired', metadataJson: JSON.stringify(expiredMetadata) },
    });
    if (claimed.count !== 1) return false;
    await persistAttempts(tx, session.id, metadata.response, metadata.questionIds, expiredAt, form.exercises);
    return true;
  });
}

async function assertActive(prisma: PrismaClient, session: { id: string; status: string; metadataJson: string }, metadata: MockMetadata): Promise<void> {
  if (session.status === 'COMPLETED') throw new MockServiceError(409, 'MOCK_ALREADY_SUBMITTED', 'Mock session is already submitted.');
  if (session.status === 'ABANDONED') {
    if (metadata.expiredAt && !metadata.result) await expireSession(prisma, { ...session, status: 'ABANDONED' }, metadata);
    throw new MockServiceError(409, 'MOCK_EXPIRED', 'Mock session has expired.');
  }
  if (session.status !== 'ACTIVE') throw new MockServiceError(409, 'MOCK_EXPIRED', 'Mock session has expired.');
  if (metadata.expiresAt && mockSessionExpired(metadata.expiresAt)) {
    if (!(await expireSession(prisma, { ...session, status: 'ACTIVE' }, metadata)) && (await getMockSession(prisma, session.id)).status === 'SUBMITTED') {
      throw new MockServiceError(409, 'MOCK_ALREADY_SUBMITTED', 'Mock session is already submitted.');
    }
    throw new MockServiceError(409, 'MOCK_EXPIRED', 'Mock session has expired.');
  }
}

function validateResponse(response: MockResponse, form: MockForm): void {
  for (const skill of mockSkills) {
    const allowed = new Set(form.exercises[skill].map((exercise) => exercise.id));
    for (const item of response[skill]) if (!allowed.has(item.exerciseId)) throw new MockServiceError(400, 'MOCK_EXERCISE_INVALID', `${skill} response references an exercise outside this session.`);
  }
}

export function buildMockResult(exercises: Record<MockSkill, MockExercise[]>, response: MockResponse, submittedAt = new Date(), speakingAssessment?: SpeakingAssessment): MockResult {
  const sections = {} as Record<MockSkill, MockSectionResult>;
  for (const skill of mockSkills) {
    const byId = new Map(exercises[skill].map((exercise) => [exercise.id, exercise]));
    const objectiveScores = skill === 'LISTENING' || skill === 'READING' ? scoreObjectiveSkill(exercises[skill], response[skill]) : null;
    let answered = 0;
    let invalid = 0;
    let correct = 0;
    let incorrect = 0;
    for (const item of response[skill]) {
      const exercise = byId.get(item.exerciseId);
      if (!exercise) continue;
      if (skill === 'LISTENING' || skill === 'READING') {
        const answer = item.answer?.trim() ?? '';
        if (!answer) {
          if (hasResponseContent(item)) invalid += 1;
          continue;
        }
        const score = objectiveScores?.get(item.exerciseId) ?? null;
        if (score === null) {
          invalid += 1;
          continue;
        }
        answered += 1;
        if (score) correct += 1;
        else incorrect += 1;
      } else if (hasResponseContent(item)) {
        answered += 1;
      }
    }
    const total = exercises[skill].length;
    const sectionStatus = skill === 'LISTENING' || skill === 'READING'
      ? 'SCORED'
      : skill === 'SPEAKING' && speakingAssessment
        ? 'ASSESSED'
        : 'UNGRADED';
    sections[skill] = sectionStatus === 'SCORED'
      ? { status: 'SCORED', total, answered, unanswered: total - answered - invalid, invalid, correct, incorrect }
      : sectionStatus === 'ASSESSED'
        ? { status: 'ASSESSED', total, answered, unanswered: total - answered - invalid, invalid, correct: null, incorrect: null, assessment: { ...speakingAssessment!, overallBand: null, fluencyCoherence: null, pronunciation: null } }
        : { status: 'UNGRADED', total, answered, unanswered: total - answered - invalid, invalid, correct: null, incorrect: null };
  }
  return mockResultSchema.parse({
    status: 'SUBMITTED',
    submittedAt: submittedAt.toISOString(),
    sections,
    totals: {
      total: mockSkills.reduce((sum, skill) => sum + sections[skill].total, 0),
      answered: mockSkills.reduce((sum, skill) => sum + sections[skill].answered, 0),
      unanswered: mockSkills.reduce((sum, skill) => sum + sections[skill].unanswered, 0),
      invalid: mockSkills.reduce((sum, skill) => sum + sections[skill].invalid, 0),
      scoredTotal: sections.LISTENING.total + sections.READING.total,
      correct: (sections.LISTENING.status === 'SCORED' ? sections.LISTENING.correct : 0)
        + (sections.READING.status === 'SCORED' ? sections.READING.correct : 0),
      incorrect: (sections.LISTENING.status === 'SCORED' ? sections.LISTENING.incorrect : 0)
        + (sections.READING.status === 'SCORED' ? sections.READING.incorrect : 0),
    },
  });
}

async function persistAttempts(tx: Prisma.TransactionClient, sessionId: string, response: MockResponse, questionIds: Record<MockSkill, string[]>, submittedAt: Date | null, exercises: Record<MockSkill, MockExercise[]>): Promise<void> {
  const order = mockSkills.flatMap((skill) => questionIds[skill]);
  for (const skill of mockSkills) {
    const objectiveScores = skill === 'LISTENING' || skill === 'READING' ? scoreObjectiveSkill(exercises[skill], response[skill]) : null;
    for (const item of response[skill]) {
      const draftNumber = order.indexOf(item.exerciseId) + 1;
      const isCorrect = objectiveScores ? (objectiveScores.get(item.exerciseId) ?? null) : null;
      await tx.attempt.upsert({
        where: { sessionId_draftNumber: { sessionId, draftNumber } },
        update: { answerText: item.answer ?? item.transcript ?? null, answerJson: JSON.stringify(item), isCorrect, submittedAt, metadataJson: JSON.stringify({ mock: true, skill }) },
        create: { sessionId, exerciseId: item.exerciseId, draftNumber, answerText: item.answer ?? item.transcript ?? null, answerJson: JSON.stringify(item), isCorrect, startedAt: new Date(), submittedAt, metadataJson: JSON.stringify({ mock: true, skill }) },
      });
    }
  }
}

function sessionSnapshot(session: { id: string; status: string; startedAt: Date | null }, metadata: MockMetadata, form: MockForm, now = new Date()): MockSessionSnapshot {
  const status = session.status === 'CREATED' ? 'CREATED' : session.status === 'COMPLETED' ? 'SUBMITTED' : session.status === 'ABANDONED' ? 'EXPIRED' : 'ACTIVE';
  const startedAt = session.startedAt?.toISOString() ?? metadata.startedAt;
  if (status === 'ACTIVE' && !startedAt) throw new MockServiceError(500, 'MOCK_START_TIME_MISSING', 'Mock session start time is missing.');
  const result = metadata.result;
  const speaking = result?.sections.SPEAKING;
  const safeResult = result && speaking?.status === 'ASSESSED'
    ? { ...result, sections: { ...result.sections, SPEAKING: { ...speaking, assessment: { ...speaking.assessment, overallBand: null, fluencyCoherence: null, pronunciation: null } } } }
    : result;
  return {
    id: session.id,
    revision: metadata.revision,
    status,
    options: metadata.options,
    startedAt,
    expiresAt: metadata.expiresAt,
    remainingSeconds: status === 'ACTIVE' && metadata.expiresAt ? Math.max(0, Math.ceil((Date.parse(metadata.expiresAt) - now.getTime()) / 1000)) : 0,
    durationSeconds: metadata.durationSeconds,
    lastSavedAt: metadata.lastSavedAt,
    questions: form.questions,
    response: metadata.response,
    result: safeResult ?? null,
  };
}

function parseSessionOptions(value: unknown): MockSessionOptions {
  const parsed = mockSessionOptionsSchema.safeParse(value ?? {});
  if (!parsed.success) throw new MockServiceError(400, 'MOCK_OPTIONS_INVALID', parsed.error.issues[0]?.message ?? 'Mock session options are invalid.');
  return parsed.data;
}

export async function startMockSession(prisma: PrismaClient, input: MockSessionOptions = {}): Promise<MockSessionSnapshot> {
  const options = parseSessionOptions(input);
  const evaluation = evaluateReadiness(await loadExercises(prisma), options);
  if (evaluation.snapshot.status !== 'READY') throw new MockServiceError(409, 'MOCK_NOT_READY', 'Mock test remains DRAFT: content readiness gate has not passed.');
  const form = buildForm(evaluation.candidates, options);
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + durationSeconds * 1000).toISOString();
  const metadata: MockMetadata = {
    kind: 'mock',
    version: 'mock-v1',
    options,
    durationSeconds,
    startedAt: startedAt.toISOString(),
    expiresAt,
    questionIds: Object.fromEntries(mockSkills.map((skill) => [skill, form.exercises[skill].map((exercise) => exercise.id)])) as Record<MockSkill, string[]>,
    questionOptions: questionOptionsBySkill(form),
    exerciseSnapshots: snapshotExercises(form),
    revision: 0,
    response: emptyResponse(),
    lastSavedAt: null,
  };
  const session = await prisma.studySession.create({ data: { learnerId: config.learnerId, skill: 'LISTENING', mode: 'MOCK', goal: 'Complete full IELTS Academic Mock Test', status: 'ACTIVE', startedAt, metadataJson: JSON.stringify(metadata) } });
  return sessionSnapshot(session, metadata, form, startedAt);
}

export async function prepareMockSession(prisma: PrismaClient, input: MockSessionOptions = {}): Promise<MockSessionSnapshot> {
  const options = parseSessionOptions(input);
  const evaluation = evaluateReadiness(await loadExercises(prisma), options);
  if (evaluation.snapshot.status !== 'READY') throw new MockServiceError(409, 'MOCK_NOT_READY', 'Mock test remains DRAFT: content readiness gate has not passed.');
  const form = buildForm(evaluation.candidates, options);
  const metadata: MockMetadata = {
    kind: 'mock',
    version: 'mock-v1',
    options,
    durationSeconds,
    startedAt: null,
    expiresAt: null,
    questionIds: Object.fromEntries(mockSkills.map((skill) => [skill, form.exercises[skill].map((exercise) => exercise.id)])) as Record<MockSkill, string[]>,
    questionOptions: questionOptionsBySkill(form),
    exerciseSnapshots: snapshotExercises(form),
    revision: 0,
    response: emptyResponse(),
    lastSavedAt: null,
  };
  const session = await prisma.studySession.create({ data: { learnerId: config.learnerId, skill: 'LISTENING', mode: 'MOCK', goal: 'Prepare full IELTS Academic Mock Test', status: 'CREATED', startedAt: null, metadataJson: JSON.stringify(metadata) } });
  return sessionSnapshot(session, metadata, form);
}

export async function startPreparedMockSession(prisma: PrismaClient, sessionId: string): Promise<MockSessionSnapshot> {
  const found = await findSession(prisma, sessionId);
  if (found.session.status === 'ACTIVE') return getMockSession(prisma, sessionId);
  if (found.session.status !== 'CREATED') throw new MockServiceError(409, 'MOCK_NOT_STARTABLE', 'Mock form is no longer waiting to start.');
  await sessionForm(found.metadata);
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + found.metadata.durationSeconds * 1000).toISOString();
  const metadata: MockMetadata = { ...found.metadata, revision: nextRevision(found.metadata.revision), startedAt: startedAt.toISOString(), expiresAt };
  const claimed = await prisma.studySession.updateMany({
    where: { id: sessionId, learnerId: config.learnerId, mode: 'MOCK', status: 'CREATED' },
    data: { status: 'ACTIVE', startedAt, metadataJson: JSON.stringify(metadata) },
  });
  if (claimed.count !== 1) return getMockSession(prisma, sessionId);
  return getMockSession(prisma, sessionId);
}

export async function getMockSession(prisma: PrismaClient, sessionId: string): Promise<MockSessionSnapshot> {
  let found = await findSession(prisma, sessionId);
  while (true) {
    const expiredActive = found.session.status === 'ACTIVE' && Boolean(found.metadata.expiresAt && mockSessionExpired(found.metadata.expiresAt));
    const unscoredExpired = found.session.status === 'ABANDONED' && Boolean(found.metadata.expiredAt && !found.metadata.result);
    if (!expiredActive && !unscoredExpired) break;
    await expireSession(prisma, { ...found.session, status: expiredActive ? 'ACTIVE' : 'ABANDONED' }, found.metadata);
    found = await findSession(prisma, sessionId);
  }
  return sessionSnapshot(found.session, found.metadata, await sessionForm(found.metadata));
}

function speakingTranscript(response: MockResponse): string {
  return response.SPEAKING
    .map((item) => {
      const text = (item.transcript ?? item.answer ?? '').trim();
      return text ? `${item.part ?? 'Speaking'}:\n${text}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

function speakingFeedback(assessment: SpeakingAssessment): string {
  return [
    'Speaking transcript feedback; overall band, fluency and pronunciation are ungraded.',
    `Confidence: ${Math.round(assessment.confidence * 100)}%`,
    'Strengths:',
    ...assessment.strengths.map((item) => `- ${item}`),
    'Priority problems:',
    ...assessment.priorityProblems.map((item) => `- ${item}`),
    'Recommended focus:',
    ...assessment.recommendedFocus.map((item) => `- ${item}`),
    'This is an AI-assisted estimate, not an official IELTS score.',
  ].join('\n');
}

function isSubmittedRetry(metadata: MockMetadata, response: MockResponse, expectedRevision: number): boolean {
  return Boolean(metadata.submittedRequest
    && JSON.stringify(metadata.submittedRequest.response) === JSON.stringify(response)
    && (metadata.submittedRequest.expectedRevision === expectedRevision || metadata.revision === expectedRevision));
}

async function save(prisma: PrismaClient, sessionId: string, incoming: MockResponse, expectedRevision: number, submit: boolean): Promise<MockSessionSnapshot> {
  while (true) {
    const found = await findSession(prisma, sessionId);
    if (submit && found.session.status === 'COMPLETED') {
      if (isSubmittedRetry(found.metadata, incoming, expectedRevision)) return getMockSession(prisma, sessionId);
      throw staleRevisionError();
    }
    await assertActive(prisma, found.session, found.metadata);
    if (found.metadata.revision !== expectedRevision) throw staleRevisionError();
    const form = await sessionForm(found.metadata);
    validateResponse(incoming, form);
    const response = mergeMockResponses(found.metadata.response, incoming);
    const acceptedAt = new Date();
    const result = submit ? buildMockResult(form.exercises, response, acceptedAt) : found.metadata.result;
    const metadata: MockMetadata = {
      ...found.metadata,
      revision: nextRevision(found.metadata.revision),
      response,
      lastSavedAt: acceptedAt.toISOString(),
      result,
      ...(submit ? { submittedRequest: { expectedRevision, response: incoming } } : {}),
    };
    const metadataJson = JSON.stringify(metadata);
    let outcome: 'saved' | 'changed' | 'expired';
    try {
      outcome = await prisma.$transaction(async (tx) => {
        if (found.metadata.expiresAt && mockSessionExpired(found.metadata.expiresAt, acceptedAt)) return 'expired';
        const claimed = await tx.studySession.updateMany({
          where: { id: sessionId, learnerId: config.learnerId, mode: 'MOCK', status: 'ACTIVE', metadataJson: found.session.metadataJson },
          data: submit ? { status: 'COMPLETED', completedAt: acceptedAt, summary: 'Mock response submitted', metadataJson } : { metadataJson },
        });
        if (claimed.count !== 1) return 'changed';
        await persistAttempts(tx, sessionId, response, found.metadata.questionIds, submit ? acceptedAt : null, form.exercises);
        return 'saved';
      });
    } catch (error) {
      if (!(error instanceof MockServiceError) || error.code !== 'MOCK_EXPIRED') throw error;
      outcome = 'expired';
    }
    if (outcome === 'expired') {
      const current = await getMockSession(prisma, sessionId);
      if (current.status === 'SUBMITTED') {
        const submitted = await findSession(prisma, sessionId);
        if (submit && isSubmittedRetry(submitted.metadata, incoming, expectedRevision)) return current;
        throw staleRevisionError();
      }
      throw new MockServiceError(409, 'MOCK_EXPIRED', 'Mock session has expired.');
    }
    if (outcome === 'changed') continue;
    if (submit) {
      const transcript = speakingTranscript(response);
      if (transcript) {
        try {
          const speakingResult = await assessSpeakingTranscript(prisma, { sessionId, transcript });
          const assessedMetadata: MockMetadata = { ...metadata, result: buildMockResult(form.exercises, response, acceptedAt, speakingResult.assessment) };
          const assessedMetadataJson = JSON.stringify(assessedMetadata);
          await prisma.$transaction(async (tx) => {
            const claimed = await tx.studySession.updateMany({
              where: { id: sessionId, learnerId: config.learnerId, mode: 'MOCK', status: 'COMPLETED', metadataJson },
              data: { metadataJson: assessedMetadataJson },
            });
            if (claimed.count !== 1) return;
            const { assessment, provider } = speakingResult;
            await tx.assessment.create({
              data: {
                sessionId,
                draftNumber: 1,
                assessmentType: 'SPEAKING',
                overallBand: assessment.overallBand,
                confidence: assessment.confidence,
                subscoresJson: JSON.stringify({ fluencyCoherence: assessment.fluencyCoherence, lexicalResource: assessment.lexicalResource, grammaticalRangeAccuracy: assessment.grammaticalRangeAccuracy, pronunciation: assessment.pronunciation }),
                findingsJson: JSON.stringify({ strengths: assessment.strengths, priorityProblems: assessment.priorityProblems, evidence: assessment.evidence }),
                feedbackMarkdown: speakingFeedback(assessment),
                modelProvider: provider.type,
                modelName: provider.model,
                promptVersion: provider.promptVersion,
              },
            });
          });
        } catch {
          // Objective answers stay committed; Speaking remains ungraded when its optional assessment fails.
        }
      }
    }
    return getMockSession(prisma, sessionId);
  }
}

export async function saveMockResponses(prisma: PrismaClient, sessionId: string, response: MockResponse, expectedRevision: number): Promise<MockSessionSnapshot> {
  try {
    return await save(prisma, sessionId, response, expectedRevision, false);
  } catch (error) {
    if (error instanceof MockServiceError && error.code === 'MOCK_ALREADY_SUBMITTED') {
      const current = await getMockSession(prisma, sessionId);
      if (current.revision !== expectedRevision) throw staleRevisionError();
      return current;
    }
    throw error;
  }
}

export async function submitMockSession(prisma: PrismaClient, sessionId: string, response: MockResponse, expectedRevision: number): Promise<MockSessionSnapshot> {
  try {
    return await save(prisma, sessionId, response, expectedRevision, true);
  } catch (error) {
    if (error instanceof MockServiceError && error.code === 'MOCK_ALREADY_SUBMITTED') {
      const current = await getMockSession(prisma, sessionId);
      if (current.revision !== expectedRevision) throw staleRevisionError();
      return current;
    }
    throw error;
  }
}

export async function leaveMockSession(prisma: PrismaClient, sessionId: string, expectedRevision: number, response?: MockResponse): Promise<MockSessionSnapshot> {
  if (response) return submitMockSession(prisma, sessionId, response, expectedRevision);
  const found = await findSession(prisma, sessionId);
  return submitMockSession(prisma, sessionId, found.metadata.response, expectedRevision);
}

export { enterMockSection, exitMockSection, getMockTimingAggregates, MockTimingServiceError } from './mock-timing-service';
export type { MockTimingAggregates, MockTimingSectionAggregate } from './mock-timing-service';
