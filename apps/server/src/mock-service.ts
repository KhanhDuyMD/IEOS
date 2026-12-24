import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { MockResponse, MockResult, MockReadinessSnapshot, MockSessionOptions, MockSessionSnapshot, MockSkill, SpeakingAssessment } from '@ielts/shared';
import { mockResponseSchema, mockResultSchema, mockSessionOptionsSchema, mockSessionRevisionSchema, mockSkills } from '@ielts/shared';
import { assessMockWriting, assessSpeakingTranscript } from './assessment-service';
import { config } from './config';
import { assertMockRecordingFile, mockRecordingMaxBytes, persistMockRecordingFile, recordingFormatFor, removeMockRecordingFile, resolveMockRecordingFile, transcribeLocalAudio } from './stt-service';
import { buildForm, evaluateReadiness, exercisePart, loadExercises, questionOptionsBySkill, sessionForm, snapshotExercises } from './mock-catalog';
import { buildMockResult, persistAttempts } from './mock-results';
import {
  durationSeconds, mockQuestionIdsSchema, mockQuestionOptionsSchema, mockExerciseSnapshotsSchema, mockRecordingIdSchema, mockRecordingSnapshotSchema, mockRecordingTargetSchema,
  mockSessionIdSchema, MockServiceError, parseJson, submittedRequestSchema,
  type MockForm, type MockMetadata, type MockRecordingSnapshot, type MockRecordingUpload,
} from './mock-types';

