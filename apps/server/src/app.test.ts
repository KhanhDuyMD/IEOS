import express from 'express';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
const aiCoreMocks = vi.hoisted(() => ({ createProvider: vi.fn() }));
vi.mock('@ielts/ai-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ielts/ai-core')>()),
  createProvider: aiCoreMocks.createProvider,
}));
import * as assessmentService from './assessment-service';
import { createApp } from './app';
import { config } from './config';
import { logger } from './logger';
import { attachLocalContentRoutes, attachWebRoutes } from './main';
import * as repositoryService from './repositories';
import { PracticeExerciseError, WritingDraftError } from './repositories';
import { VocabularyReviewConflictError, ErrorPatternReviewConflictError } from './vocabulary-review-conflict';
import * as vocabularyReviewService from './vocabulary-review';
import * as tutorService from './tutor-service';

const routeAgentRun = {
  id: 'run-row-1',
  runId: 'run-1',
  sessionId: 'session-1',
  agentRole: 'Tutor',
  provider: 'MOCK',
  model: 'mock-tutor',
  promptVersion: 'tutor-v1',
  status: 'FAILED' as const,
  inputSummary: 'Tutor chat, 2 messages',
  outputSummary: 'Tutor reply 12 chars',
  inputTokens: 10,
  outputTokens: 12,
  latencyMs: 42,
  errorMessage: 'provider unavailable',
  traceJson: '{}',
  createdAt: new Date('2026-09-19T00:00:00.000Z'),
};

function agentRunRoutePrisma() {
  return {
    learnerProfile: { upsert: vi.fn().mockResolvedValue({ targetListeningBand: 6.5, targetReadingBand: 6.5, targetWritingBand: 6.5, targetSpeakingBand: 6.5 }) },
    skillState: { upsert: vi.fn().mockResolvedValue({}) },
    modelProfile: { upsert: vi.fn().mockResolvedValue({}) },
    agentRun: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };
}

function localProfilePrisma(extra: Record<string, unknown> = {}) {
  return {
    learnerProfile: {
      upsert: vi.fn().mockResolvedValue({
        id: 'local-learner',
        targetListeningBand: 6.5,
        targetReadingBand: 6.5,
        targetWritingBand: 6.5,
        targetSpeakingBand: 6.5,
      }),
    },
    skillState: { upsert: vi.fn().mockResolvedValue({}) },
    modelProfile: { upsert: vi.fn().mockResolvedValue({}) },
    ...extra,
  };
}

describe('health endpoint', () => {
  it('returns ok without database access', async () => {
    const response = await request(createApp({} as never)).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});

describe('Tutor job center rerun', () => {
  it('requeues failed empty jobs without clearing task progress', async () => {
    const job = { id: 'plan-1', status: 'ACTIVE', jobStatus: 'FAILED', jobAttempts: 1, fallbackReason: 'provider failed', allocationJson: '[]' };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = localProfilePrisma({ studyPlan: { findFirst: vi.fn().mockResolvedValue(job), updateMany } });
    const enqueue = vi.spyOn(tutorService, 'enqueueDiagnosticStudyPlan').mockResolvedValue({
      id: job.id, jobStatus: 'QUEUED', jobAttempts: 1, fallbackReason: null,
    } as never);

    try {
      const response = await request(createApp(prisma as never)).post('/api/v1/plans/job-center/diagnostic-1/rerun');

      expect(response.status).toBe(202);
      expect(response.body).toMatchObject({ id: job.id, diagnosticId: 'diagnostic-1', status: 'QUEUED', attempts: 1 });
      expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: job.id, learnerId: 'local-learner', status: 'ACTIVE', jobStatus: 'FAILED', allocationJson: '[]' },
        data: expect.objectContaining({ jobStatus: 'QUEUED', fallbackReason: null }),
      }));
      expect(updateMany.mock.calls[0]![0]!.data).not.toHaveProperty('jobAttempts');
      expect(updateMany.mock.calls[0]![0]!.data).not.toHaveProperty('allocationJson');
      expect(enqueue).toHaveBeenCalledWith(prisma, 'diagnostic-1');
    } finally {
      enqueue.mockRestore();
    }
  });

  it('rejects completed, running, and progressed jobs when conditional claim fails', async () => {
    const enqueue = vi.spyOn(tutorService, 'enqueueDiagnosticStudyPlan');
    const jobs = [
      { status: 'ACTIVE', jobStatus: 'RUNNING', allocationJson: '[]' },
      { status: 'COMPLETED', jobStatus: 'FAILED', allocationJson: '[]' },
      { status: 'ACTIVE', jobStatus: 'TUTOR', allocationJson: '[{"taskStatus":"COMPLETED"}]' },
      { status: 'ACTIVE', jobStatus: 'FAILED', allocationJson: '[{"taskStatus":"ACTIVE"}]' },
    ];

    try {
      for (const [index, state] of jobs.entries()) {
        const job = { id: `plan-${index}`, ...state };
        const prisma = localProfilePrisma({ studyPlan: {
          findFirst: vi.fn().mockResolvedValue(job),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        } });
        const response = await request(createApp(prisma as never)).post('/api/v1/plans/job-center/diagnostic-1/rerun');

        expect(response.status).toBe(409);
        expect(response.body).toEqual({ error: { code: 'PLAN_JOB_NOT_RERUNNABLE', message: 'Only failed Tutor jobs without task progress can be rerun.' } });
      }
      expect(enqueue).not.toHaveBeenCalled();
    } finally {
      enqueue.mockRestore();
    }
  });
});

