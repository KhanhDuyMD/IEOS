import express from 'express';
import { isIP } from 'node:net';
import pinoHttp from 'pino-http';
import { z } from 'zod';
import { createProvider } from '@ielts/ai-core';
import { diagnosticStudyPlanRequestSchema, diagnosticSubmitSchema, mockLeaveRequestSchema, mockResponseRequestSchema, mockSessionCreateRequestSchema, mockSessionSnapshotSchema, planTaskActionSchema, practiceAnswerSchema, profileUpdateSchema, providerConfigSchema, shadowingClipCreateSchema, skills, tutorChatRequestSchema, vocabularyInputSchema } from '@ielts/shared';
import { assessSpeakingTranscript, completeWritingSubmission } from './assessment-service';
import { logger } from './logger';
import {
  ensureLocalData,
  exportBackup,
  getDashboard,
  getErrorPatterns,
  getProgress,
  getProfile,
  getLatestWritingSession,
  getProviderConfig,
  getPracticeExercise,
  getPracticeExercises,
  getPracticeExerciseLesson,
  getWritingExercise,
  PracticeExerciseError,
  addVocabulary,
  extractVocabulary,
  getVocabulary,
  reviewErrorPattern,
  reviewVocabulary,
  saveProviderConfig,
  startWritingSession,
  submitPracticeAttempt,
  updateProfile,
  resetLearningProgress,
  saveWritingDraft,
  WritingDraftError,
} from './repositories';
import { claimDiagnosticPlanJobRerun, getDiagnosticPlanJob, refreshStudyPlan } from './planner-service';
import {
  answerTutorChat,
  createDiagnosticStudyPlan,
  enqueueDiagnosticStudyPlan,
  explainMistake,
  explainMistakeRequestSchema,
  upgradeSpeakingRequestSchema,
  upgradeSpeakingResponse,
} from './tutor-service';
import { completeDiagnostic, completeDiagnosticRetest, getLatestDiagnosticResult, startDiagnostic, startDiagnosticRetest } from './diagnostic-service';
import { mockRecordingMaxBytes, mockRecordingMimeTypes, transcribeLocalAudio } from './stt-service';
import { assessMockSession, getMockReadiness, getMockRecording, getMockSession, leaveMockSession, MockServiceError, prepareMockSession, saveMockRecording, saveMockResponses, startMockSession, startPreparedMockSession, submitMockSession } from './mock-service';
import { createShadowingClip, getShadowingAttemptAudio, getShadowingClip, getShadowingClips, saveShadowingAttempt, ShadowingServiceError } from './shadowing-service';
import { getVocabularyReview, submitVocabularyReview } from './vocabulary-review';
import { VocabularyReviewConflictError, ErrorPatternReviewConflictError } from './vocabulary-review-conflict';
import { completePlanTask, getDailyPlan, selectPersonalizedExercises, skipPlanTask, startPlanTask } from './plan-execution-service';
import { enterMockSection, exitMockSection, getMockTimingAggregates, mockTimingSkillSchema, MockTimingServiceError } from './mock-timing-service';
import { getProgressReport } from './progress-report-service';
import { getContentHealth } from './content-health-service';
import { getDueQueue, getSpeakingEvidence, getTutorJobCenter, reviseSpeakingEvidence } from './learning-features-service';
import { getAgentRunAggregates, getAgentRunDetail, listAgentRuns, agentRunFilterSchema, agentRunListQuerySchema } from './agent-run-service';
import { buildRemediationPlan, remediationRequestSchema } from './remediation-agent-service';
import { getMockAnalytics } from './mock-analytics-service';
import { alignShadowingTranscript, isShadowingAlignmentTooLarge, SHADOWING_ALIGNMENT_MAX_RAW_TEXT_LENGTH, SHADOWING_ALIGNMENT_TOO_LARGE_CODE, ShadowingAlignmentTooLargeError } from './shadowing-alignment';
import { createMemoryItem, deleteMemoryItem, getMemoryItem, listMemoryItems, searchMemoryItems, updateMemoryItem } from './learner-memory-service';
import { AssessmentCalibrationUnavailableError, calibrateAssessment, localCalibrationInputSchema, localReviewInputSchema, reviewAssessment } from './assessment-review-service';
import { config } from './config';
import { getAnyLesson, lessonAnyIdSchema, lessonProgressInputSchema, LessonRoadmapError, listLibraryLessons, listRoadmapLessons, saveLessonProgress } from './lesson-roadmap-service';
import type { PrismaClient } from '@prisma/client';