export { MockServiceError } from './mock-types';
export type { MockExercise, MockRecordingSnapshot, MockRecordingUpload } from './mock-types';
export { buildForm, evaluateReadiness, orderMockCandidates, stimulusRefs } from './mock-catalog';
export { buildMockResult } from './mock-results';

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
function sessionSnapshot(session: { id: string; status: string; startedAt: Date | null }, metadata: MockMetadata, form: MockForm, now = new Date()): MockSessionSnapshot {
  const status = session.status === 'CREATED' ? 'CREATED' : session.status === 'COMPLETED' ? 'SUBMITTED' : session.status === 'ABANDONED' ? 'EXPIRED' : 'ACTIVE';
  const startedAt = session.startedAt?.toISOString() ?? metadata.startedAt;
  if (status === 'ACTIVE' && !startedAt) throw new MockServiceError(500, 'MOCK_START_TIME_MISSING', 'Mock session start time is missing.');
  const result = metadata.result;
  const speaking = result?.sections.SPEAKING;
  const safeResult = result && speaking?.status === 'ASSESSED' && 'assessment' in speaking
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

function writingSubmissionText(response: MockResponse, exercises: MockForm['exercises']['WRITING']): { prompt: string; text: string } {
  const prompt = exercises.map((item) => `${item.title}:\n${item.promptMarkdown}`).join('\n\n');
  const text = response.WRITING
    .map((item) => {
      const value = (item.answer ?? '').trim();
      return value ? `${item.part ?? 'Writing'}:\n${value}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
  return { prompt, text };
}

function writingFeedback(assessment: import('@ielts/shared').WritingAssessment): string {
  return [
    `Writing estimate: Band ${assessment.overallBand.toFixed(1)} (TR ${assessment.taskResponse.toFixed(1)} · CC ${assessment.coherenceCohesion.toFixed(1)} · LR ${assessment.lexicalResource.toFixed(1)} · GRA ${assessment.grammaticalRangeAccuracy.toFixed(1)})`,
    'Strengths:',
    ...assessment.strengths.map((item) => `- ${item}`),
    'Priority problems:',
    ...assessment.priorityProblems.map((item) => `- ${item}`),
    'Recommended focus:',
    ...assessment.recommendedFocus.map((item) => `- ${item}`),
  ].join('\n');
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

const mockAssessmentsInFlight = new Set<string>();

export async function assessMockSession(prisma: PrismaClient, sessionId: string): Promise<MockSessionSnapshot> {
  if (mockAssessmentsInFlight.has(sessionId)) return getMockSession(prisma, sessionId);
  const found = await findSession(prisma, sessionId);
  if (found.session.status !== 'COMPLETED') throw new MockServiceError(409, 'MOCK_NOT_SUBMITTED', 'Mock session must be submitted before assessment.');
  if (mockAssessmentsInFlight.has(sessionId)) return getMockSession(prisma, sessionId);
  mockAssessmentsInFlight.add(sessionId);
  try {
    const form = await sessionForm(found.metadata);
    const result = found.metadata.result;
    const current = sessionSnapshot(found.session, found.metadata, form);
    if (!result) return current;

    const writing = writingSubmissionText(found.metadata.response, form.exercises.WRITING);
    const transcript = speakingTranscript(found.metadata.response);
    const assessWriting = result.sections.WRITING.status === 'UNGRADED' && Boolean(writing.text);
    const assessSpeaking = result.sections.SPEAKING.status === 'UNGRADED' && Boolean(transcript);
    if (!assessWriting && !assessSpeaking) return current;

    let writingResult: Awaited<ReturnType<typeof assessMockWriting>> | undefined;
    let speakingResult: Awaited<ReturnType<typeof assessSpeakingTranscript>> | undefined;
    if (assessWriting) {
      try {
        writingResult = await assessMockWriting(prisma, { sessionId, prompt: writing.prompt, response: writing.text });
      } catch {
        // Optional Writing assessment failure must not discard objective answers.
      }
    }
    if (assessSpeaking) {
      try {
        speakingResult = await assessSpeakingTranscript(prisma, { sessionId, transcript });
      } catch {
        // Optional Speaking assessment failure must not discard objective answers.
      }
    }
    if (!writingResult && !speakingResult) return current;

    const tutorSections: string[] = [];
    if (writingResult) tutorSections.push(`### Writing\n${writingFeedback(writingResult.assessment)}`);
    if (speakingResult) tutorSections.push(`### Speaking\n${speakingFeedback(speakingResult.assessment)}`);
    const tutorFeedback = [result.tutorFeedback, ...tutorSections].filter(Boolean).join('\n\n');
    const speakingSection = result.sections.SPEAKING;
    const writingSection = result.sections.WRITING;
    const rebuiltResult = buildMockResult(
      form.exercises,
      found.metadata.response,
      new Date(result.submittedAt),
      speakingResult?.assessment ?? (speakingSection.status === 'ASSESSED' && 'assessment' in speakingSection ? speakingSection.assessment : undefined),
      writingResult?.assessment ?? (writingSection.status === 'ASSESSED' && 'writingAssessment' in writingSection ? writingSection.writingAssessment : undefined),
      tutorFeedback,
    );
    const assessedMetadata: MockMetadata = {
      ...found.metadata,
      result: mockResultSchema.parse({
        ...rebuiltResult,
        sections: {
          ...rebuiltResult.sections,
          LISTENING: result.sections.LISTENING,
          READING: result.sections.READING,
        },
        totals: {
          ...rebuiltResult.totals,
          scoredTotal: result.totals.scoredTotal,
          correct: result.totals.correct,
          incorrect: result.totals.incorrect,
        },
      }),
    };
    const assessedMetadataJson = JSON.stringify(assessedMetadata);
    try {
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.studySession.updateMany({
          where: { id: sessionId, learnerId: config.learnerId, mode: 'MOCK', status: 'COMPLETED', metadataJson: found.session.metadataJson },
          data: { metadataJson: assessedMetadataJson },
        });
        if (claimed.count !== 1) return;
        if (writingResult) {
          const { assessment, provider } = writingResult;
          await tx.assessment.create({
            data: {
              sessionId,
              draftNumber: 1,
              assessmentType: 'WRITING',
              overallBand: assessment.overallBand,
              confidence: assessment.confidence,
              subscoresJson: JSON.stringify({
                taskResponse: assessment.taskResponse,
                coherenceCohesion: assessment.coherenceCohesion,
                lexicalResource: assessment.lexicalResource,
                grammaticalRangeAccuracy: assessment.grammaticalRangeAccuracy,
              }),
              findingsJson: JSON.stringify({
                strengths: assessment.strengths,
                priorityProblems: assessment.priorityProblems,
                evidence: assessment.evidence,
              }),
              feedbackMarkdown: writingFeedback(assessment),
              modelProvider: provider.type,
              modelName: provider.model,
              promptVersion: provider.promptVersion,
            },
          });
        }
        if (speakingResult) {
          const { assessment, provider } = speakingResult;
          await tx.assessment.create({
            data: {
              sessionId,
              draftNumber: 2,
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
        }
      });
    } catch {
      // Objective answers stay committed when optional assessment persistence fails.
    }
    return getMockSession(prisma, sessionId);
  } finally {
    mockAssessmentsInFlight.delete(sessionId);
  }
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
    return submit ? assessMockSession(prisma, sessionId) : getMockSession(prisma, sessionId);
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