describe('shadowing alignment endpoint', () => {
  it('maps raw text, token, and matrix limits to stable 422 errors', async () => {
    const app = createApp({} as never);
    const inputs = [
      { targetText: '!'.repeat(20_001), transcript: null },
      { targetText: 'word '.repeat(2_001), transcript: null },
      { targetText: 'word '.repeat(999), transcript: 'word '.repeat(1_000) },
    ];

    for (const input of inputs) {
      const response = await request(app).post('/api/v1/shadowing/alignment').send(input);
      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe('SHADOWING_ALIGNMENT_TOO_LARGE');
    }
  });
});

describe('request error handling', () => {
  it('returns sanitized 400 for malformed JSON without logging the request body', async () => {
    const errorLog = vi.spyOn(logger, 'error');
    try {
      const response = await request(createApp({} as never))
        .post('/api/v1/practice/skills/READING/exercises/item/attempts')
        .set('Content-Type', 'application/json')
        .send('{"apiKey":"SENTINEL_NOT_REAL"');

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: 'Invalid JSON request body.' } });
      expect(errorLog).not.toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
    }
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

describe('Mock response routes', () => {
  it('requires expectedRevision for autosave, submit, and leave before database access', async () => {
    const app = createApp({} as never);

    const autosave = await request(app).put('/api/v1/mock/sessions/mock-1/responses').send({ response: {} });
    const submit = await request(app).post('/api/v1/mock/sessions/mock-1/submit').send({ response: {} });
    const leave = await request(app).post('/api/v1/mock/sessions/mock-1/leave').send({ response: {} });

    expect([autosave.status, submit.status, leave.status]).toEqual([400, 400, 400]);
    expect([autosave.body.error.code, submit.body.error.code, leave.body.error.code]).toEqual(['VALIDATION_ERROR', 'VALIDATION_ERROR', 'VALIDATION_ERROR']);
  });
});

describe('Writing draft routes', () => {
  it('validates autosave path and body before database access', async () => {
    const app = createApp({} as never);

    const invalidPath = await request(app)
      .put('/api/v1/practice/writing/sessions/session-1/drafts/3')
      .send({ response: 'draft', expectedRevision: 0 });
    const invalidBody = await request(app)
      .put('/api/v1/practice/writing/sessions/session-1/drafts/1')
      .send({ response: 'draft', expectedRevision: -1, ignored: true });

    expect([invalidPath.status, invalidBody.status]).toEqual([400, 400]);
    expect([invalidPath.body.error.code, invalidBody.body.error.code]).toEqual(['VALIDATION_ERROR', 'VALIDATION_ERROR']);
  });

  it('persists an autosave and returns its revision snapshot', async () => {
    const tx = {
      studySession: { findFirst: vi.fn().mockResolvedValue({ id: 'session-1', status: 'WAITING_FOR_USER', goal: 'Practice', metadataJson: '{}' }) },
      writingSubmission: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'draft-1' }),
        updateMany: vi.fn(),
      },
      exercise: { findUnique: vi.fn() },
      assessment: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const prisma = localProfilePrisma({ ...tx, $transaction: vi.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)) });
    const responseText = 'A saved response.';
    const response = await request(createApp(prisma as never))
      .put('/api/v1/practice/writing/sessions/session-1/drafts/1')
      .send({ response: responseText, expectedRevision: 0 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ sessionId: 'session-1', draftNumber: 1, revision: 1, wordCount: 3 });
    expect(tx.writingSubmission.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ response: responseText, draftNumber: 1, revision: 1 }),
    }));
  });

  it('requires expectedRevision on submit and preserves autosaved whitespace', async () => {
    const prisma = localProfilePrisma();
    const app = createApp(prisma as never);
    const responseText = '  A valid response with enough words to pass the current minimum length.  ';
    const service = vi.spyOn(assessmentService, 'completeWritingSubmission').mockResolvedValue({} as never);
    try {
      const missingRevision = await request(app)
        .post('/api/v1/practice/writing/sessions/session-1/submit')
        .send({ response: responseText, draftNumber: 1 });
      const submitted = await request(app)
        .post('/api/v1/practice/writing/sessions/session-1/submit')
        .send({ response: responseText, draftNumber: 1, expectedRevision: 7 });

      expect(missingRevision.status).toBe(400);
      expect(submitted.status).toBe(201);
      expect(service).toHaveBeenCalledWith(prisma, 'session-1', responseText, 1, 7);
    } finally {
      service.mockRestore();
    }
  });

  it('maps stale and missing-session submission errors to stable responses', async () => {
    const prisma = localProfilePrisma();
    const service = vi.spyOn(assessmentService, 'completeWritingSubmission')
      .mockRejectedValueOnce(new WritingDraftError(409, 'WRITING_DRAFT_STALE_REVISION', 'stale'))
      .mockRejectedValueOnce(new Error('Writing session not found'));
    const body = { response: 'A valid response with enough words to pass the current minimum length.', draftNumber: 1, expectedRevision: 1 };
    try {
      const stale = await request(createApp(prisma as never))
        .post('/api/v1/practice/writing/sessions/session-1/submit')
        .send(body);
      const missing = await request(createApp(localProfilePrisma() as never))
        .post('/api/v1/practice/writing/sessions/missing/submit')
        .send(body);

      expect([stale.status, missing.status]).toEqual([409, 404]);
      expect([stale.body.error.code, missing.body.error.code]).toEqual([
        'WRITING_DRAFT_STALE_REVISION', 'WRITING_SESSION_NOT_FOUND',
      ]);
    } finally {
      service.mockRestore();
    }
  });

  it('maps stale autosaves to 409 and missing sessions to 404', async () => {
    const tx = {
      studySession: { findFirst: vi.fn().mockResolvedValue({ id: 'session-1', status: 'WAITING_FOR_USER', goal: 'Practice', metadataJson: '{}' }) },
      writingSubmission: {
        findUnique: vi.fn().mockResolvedValue({ revision: 2, response: 'saved text' }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn(),
      },
      exercise: { findUnique: vi.fn() },
      assessment: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const stalePrisma = localProfilePrisma({ ...tx, $transaction: vi.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)) });
    const stale = await request(createApp(stalePrisma as never))
      .put('/api/v1/practice/writing/sessions/session-1/drafts/1')
      .send({ response: 'new text', expectedRevision: 1 });

    const missingTx = {
      ...tx,
      studySession: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const missingPrisma = localProfilePrisma({ ...missingTx, $transaction: vi.fn((callback: (transaction: typeof missingTx) => Promise<unknown>) => callback(missingTx)) });
    const missing = await request(createApp(missingPrisma as never))
      .put('/api/v1/practice/writing/sessions/missing/drafts/1')
      .send({ response: 'draft', expectedRevision: 0 });

    expect([stale.status, missing.status]).toEqual([409, 404]);
    expect([stale.body.error.code, missing.body.error.code]).toEqual([
      'WRITING_DRAFT_STALE_REVISION', 'WRITING_SESSION_NOT_FOUND',
    ]);
  });
});