const writingSubmissionRequestSchema = z.object({
  response: z.string().min(50).max(20000).refine((response) => response.trim().length >= 50, 'String must contain at least 50 character(s)'),
  draftNumber: z.number().int().min(1).max(2).default(1),
  expectedRevision: z.number().int().min(0).max(2_147_483_646),
}).strict();
const writingDraftPathSchema = z.object({
  sessionId: z.string().trim().min(1).max(120),
  draftNumber: z.string().regex(/^[12]$/).transform(Number),
}).strict();
const writingDraftRequestSchema = z.object({
  response: z.string().max(20000),
  expectedRevision: z.number().int().min(0).max(2_147_483_646),
}).strict();
const writingSessionIdSchema = z.string().trim().min(1).max(120);
const errorReviewSchema = z.object({ correct: z.boolean() });
const vocabularyReviewSchema = z.object({ recalled: z.boolean(), used: z.boolean().default(false) });
const vocabularyExtractSchema = z.object({ text: z.string().trim().min(10).max(20000) });
const practiceSkillSchema = z.enum(skills);
const mockRecordingQuerySchema = z.object({
  exerciseId: z.string().trim().min(1).max(120),
  part: z.enum(['PART_1', 'PART_2', 'PART_3']),
  transcribe: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
}).strict();
const mockReadinessQuerySchema = z.object({
  formId: z.string().trim().min(1).max(120).optional(),
}).strict();
const shadowingAttemptQuerySchema = z.object({
  captionId: z.string().trim().min(1).max(120),
  transcribe: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
}).strict();
const vocabularyReviewQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(10),
}).strict();
const resetLearningProgressSchema = z.object({ confirmation: z.literal('RESET_LEARNING_PROGRESS') }).strict();
const planTaskIdSchema = z.string().trim().min(1).max(200);
const planTaskActionRequestSchema = planTaskActionSchema.extend({ sessionId: z.string().trim().min(1).max(120).optional() }).strict();
const planSkillSchema = z.enum(skills);
const speakingAssessmentRequestSchema = z.object({
  transcript: z.string().trim().min(1).max(20000),
  prompt: z.string().trim().max(4000).optional(),
  sessionId: z.string().trim().min(1).max(120).optional(),
  context: z.record(z.unknown()).optional(),
}).strict();
const transcriptRevisionSchema = z.object({ transcript: z.string().trim().min(1).max(20000) }).strict();
const shadowingAlignmentSchema = z.object({
  targetText: z.string().max(SHADOWING_ALIGNMENT_MAX_RAW_TEXT_LENGTH, { message: SHADOWING_ALIGNMENT_TOO_LARGE_CODE }),
  transcript: z.string().max(SHADOWING_ALIGNMENT_MAX_RAW_TEXT_LENGTH, { message: SHADOWING_ALIGNMENT_TOO_LARGE_CODE }).nullable(),
  durationMs: z.number().finite().nonnegative().nullable().optional(),
}).strict().superRefine((input, context) => {
  if (isShadowingAlignmentTooLarge(input)) context.addIssue({ code: 'custom', message: SHADOWING_ALIGNMENT_TOO_LARGE_CODE });
});
const memoryQuerySchema = z.object({ kind: z.string().trim().min(1).max(80).optional(), active: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();
const memorySearchQuerySchema = memoryQuerySchema.extend({ query: z.string().trim().min(1).max(200) }).strict();

const trustedBrowserOrigins = new Set([
  ...(['http:', 'https:'] as const).flatMap((protocol) =>
    ['127.0.0.1', 'localhost'].map((hostname) => new URL(`${protocol}//${hostname}:${config.port}`).origin)),
]);

function isLoopbackHostname(hostname: string): boolean {
  const value = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (value === 'localhost') return true;
  if (isIP(value) === 4) return Number(value.split('.')[0]) === 127;
  return isIP(value) === 6 && value === '::1';
}

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  try {
    const url = new URL(`http://${host}`);
    return !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' && isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}

function isTrustedBrowserOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.origin === origin && (trustedBrowserOrigins.has(url.origin)
      || url.protocol === 'http:' && isLoopbackHostname(url.hostname) && Number(url.port) >= 5173);
  } catch {
    return false;
  }
}

function providerDestinationChanged(
  input: { providerType: string; baseUrl?: string | null },
  current: { providerType: string; baseUrl?: string | null } | null,
): boolean {
  return current !== null && (input.providerType !== current.providerType || (input.baseUrl ?? null) !== current.baseUrl);
}

function rejectConfiguredProviderKeyReuse(res: express.Response) {
  return res.status(400).json({
    error: { code: 'PROVIDER_KEY_REQUIRED', message: 'Enter the API key again when changing provider type or base URL.' },
  });
}

function sendMockSession(res: express.Response, snapshot: unknown, status = 200): void {
  const parsed = mockSessionSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) throw new MockServiceError(500, 'MOCK_RESPONSE_INVALID', 'Mock API response failed schema validation.');
  res.status(status).json(parsed.data);
}