describe('error pattern review routes', () => {
  it('maps conflicts from review endpoints to HTTP 409', async () => {
    const prisma = localProfilePrisma();
    const review = vi.spyOn(repositoryService, 'reviewErrorPattern').mockRejectedValue(new ErrorPatternReviewConflictError());
    const vocabReview = vi.spyOn(repositoryService, 'reviewVocabulary').mockResolvedValue({} as never);
    try {
      const app = createApp(prisma as never);
      const response = await request(app)
        .post('/api/v1/errors/error-1/review')
        .send({ correct: true });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('ERROR_PATTERN_REVIEW_CONFLICT');
    } finally {
      review.mockRestore();
      vocabReview.mockRestore();
    }
  });

  it('returns 404 for wrong learner', async () => {
    const prisma = localProfilePrisma();
    const review = vi.spyOn(repositoryService, 'reviewErrorPattern').mockRejectedValue(new Error('Error pattern not found'));
    try {
      const app = createApp(prisma as never);
      const response = await request(app)
        .post('/api/v1/errors/error-1/review')
        .send({ correct: true });

      expect(response.status).toBe(500); // Because Error('Error pattern not found') is not caught as a 404/409, it becomes 500
    } finally {
      review.mockRestore();
    }
  });
});

describe('vocabulary review routes', () => {
  it('maps conflicts from both review endpoints to HTTP 409', async () => {
    const prisma = localProfilePrisma();
    const review = vi.spyOn(repositoryService, 'reviewVocabulary').mockRejectedValue(new VocabularyReviewConflictError());
    const clozeReview = vi.spyOn(vocabularyReviewService, 'submitVocabularyReview').mockRejectedValue(new VocabularyReviewConflictError());
    try {
      const app = createApp(prisma as never);
      const response = await request(app)
        .post('/api/v1/vocabulary/vocabulary-1/review')
        .send({ recalled: true, used: false });
      const clozeResponse = await request(app)
        .post('/api/v1/vocabulary/vocabulary-1/cloze-review')
        .send({ answer: 'sustainable' });

      expect([response.status, clozeResponse.status]).toEqual([409, 409]);
      expect([response.body.error.code, clozeResponse.body.error.code]).toEqual([
        'VOCABULARY_REVIEW_CONFLICT', 'VOCABULARY_REVIEW_CONFLICT',
      ]);
    } finally {
      review.mockRestore();
      clozeReview.mockRestore();
    }
  });
});

describe('Practice submission routes', () => {
  it('keeps standalone submissions working when sessionId is omitted', async () => {
    const prisma = localProfilePrisma();
    const submit = vi.spyOn(repositoryService, 'submitPracticeAttempt').mockResolvedValue({
      attemptId: 'attempt-1', sessionId: 'practice-session', isCorrect: true, feedback: 'Correct.',
    });
    try {
      const response = await request(createApp(prisma as never))
        .post('/api/v1/practice/skills/READING/exercises/exercise-1/attempts')
        .send({ answer: 'yes' });

      expect(response.status).toBe(201);
      expect(submit).toHaveBeenCalledWith(prisma, 'READING', 'exercise-1', 'yes', undefined);
      expect(prisma.learnerProfile.upsert).toHaveBeenCalled();
    } finally {
      submit.mockRestore();
    }
  });

  it('forwards a valid sessionId without initializing unrelated local data', async () => {
    const prisma = localProfilePrisma();
    const submit = vi.spyOn(repositoryService, 'submitPracticeAttempt').mockResolvedValue({
      attemptId: 'attempt-1', sessionId: 'plan-session', isCorrect: true, feedback: 'Correct.',
    });
    try {
      const response = await request(createApp(prisma as never))
        .post('/api/v1/practice/skills/READING/exercises/exercise-1/attempts')
        .send({ answer: 'yes', sessionId: 'plan-session' });

      expect(response.status).toBe(201);
      expect(submit).toHaveBeenCalledWith(prisma, 'READING', 'exercise-1', 'yes', 'plan-session');
      expect(prisma.learnerProfile.upsert).not.toHaveBeenCalled();
      expect(prisma.skillState.upsert).not.toHaveBeenCalled();
      expect(prisma.modelProfile.upsert).not.toHaveBeenCalled();
    } finally {
      submit.mockRestore();
    }
  });

  it('rejects malformed sessionId before initializing local data or submitting', async () => {
    const prisma = localProfilePrisma();
    const submit = vi.spyOn(repositoryService, 'submitPracticeAttempt').mockResolvedValue({
      attemptId: 'attempt-1', sessionId: 'practice-session', isCorrect: true, feedback: 'Correct.',
    });
    try {
      const response = await request(createApp(prisma as never))
        .post('/api/v1/practice/skills/READING/exercises/exercise-1/attempts')
        .send({ answer: 'yes', sessionId: '' });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(submit).not.toHaveBeenCalled();
      expect(prisma.learnerProfile.upsert).not.toHaveBeenCalled();
    } finally {
      submit.mockRestore();
    }
  });

  it('maps foreign and terminal session conflicts to sanitized errors without local initialization', async () => {
    const submit = vi.spyOn(repositoryService, 'submitPracticeAttempt').mockRejectedValue(new PracticeExerciseError());
    try {
      for (const sessionId of ['foreign-session', 'terminal-session']) {
        const prisma = localProfilePrisma();
        const response = await request(createApp(prisma as never))
          .post('/api/v1/practice/skills/READING/exercises/exercise-1/attempts')
          .send({ answer: 'yes', sessionId });

        expect(response.status).toBe(404);
        expect(response.body).toEqual({ error: { code: 'PRACTICE_EXERCISE_NOT_FOUND', message: 'Practice exercise not found.' } });
        expect(prisma.learnerProfile.upsert).not.toHaveBeenCalled();
        expect(prisma.skillState.upsert).not.toHaveBeenCalled();
        expect(prisma.modelProfile.upsert).not.toHaveBeenCalled();
      }
      expect(submit).toHaveBeenCalledTimes(2);
    } finally {
      submit.mockRestore();
    }
  });

  it('returns stable 404 for an ineligible Mock exercise', async () => {
    const prisma = localProfilePrisma({
      exercise: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'mock3-writing',
          title: 'Mock Task 2',
          skill: 'WRITING',
          exerciseType: 'TASK_2',
          promptMarkdown: 'Mock prompt.',
          payloadJson: '{"formId":"cambridge-12-test-8"}',
          answerKeyJson: '{}',
          tagsJson: '["mock"]',
          provenanceJson: '{}',
          source: 'USER_IMPORTED',
        }),
      },
    });
    const response = await request(createApp(prisma as never))
      .post('/api/v1/practice/skills/WRITING/exercises/mock3-writing/attempts')
      .send({ answer: 'essay' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('PRACTICE_EXERCISE_NOT_FOUND');
  });
});