export function createApp(prisma: PrismaClient): express.Express {
  const app = express();
  app.use((req, res, next) => {
    if (!isLoopbackHost(req.get('host'))) {
      return res.status(400).json({ error: { code: 'HOST_NOT_ALLOWED', message: 'Host must be localhost.' } });
    }
    const origin = req.get('origin');
    const requestPath = req.path.toLowerCase();
    if ((requestPath === '/api' || requestPath.startsWith('/api/')) && origin !== undefined && !isTrustedBrowserOrigin(origin)) {
      return res.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Origin is not allowed.' } });
    }
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger }));

  app.get('/api/v1/health', (_req, res) => res.json({ status: 'ok' }));

  app.get('/api/v1/content/health', async (_req, res) => {
    res.json(await getContentHealth(prisma));
  });

  app.get('/api/v1/agent-runs', async (req, res) => {
    const input = agentRunListQuerySchema.parse(req.query);
    await ensureLocalData(prisma);
    res.json(await listAgentRuns(prisma, config.learnerId, input));
  });

  app.get('/api/v1/agent-runs/aggregates', async (req, res) => {
    const input = agentRunFilterSchema.parse(req.query);
    await ensureLocalData(prisma);
    res.json(await getAgentRunAggregates(prisma, config.learnerId, input));
  });

  app.get('/api/v1/agent-runs/:id', async (req, res) => {
    await ensureLocalData(prisma);
    const run = await getAgentRunDetail(prisma, config.learnerId, req.params.id);
    if (!run) return res.status(404).json({ error: { code: 'AGENT_RUN_NOT_FOUND', message: 'Agent run not found.' } });
    res.json(run);
  });

  app.post('/api/v1/agent/remediate', async (req, res) => {
    const input = remediationRequestSchema.parse(req.body ?? {});
    await ensureLocalData(prisma);
    res.json(await buildRemediationPlan(prisma, input));
  });

  app.get('/api/v1/agent/runs/summary', async (_req, res) => {
    await ensureLocalData(prisma);
    const [aggregates, recentRuns] = await Promise.all([
      getAgentRunAggregates(prisma, config.learnerId),
      listAgentRuns(prisma, config.learnerId, { page: 1, pageSize: 10 }),
    ]);
    res.json({ aggregates, recentRuns });
  });

  app.get('/api/v1/profile', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getProfile(prisma));
  });

  app.patch('/api/v1/profile', async (req, res) => {
    const input = profileUpdateSchema.parse(req.body);
    await ensureLocalData(prisma);
    await updateProfile(prisma, input);
    res.json(await getProfile(prisma));
  });

  app.post('/api/v1/profile/reset', async (req, res) => {
    resetLearningProgressSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await resetLearningProgress(prisma));
  });

  app.get('/api/v1/dashboard', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getDashboard(prisma));
  });

  app.post('/api/v1/plans/refresh', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await refreshStudyPlan(prisma));
  });

  app.post('/api/v1/plans/from-diagnostic', async (req, res) => {
    const input = diagnosticStudyPlanRequestSchema.parse(req.body ?? {});
    await ensureLocalData(prisma);
    const diagnosticId = input.diagnosticId;
    if (!diagnosticId) return res.status(400).json({ error: { code: 'DIAGNOSTIC_ID_REQUIRED', message: 'Diagnostic ID is required.' } });
    const job = await enqueueDiagnosticStudyPlan(prisma, diagnosticId);
    res.status(202).json({ id: job.id, diagnosticId, status: job.jobStatus ?? 'QUEUED', attempts: job.jobAttempts, fallbackReason: job.fallbackReason, updatedAt: job.jobUpdatedAt?.toISOString() ?? null });
  });

  app.get('/api/v1/plans/from-diagnostic/:diagnosticId', async (req, res) => {
    const diagnosticId = z.string().trim().min(1).max(120).parse(req.params.diagnosticId);
    await ensureLocalData(prisma);
    const job = await getDiagnosticPlanJob(prisma, diagnosticId);
    if (!job) return res.status(404).json({ error: { code: 'PLAN_JOB_NOT_FOUND', message: 'Tutor plan job not found.' } });
    res.json({ id: job.id, diagnosticId, status: job.jobStatus ?? 'FAILED', attempts: job.jobAttempts, fallbackReason: job.fallbackReason, updatedAt: job.jobUpdatedAt?.toISOString() ?? null, plan: job.jobStatus === 'TUTOR' || job.jobStatus === 'FALLBACK' ? await createDiagnosticStudyPlan(prisma, diagnosticId, job.id) : null });
  });

  app.get('/api/v1/plans/daily', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getDailyPlan(prisma));
  });

  app.get('/api/v1/plans/due', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getDueQueue(prisma));
  });

  app.get('/api/v1/mock/analytics', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getMockAnalytics(prisma));
  });

  app.get('/api/v1/plans/job-center/:diagnosticId', async (req, res) => {
    const diagnosticId = z.string().trim().min(1).max(120).parse(req.params.diagnosticId);
    await ensureLocalData(prisma);
    const job = await getTutorJobCenter(prisma, diagnosticId);
    if (!job) return res.status(404).json({ error: { code: 'PLAN_JOB_NOT_FOUND', message: 'Tutor plan job not found.' } });
    res.json(job);
  });

  app.post('/api/v1/plans/job-center/:diagnosticId/rerun', async (req, res) => {
    const diagnosticId = z.string().trim().min(1).max(120).parse(req.params.diagnosticId);
    await ensureLocalData(prisma);
    const job = await getDiagnosticPlanJob(prisma, diagnosticId);
    if (!job) return res.status(404).json({ error: { code: 'PLAN_JOB_NOT_FOUND', message: 'Tutor plan job not found.' } });
    const claim = await claimDiagnosticPlanJobRerun(prisma, job.id);
    if (claim.count !== 1) return res.status(409).json({ error: { code: 'PLAN_JOB_NOT_RERUNNABLE', message: 'Only failed Tutor jobs without task progress can be rerun.' } });
    const next = await enqueueDiagnosticStudyPlan(prisma, diagnosticId);
    res.status(202).json({ id: next.id, diagnosticId, status: next.jobStatus ?? 'QUEUED', attempts: next.jobAttempts, fallbackReason: next.fallbackReason });
  });

  app.post('/api/v1/plans/tasks/:taskId/start', async (req, res) => {
    const taskId = planTaskIdSchema.parse(req.params.taskId);
    await ensureLocalData(prisma);
    res.status(201).json(await startPlanTask(prisma, taskId));
  });

  app.post('/api/v1/plans/tasks/:taskId/complete', async (req, res) => {
    const taskId = planTaskIdSchema.parse(req.params.taskId);
    const input = planTaskActionRequestSchema.parse(req.body ?? {});
    await ensureLocalData(prisma);
    res.json(await completePlanTask(prisma, taskId, input));
  });

  app.post('/api/v1/plans/tasks/:taskId/skip', async (req, res) => {
    const taskId = planTaskIdSchema.parse(req.params.taskId);
    const input = planTaskActionRequestSchema.parse(req.body ?? {});
    await ensureLocalData(prisma);
    res.json(await skipPlanTask(prisma, taskId, input));
  });

  app.get('/api/v1/plans/exercises/:skill', async (req, res) => {
    const skill = planSkillSchema.parse(req.params.skill);
    await ensureLocalData(prisma);
    res.json({ exercises: await selectPersonalizedExercises(prisma, skill) });
  });

  app.get('/api/v1/practice/writing/exercise', async (_req, res) => {
    await ensureLocalData(prisma);
    const exercise = await getWritingExercise(prisma);
    res.json({ id: exercise.id, title: exercise.title, promptMarkdown: exercise.promptMarkdown, skill: exercise.skill, exerciseType: exercise.exerciseType });
  });

  app.post('/api/v1/diagnostic/sessions', async (_req, res) => {
    await ensureLocalData(prisma);
    res.status(201).json(await startDiagnostic(prisma));
  });

  app.post('/api/v1/diagnostic/retest/:skill', async (req, res) => {
    const skill = planSkillSchema.parse(req.params.skill);
    await ensureLocalData(prisma);
    res.status(201).json(await startDiagnosticRetest(prisma, skill));
  });

  app.get('/api/v1/diagnostic/latest', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ result: await getLatestDiagnosticResult(prisma) });
  });

  app.post('/api/v1/diagnostic/sessions/:diagnosticId/complete', async (req, res) => {
    const input = diagnosticSubmitSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await completeDiagnostic(prisma, req.params.diagnosticId, input));
  });

  app.post('/api/v1/diagnostic/retest/:diagnosticId/complete', async (req, res) => {
    const input = diagnosticSubmitSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await completeDiagnosticRetest(prisma, req.params.diagnosticId, input));
  });

  app.get('/api/v1/mock/readiness', async (req, res) => {
    const query = mockReadinessQuerySchema.parse({ formId: req.query.formId });
    await ensureLocalData(prisma);
    res.json(await getMockReadiness(prisma, query.formId ? { formId: query.formId } : {}));
  });

  app.post('/api/v1/mock/sessions', async (req, res) => {
    const input = mockSessionCreateRequestSchema.parse(req.body ?? {});
    await ensureLocalData(prisma);
    sendMockSession(res, input.start ? await startMockSession(prisma, input.options) : await prepareMockSession(prisma, input.options), 201);
  });

  app.get('/api/v1/mock/sessions/:sessionId', async (req, res) => {
    await ensureLocalData(prisma);
    sendMockSession(res, await getMockSession(prisma, req.params.sessionId));
  });

  app.post('/api/v1/mock/sessions/:sessionId/start', async (req, res) => {
    await ensureLocalData(prisma);
    sendMockSession(res, await startPreparedMockSession(prisma, req.params.sessionId));
  });

  app.post('/api/v1/mock/sessions/:sessionId/recordings', express.raw({ type: [...mockRecordingMimeTypes], limit: mockRecordingMaxBytes }), async (req, res) => {
    const input = mockRecordingQuerySchema.parse(req.query);
    const mimeType = req.headers['content-type'];
    if (typeof mimeType !== 'string') throw new MockServiceError(415, 'UNSUPPORTED_AUDIO_TYPE', 'Audio content type is required.');
    await ensureLocalData(prisma);
    res.status(201).json(await saveMockRecording(prisma, { sessionId: req.params.sessionId, exerciseId: input.exerciseId, part: input.part, audio: req.body, mimeType, transcribe: input.transcribe }));
  });

  app.get('/api/v1/mock/sessions/:sessionId/recordings/:recordingId', async (req, res) => {
    const recording = await getMockRecording(prisma, req.params.sessionId, req.params.recordingId);
    res.sendFile(recording.filePath, {
      acceptRanges: true,
      cacheControl: false,
      dotfiles: 'deny',
      headers: { 'Content-Type': recording.contentType, 'X-Content-Type-Options': 'nosniff' },
    }, (error: unknown) => {
      if (!error || res.headersSent) return;
      const status = error instanceof Error && typeof (error as Error & { status?: unknown }).status === 'number'
        ? (error as Error & { status: number }).status
        : null;
      if (status === 416) {
        res.status(416).end();
        return;
      }
      res.status(status === 404 ? 404 : 500).json({ error: { code: status === 404 ? 'MOCK_RECORDING_NOT_FOUND' : 'MOCK_RECORDING_READ_FAILED', message: status === 404 ? 'Mock recording not found.' : 'Mock recording could not be read.' } });
    });
  });

  app.put('/api/v1/mock/sessions/:sessionId/responses', async (req, res) => {
    const input = mockResponseRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    sendMockSession(res, await saveMockResponses(prisma, req.params.sessionId, input.response, input.expectedRevision));
  });

  app.post('/api/v1/mock/sessions/:sessionId/submit', async (req, res) => {
    const input = mockResponseRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    sendMockSession(res, await submitMockSession(prisma, req.params.sessionId, input.response, input.expectedRevision));
  });

  app.post('/api/v1/mock/sessions/:sessionId/assess', async (req, res) => {
    await ensureLocalData(prisma);
    sendMockSession(res, await assessMockSession(prisma, req.params.sessionId));
  });

  app.post('/api/v1/mock/sessions/:sessionId/leave', async (req, res) => {
    const input = mockLeaveRequestSchema.parse(req.body ?? {});
    await ensureLocalData(prisma);
    sendMockSession(res, await leaveMockSession(prisma, req.params.sessionId, input.expectedRevision, input.response));
  });

  app.get('/api/v1/mock/sessions/:sessionId/timing', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await getMockTimingAggregates(prisma, req.params.sessionId));
  });

  app.post('/api/v1/mock/sessions/:sessionId/timing/:skill/enter', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await enterMockSection(prisma, req.params.sessionId, mockTimingSkillSchema.parse(req.params.skill)));
  });

  app.post('/api/v1/mock/sessions/:sessionId/timing/:skill/exit', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await exitMockSection(prisma, req.params.sessionId, mockTimingSkillSchema.parse(req.params.skill)));
  });

  app.get('/api/v1/practice/skills/:skill', async (req, res) => {
    const skill = practiceSkillSchema.parse(req.params.skill);
    await ensureLocalData(prisma);
    res.json(await getPracticeExercise(prisma, skill));
  });

  app.get('/api/v1/lessons', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ lessons: await listRoadmapLessons(prisma) });
  });
  app.get('/api/v1/lessons/library', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ lessons: await listLibraryLessons(prisma) });
  });
  app.get('/api/v1/lessons/:id', async (req, res) => {
    await ensureLocalData(prisma);
    try { res.json(await getAnyLesson(prisma, lessonAnyIdSchema.parse(req.params.id))); }
    catch (error) { if (error instanceof LessonRoadmapError) { res.status(error.status).json({ error: error.message }); return; } throw error; }
  });
  app.post('/api/v1/lessons/:id/progress', async (req, res) => {
    const id = lessonAnyIdSchema.parse(req.params.id);
    const input = lessonProgressInputSchema.parse(req.body);
    await ensureLocalData(prisma);
    try { res.json(await saveLessonProgress(prisma, id, input.status)); }
    catch (error) { if (error instanceof LessonRoadmapError) { res.status(error.status).json({ error: error.message }); return; } throw error; }
  });

  app.get('/api/v1/practice/skills/:skill/exercises', async (req, res) => {
    const skill = practiceSkillSchema.parse(req.params.skill);
    await ensureLocalData(prisma);
    res.json({ exercises: await getPracticeExercises(prisma, skill) });
  });

  app.get('/api/v1/practice/skills/:skill/exercises/:exerciseId/lesson', async (req, res) => {
    const skill = practiceSkillSchema.parse(req.params.skill);
    const exerciseId = z.string().trim().min(1).max(120).parse(req.params.exerciseId);
    await ensureLocalData(prisma);
    res.json({ lesson: await getPracticeExerciseLesson(prisma, skill, exerciseId) });
  });

  app.post('/api/v1/practice/skills/:skill/exercises/:exerciseId/attempts', async (req, res) => {
    const skill = practiceSkillSchema.parse(req.params.skill);
    const input = practiceAnswerSchema.parse(req.body);
    if (input.sessionId === undefined) await ensureLocalData(prisma);
    res.status(201).json(await submitPracticeAttempt(prisma, skill, req.params.exerciseId, input.answer, input.sessionId));
  });

  app.post('/api/v1/practice/writing/sessions', async (_req, res) => {
    await ensureLocalData(prisma);
    const session = await startWritingSession(prisma);
    res.status(201).json(session);
  });

  app.get('/api/v1/practice/writing/sessions/latest', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getLatestWritingSession(prisma));
  });

  app.put('/api/v1/practice/writing/sessions/:sessionId/drafts/:draftNumber', async (req, res) => {
    const params = writingDraftPathSchema.parse(req.params);
    const input = writingDraftRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await saveWritingDraft(prisma, { ...params, ...input }));
  });

  app.post('/api/v1/practice/writing/sessions/:sessionId/submit', async (req, res) => {
    const sessionId = writingSessionIdSchema.parse(req.params.sessionId);
    const input = writingSubmissionRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    try {
      res.status(201).json(await completeWritingSubmission(prisma, sessionId, input.response, input.draftNumber, input.expectedRevision));
    } catch (error) {
      if (error instanceof WritingDraftError || error instanceof PracticeExerciseError) {
        return res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
      if (error instanceof Error && (error.message === 'Writing session not found' || 'code' in error && error.code === 'WRITING_SESSION_NOT_FOUND')) {
        return res.status(404).json({ error: { code: 'WRITING_SESSION_NOT_FOUND', message: 'Writing session not found.' } });
      }
      if (error instanceof Error && 'code' in error && error.code === 'WRITING_DRAFT_STALE_REVISION') {
        return res.status(409).json({ error: { code: 'WRITING_DRAFT_STALE_REVISION', message: 'Writing draft changed in another tab. Copy your unsaved text, then reload the saved draft before continuing.' } });
      }
      throw error;
    }
  });

  app.post('/api/v1/assessments/speaking', async (req, res) => {
    const input = speakingAssessmentRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await assessSpeakingTranscript(prisma, input));
  });

  app.post('/api/v1/assessments/:id/review', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await reviewAssessment(prisma, config.learnerId, req.params.id, localReviewInputSchema.parse(req.body)));
  });

  app.post('/api/v1/assessments/:id/calibrate', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await calibrateAssessment(prisma, config.learnerId, req.params.id, localCalibrationInputSchema.parse(req.body)));
  });

  app.get('/api/v1/speaking/evidence', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getSpeakingEvidence(prisma));
  });

  app.post('/api/v1/speaking/evidence/:id/revise', async (req, res) => {
    const input = transcriptRevisionSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await reviseSpeakingEvidence(prisma, req.params.id, input.transcript));
  });

  app.post('/api/v1/tutor/chat', async (req, res) => {
    const input = tutorChatRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await answerTutorChat(prisma, input));
  });

  app.post('/api/v1/tutor/explain-mistake', async (req, res) => {
    const input = explainMistakeRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await explainMistake(prisma, input));
  });

  app.post('/api/v1/tutor/upgrade-speaking', async (req, res) => {
    const input = upgradeSpeakingRequestSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await upgradeSpeakingResponse(prisma, input));
  });

  app.post('/api/v1/stt/transcribe', express.raw({ type: ['audio/webm', 'audio/wav', 'audio/ogg', 'audio/mp4', 'application/octet-stream'], limit: '25mb' }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: { code: 'EMPTY_AUDIO', message: 'Audio is empty.' } });
    res.json(await transcribeLocalAudio(req.body, req.headers['content-type'] ?? 'audio/webm'));
  });

  app.post('/api/v1/shadowing/alignment', async (req, res) => {
    res.json(alignShadowingTranscript(shadowingAlignmentSchema.parse(req.body)));
  });

  app.get('/api/v1/memory/search', async (req, res) => {
    await ensureLocalData(prisma);
    const input = memorySearchQuerySchema.parse(req.query);
    res.json({ items: await searchMemoryItems(prisma, { ...input, learnerId: config.learnerId }) });
  });

  app.get('/api/v1/memory', async (req, res) => {
    await ensureLocalData(prisma);
    const input = memoryQuerySchema.parse(req.query);
    res.json({ items: await listMemoryItems(prisma, { ...input, learnerId: config.learnerId }) });
  });

  app.post('/api/v1/memory', async (req, res) => {
    await ensureLocalData(prisma);
    res.status(201).json(await createMemoryItem(prisma, { ...req.body, learnerId: config.learnerId }));
  });

  app.get('/api/v1/memory/:id', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await getMemoryItem(prisma, { learnerId: config.learnerId, id: req.params.id }));
  });

  app.patch('/api/v1/memory/:id', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await updateMemoryItem(prisma, { ...req.body, learnerId: config.learnerId, id: req.params.id }));
  });

  app.delete('/api/v1/memory/:id', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await deleteMemoryItem(prisma, { learnerId: config.learnerId, id: req.params.id }));
  });

  app.get('/api/v1/errors', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ patterns: await getErrorPatterns(prisma) });
  });

  app.post('/api/v1/errors/:id/review', async (req, res) => {
    const input = errorReviewSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await reviewErrorPattern(prisma, req.params.id, input.correct));
  });

  app.get('/api/v1/vocabulary', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ items: await getVocabulary(prisma) });
  });

  app.post('/api/v1/vocabulary', async (req, res) => {
    const input = vocabularyInputSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.status(201).json(await addVocabulary(prisma, input));
  });

  app.post('/api/v1/vocabulary/extract', async (req, res) => {
    const input = vocabularyExtractSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.status(201).json({ items: await extractVocabulary(prisma, input.text) });
  });

  app.post('/api/v1/vocabulary/:id/review', async (req, res) => {
    const input = vocabularyReviewSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.json(await reviewVocabulary(prisma, req.params.id, input.recalled, input.used));
  });

  app.get('/api/v1/vocabulary/review', async (req, res) => {
    const input = vocabularyReviewQuerySchema.parse(req.query);
    await ensureLocalData(prisma);
    res.json(await getVocabularyReview(prisma, input.limit));
  });

  app.post('/api/v1/vocabulary/:id/cloze-review', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await submitVocabularyReview(prisma, req.params.id, req.body));
  });

  app.post('/api/v1/shadowing/clips', async (req, res) => {
    const input = shadowingClipCreateSchema.parse(req.body);
    await ensureLocalData(prisma);
    res.status(201).json(await createShadowingClip(prisma, input));
  });

  app.get('/api/v1/shadowing/clips', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json({ items: await getShadowingClips(prisma) });
  });

  app.get('/api/v1/shadowing/clips/:clipId', async (req, res) => {
    await ensureLocalData(prisma);
    res.json(await getShadowingClip(prisma, req.params.clipId));
  });

  app.post('/api/v1/shadowing/clips/:clipId/attempts', express.raw({ type: [...mockRecordingMimeTypes], limit: mockRecordingMaxBytes }), async (req, res) => {
    const input = shadowingAttemptQuerySchema.parse(req.query);
    const mimeType = req.headers['content-type'];
    if (typeof mimeType !== 'string') throw new ShadowingServiceError(415, 'SHADOWING_AUDIO_TYPE_UNSUPPORTED', 'Audio content type is required.');
    await ensureLocalData(prisma);
    res.status(201).json(await saveShadowingAttempt(prisma, { clipId: req.params.clipId, captionId: input.captionId, audio: req.body, mimeType, transcribe: input.transcribe }));
  });

  app.get('/api/v1/shadowing/attempts/:attemptId/audio', async (req, res) => {
    const recording = await getShadowingAttemptAudio(prisma, req.params.attemptId);
    res.sendFile(recording.filePath, {
      acceptRanges: true,
      cacheControl: false,
      dotfiles: 'deny',
      headers: { 'Content-Type': recording.contentType, 'X-Content-Type-Options': 'nosniff' },
    }, (error: unknown) => {
      if (!error || res.headersSent) return;
      const status = error instanceof Error && typeof (error as Error & { status?: unknown }).status === 'number'
        ? (error as Error & { status: number }).status
        : null;
      if (status === 416) {
        res.status(416).end();
        return;
      }
      res.status(status === 404 ? 404 : 500).json({ error: { code: status === 404 ? 'SHADOWING_AUDIO_NOT_FOUND' : 'SHADOWING_AUDIO_READ_FAILED', message: status === 404 ? 'Shadowing recording not found.' : 'Shadowing recording could not be read.' } });
    });
  });

  app.get('/api/v1/progress', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getProgress(prisma));
  });

  app.get('/api/v1/progress/report', async (_req, res) => {
    await ensureLocalData(prisma);
    res.json(await getProgressReport(prisma));
  });

  app.get('/api/v1/backup', async (_req, res) => {
    await ensureLocalData(prisma);
    res.attachment('ielts-backup.json').json(await exportBackup(prisma));
  });

  app.get('/api/v1/settings/provider', async (_req, res) => {
    await ensureLocalData(prisma);
    const provider = await getProviderConfig(prisma);
    res.json({
      provider: provider
        ? { ...provider, apiKey: provider.apiKey ? 'configured' : null, apiKeyConfigured: Boolean(provider.apiKey) }
        : { name: 'Local Mock', providerType: 'MOCK', baseUrl: null, apiKey: null, apiKeyConfigured: false, strongModel: 'mock-ielts-examiner', fastModel: 'mock-ielts-tutor' },
    });
  });

  app.put('/api/v1/settings/provider', async (req, res) => {
    const input = providerConfigSchema.parse(req.body);
    await ensureLocalData(prisma);
    const current = await getProviderConfig(prisma);
    if (input.apiKey === 'configured' && providerDestinationChanged(input, current)) return rejectConfiguredProviderKeyReuse(res);
    const next = { ...input, apiKey: input.apiKey === 'configured' ? current?.apiKey ?? null : input.apiKey ?? null };
    await saveProviderConfig(prisma, next);
    res.json({ provider: { ...next, apiKey: next.apiKey ? 'configured' : null, apiKeyConfigured: Boolean(next.apiKey) } });
  });

  app.post('/api/v1/settings/provider/test', async (req, res) => {
    const input = providerConfigSchema.parse(req.body);
    await ensureLocalData(prisma);
    const current = await getProviderConfig(prisma);
    if (input.apiKey === 'configured' && providerDestinationChanged(input, current)) return rejectConfiguredProviderKeyReuse(res);
    const apiKey = input.apiKey === 'configured' ? current?.apiKey ?? null : input.apiKey;
    const provider = createProvider({ providerType: input.providerType, strongModel: input.strongModel, baseUrl: input.baseUrl, apiKey });
    res.json(await provider.testConnection());
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    void next;
    if (error instanceof Error && (error as Error & { type?: unknown }).type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid JSON request body.' } });
    }
    if (error instanceof Error && (error as Error & { type?: unknown }).type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'AUDIO_TOO_LARGE', message: 'Audio exceeds the 25 MB limit.' } });
    }
    if (error instanceof MockServiceError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof ShadowingServiceError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof MockTimingServiceError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof AssessmentCalibrationUnavailableError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof WritingDraftError || error instanceof PracticeExerciseError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof VocabularyReviewConflictError || error instanceof ErrorPatternReviewConflictError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof ShadowingAlignmentTooLargeError
      || error instanceof z.ZodError && error.issues.some((issue) => issue.message === SHADOWING_ALIGNMENT_TOO_LARGE_CODE)) {
      const alignmentError = error instanceof ShadowingAlignmentTooLargeError ? error : new ShadowingAlignmentTooLargeError();
      return res.status(alignmentError.status).json({ error: { code: alignmentError.code, message: alignmentError.message } });
    }
    if (error instanceof z.ZodError || error instanceof Error && error.name === 'ZodError') {
      const issues = error instanceof z.ZodError ? error.issues : [];
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: issues[0]?.message ?? 'Invalid request.' } });
    }
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    logger.error({ err: error }, 'Request failed');
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message } });
  });

  return app;
}