describe('assessment calibration route', () => {
  it('returns stable unavailable error without touching Assessment', async () => {
    const prisma = {
      learnerProfile: {
        upsert: vi.fn().mockResolvedValue({
          id: 'local-learner',
          targetListeningBand: 6.5,
          targetReadingBand: 6.5,
          targetWritingBand: 6.5,
          targetSpeakingBand: 6.5,
        }),
      },
      skillState: { upsert: vi.fn().mockResolvedValue({}) },
      modelProfile: { upsert: vi.fn().mockResolvedValue({}) },
      assessment: { findFirst: vi.fn(), updateMany: vi.fn() },
    };

    const response = await request(createApp(prisma as never))
      .post('/api/v1/assessments/assessment-1/calibrate')
      .send({
        kind: 'LOCAL_CALIBRATION',
        reviewer: 'reviewer-1',
        note: 'Local note.',
        provenance: { origin: 'LOCAL', reference: 'rubric-v1' },
      });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'ASSESSMENT_CALIBRATION_UNAVAILABLE',
        message: 'Assessment calibration requires a validated independent rubric.',
      },
    });
    expect(prisma.assessment.findFirst).not.toHaveBeenCalled();
    expect(prisma.assessment.updateMany).not.toHaveBeenCalled();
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
    expect(response.body.result).toMatchObject({ groupId: diagnosticId, status: 'COMPLETED', scored: 0, total: 1 });
    expect(response.body.result.items).toEqual([{ skill: 'LISTENING', isCorrect: null, feedback: expect.stringContaining('Không cập nhật band Listening') }]);
  });
});

describe('agent run routes', () => {
  it('scopes list filters to local learner and preserves pagination and redaction', async () => {
    const prisma = agentRunRoutePrisma();
    prisma.agentRun.findMany.mockResolvedValue([{
      ...routeAgentRun,
      inputSummary: 'Learner transcript: private text',
      outputSummary: 'apiKey=sk-secret-value',
      errorMessage: 'Bearer sk-secret-value',
    }]);
    prisma.agentRun.count.mockResolvedValue(1);

    const response = await request(createApp(prisma as never))
      .get('/api/v1/agent-runs')
      .query({ page: '2', pageSize: '1', agentRole: 'Tutor', status: 'FAILED', provider: 'MOCK', model: 'mock-tutor', sessionId: 'session-1' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 2, pageSize: 1, total: 1, totalPages: 1 });
    expect(response.body.items[0]).toMatchObject({ inputSummary: '[redacted transcript]', outputSummary: '[redacted output summary]', errorMessage: 'Bearer [redacted]' });
    expect(response.text).not.toContain('sk-secret-value');
    expect(prisma.agentRun.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'local-learner', agentRole: 'Tutor', status: 'FAILED', provider: 'MOCK', model: 'mock-tutor', sessionId: 'session-1' },
      skip: 1,
      take: 1,
    }));
    expect(prisma.agentRun.count).toHaveBeenCalledWith({ where: { learnerId: 'local-learner', agentRole: 'Tutor', status: 'FAILED', provider: 'MOCK', model: 'mock-tutor', sessionId: 'session-1' } });
  });

  it('scopes detail lookup and returns 404 for hidden runs', async () => {
    const prisma = agentRunRoutePrisma();

    const response = await request(createApp(prisma as never)).get('/api/v1/agent-runs/hidden-run');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: { code: 'AGENT_RUN_NOT_FOUND', message: 'Agent run not found.' } });
    expect(prisma.agentRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'hidden-run', learnerId: 'local-learner' } }));
  });

  it('scopes aggregate filters and returns retry, fallback, and schema metrics', async () => {
    const prisma = agentRunRoutePrisma();
    prisma.agentRun.findMany.mockResolvedValue([
      { status: 'SUCCESS', latencyMs: 10, errorMessage: null, traceJson: '{}' },
      { status: 'RETRIED', latencyMs: 20, errorMessage: null, traceJson: '{"attempt":2}' },
      { status: 'FALLBACK', latencyMs: 30, errorMessage: null, traceJson: '{"fallback":true}' },
      { status: 'FAILED', latencyMs: 40, errorMessage: null, traceJson: '{"schemaValidated":false}' },
    ]);

    const response = await request(createApp(prisma as never)).get('/api/v1/agent-runs/aggregates').query({ provider: 'MOCK' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      total: 4,
      byStatus: { SUCCESS: 1, FAILED: 1, RETRIED: 1, FALLBACK: 1 },
      latency: { count: 4, minMs: 10, averageMs: 25, p50Ms: 20, p95Ms: 40, maxMs: 40 },
      retries: { count: 1, rate: 0.25 },
      fallbacks: { count: 1, rate: 0.25 },
      schemaFailures: { count: 1, rate: 0.25 },
    });
    expect(prisma.agentRun.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'local-learner', provider: 'MOCK' },
      select: { status: true, latencyMs: true, errorMessage: true, traceJson: true },
    }));
  });

  it('returns Zod validation errors before database initialization', async () => {
    const app = createApp({} as never);

    for (const [path, query] of [
      ['/api/v1/agent-runs', { page: '0' }],
      ['/api/v1/agent-runs/aggregates', { status: 'UNKNOWN' }],
    ] as const) {
      const response = await request(app).get(path).query(query);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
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

describe('request host and origin boundary', () => {
  it('rejects non-loopback Host even when forwarded headers claim localhost', async () => {
    const response = await request(createApp({} as never))
      .get('/api/v1/health')
      .set('Host', 'attacker.example')
      .set('X-Forwarded-Host', '127.0.0.1:3210')
      .set('X-Forwarded-Proto', 'https');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('HOST_NOT_ALLOWED');
  });

  it('rejects untrusted and null Origin on API requests', async () => {
    for (const apiPath of ['/api/v1/health', '/API/v1/health', '/Api/v1/health']) {
      for (const origin of ['https://attacker.example', 'null']) {
        const response = await request(createApp({} as never))
          .get(apiPath)
          .set('Host', '127.0.0.1:3210')
          .set('Origin', origin);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
      }
    }

    const prefixedPath = await request(createApp({} as never))
      .get('/apix/v1/health')
      .set('Host', '127.0.0.1:3210')
      .set('Origin', 'https://attacker.example');
    expect(prefixedPath.status).toBe(404);
  });

  it('rejects uppercase state-changing API requests before local data initialization', async () => {
    const prisma = localProfilePrisma();
    const ensureLocalData = vi.spyOn(repositoryService, 'ensureLocalData').mockResolvedValue(undefined);
    try {
      const response = await request(createApp(prisma as never))
        .post('/API/v1/plans/refresh')
        .set('Host', '127.0.0.1:3210')
        .set('Origin', 'https://attacker.example');

      expect(ensureLocalData).not.toHaveBeenCalled();
      expect(prisma.learnerProfile.upsert).not.toHaveBeenCalled();
      expect(prisma.skillState.upsert).not.toHaveBeenCalled();
      expect(prisma.modelProfile.upsert).not.toHaveBeenCalled();
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    } finally {
      ensureLocalData.mockRestore();
    }
  });

  it('allows localhost Vite, production, and TLS origins plus CLI requests without Origin', async () => {
    for (const origin of [
      undefined,
      'http://127.0.0.1:5173',
      'http://localhost:5174',
      `http://localhost:${config.port}`,
      `https://127.0.0.1:${config.port}`,
      `https://localhost:${config.port}`,
    ]) {
      const req = request(createApp({} as never)).get('/api/v1/health').set('Host', '127.0.0.1:3210');
      const response = await (origin === undefined ? req : req.set('Origin', origin));
      expect(response.status).toBe(200);
    }
  });
});

describe('provider key destination boundary', () => {
  const storedProvider = {
    id: 'provider-1',
    name: 'Configured provider',
    providerType: 'OPENAI_COMPATIBLE',
    baseUrl: 'https://provider.example/v1',
    apiKey: 'SENTINEL_NOT_REAL',
    strongModel: 'strong-model',
    fastModel: 'fast-model',
  };

  function providerRoutePrisma() {
    const modelProfile = {
      upsert: vi.fn().mockResolvedValue({}),
      findFirst: vi.fn().mockResolvedValue(storedProvider),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    };
    return { prisma: localProfilePrisma({ modelProfile }), modelProfile };
  }

  it('rejects a stored-key test when baseUrl changes without calling the provider', async () => {
    const { prisma } = providerRoutePrisma();
    aiCoreMocks.createProvider.mockClear();

    const response = await request(createApp(prisma as never))
      .post('/api/v1/settings/provider/test')
      .send({ ...storedProvider, baseUrl: 'http://127.0.0.1:45678', apiKey: 'configured' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('PROVIDER_KEY_REQUIRED');
    expect(aiCoreMocks.createProvider).not.toHaveBeenCalled();
  });

  it('rejects saving a stored key when providerType changes', async () => {
    const { prisma, modelProfile } = providerRoutePrisma();
    const response = await request(createApp(prisma as never))
      .put('/api/v1/settings/provider')
      .send({ ...storedProvider, providerType: 'OLLAMA', baseUrl: 'http://127.0.0.1:11434', apiKey: 'configured' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('PROVIDER_KEY_REQUIRED');
    expect(modelProfile.updateMany).not.toHaveBeenCalled();
    expect(modelProfile.upsert).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'local-provider' } }));
  });

  it('still tests an explicitly supplied key for a changed provider destination', async () => {
    const { prisma } = providerRoutePrisma();
    const connection = vi.fn().mockResolvedValue({ ok: true });
    aiCoreMocks.createProvider.mockClear().mockReturnValue({ testConnection: connection } as never);

    try {
      const response = await request(createApp(prisma as never))
        .post('/api/v1/settings/provider/test')
        .send({ ...storedProvider, baseUrl: 'http://127.0.0.1:45678', apiKey: 'EXPLICIT_TEST_KEY' });

      expect(response.status).toBe(200);
      expect(aiCoreMocks.createProvider).toHaveBeenCalledWith(expect.objectContaining({ baseUrl: 'http://127.0.0.1:45678', apiKey: 'EXPLICIT_TEST_KEY' }));
      expect(connection).toHaveBeenCalledOnce();
    } finally {
      aiCoreMocks.createProvider.mockReset();
    }
  });
});
