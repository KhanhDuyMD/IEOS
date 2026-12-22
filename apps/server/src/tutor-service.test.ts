import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TutorChatRequest } from '@ielts/shared';

const mocks = vi.hoisted(() => ({
  getProviderConfig: vi.fn(),
  recordAgentRun: vi.fn(),
  searchTutorContext: vi.fn(),
  structured: vi.fn(),
}));

vi.mock('@ielts/ai-core', () => ({
  createProvider: vi.fn(() => ({ type: 'MOCK', model: 'mock-tutor', structured: mocks.structured })),
}));
vi.mock('./agent-log', () => ({ recordAgentRun: mocks.recordAgentRun }));
vi.mock('./repositories', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./repositories')>();
  return { ...actual, getProviderConfig: mocks.getProviderConfig };
});

vi.mock('./retrieval-service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./retrieval-service')>();
  return { ...actual, searchTutorContext: mocks.searchTutorContext };
});

import { answerTutorChat, createDiagnosticStudyPlan, enqueueDiagnosticStudyPlan, explainMistake, resumeDiagnosticStudyPlanJobs, upgradeSpeakingResponse } from './tutor-service';
import { claimDiagnosticPlanJobRerun } from './planner-service';
import { logger } from './logger';

const input: TutorChatRequest = {
  skill: 'GRAMMAR',
  messages: [{ role: 'user', content: 'Explain conditionals.' }],
};

function tutorDb(state: unknown = null, patterns: unknown[] = []) {
  return {
    skillState: { findUnique: vi.fn().mockResolvedValue(state) },
    errorPattern: { findMany: vi.fn().mockResolvedValue(patterns) },
    attempt: { findMany: vi.fn().mockResolvedValue([
      { isCorrect: true, metadataJson: '{}', session: { mode: 'PRACTICE', skill: 'GRAMMAR' }, exercise: { skill: 'GRAMMAR' } },
      { isCorrect: false, metadataJson: '{}', session: { mode: 'PRACTICE', skill: 'GRAMMAR' }, exercise: { skill: 'GRAMMAR' } },
    ]) },
  };
}

describe('Tutor chat reliability', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProviderConfig.mockResolvedValue(null);
    mocks.recordAgentRun.mockResolvedValue(undefined);
  });

  it('logs retrieval failures as failed runs instead of returning no-source', async () => {
    mocks.searchTutorContext.mockRejectedValue(new Error('FTS unavailable'));

    const prisma = tutorDb();
    await expect(answerTutorChat(prisma as never, input)).rejects.toThrow('Tutor context retrieval failed: FTS unavailable');

    expect(mocks.structured).not.toHaveBeenCalled();
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ status: 'FAILED', errorMessage: 'Tutor context retrieval failed: FTS unavailable' }),
    );
  });

  it('returns retrieved citations without claiming the reply has been verified against them', async () => {
    const citations = [{
      chunkId: 'chunk-1',
      sourceTitle: 'Grammar lesson',
      sourcePath: 'lesson.md',
      locator: 'p. 2',
      quote: 'Use the past perfect for an earlier past action.',
      score: 0.9,
    }];
    mocks.searchTutorContext.mockResolvedValue(citations);
    mocks.structured.mockResolvedValue({ reply: 'Use this form.', grounded: false, citations: [] });

    const prisma = tutorDb();
    await expect(answerTutorChat(prisma as never, input)).resolves.toEqual({
      reply: 'Use this form.',
      grounded: false,
      citations,
    });
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ status: 'SUCCESS', outputSummary: 'Tutor reply 14 chars' }),
    );
  });

  it('uses bounded skill-specific evidence and does not present an unassessed default as a measured band', async () => {
    mocks.searchTutorContext.mockResolvedValue([]);
    mocks.structured.mockResolvedValue({ reply: 'Hãy luyện câu điều kiện.' });
    const prisma = tutorDb({ estimatedBand: 5, targetBand: 7, confidence: 0.2, evidenceCount: 0 }, [{ category: 'grammar', subtype: 'tense', occurrenceCount: 2 }]);
    await answerTutorChat(prisma as never, input);
    const call = mocks.structured.mock.calls[0]![0];
    const system = call.messages[0].content as string;
    expect(system).toContain('tense');
    expect(system).toContain('"estimatedBand":null');
    expect(system).toContain('pronunciation');
    expect(system).toContain('"scored":2');
    expect(system).toContain('"correct":1');
    expect(prisma.errorPattern.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 3, where: expect.objectContaining({ skill: 'GRAMMAR' }) }));
    expect(prisma.attempt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ OR: expect.any(Array) }),
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      select: expect.objectContaining({ isCorrect: true, metadataJson: true }),
    }));
  });

  it('includes a wrong Reading answer from a Mock Listening session in Tutor Reading context only', async () => {
    mocks.searchTutorContext.mockResolvedValue([]);
    mocks.structured.mockResolvedValue({ reply: 'Hãy xem lại đáp án Reading.' });
    const prisma = tutorDb();
    prisma.attempt.findMany.mockResolvedValue([
      { isCorrect: false, metadataJson: '{"mock":true,"skill":"READING"}', session: { mode: 'MOCK', skill: 'LISTENING' }, exercise: { skill: 'READING' } },
      { isCorrect: false, metadataJson: '{"mock":true,"skill":"LISTENING"}', session: { mode: 'MOCK', skill: 'LISTENING' }, exercise: { skill: 'LISTENING' } },
      ...Array.from({ length: 5 }, () => ({ isCorrect: true, metadataJson: '{}', session: { mode: 'PRACTICE', skill: 'READING' }, exercise: { skill: 'READING' } })),
    ]);

    await answerTutorChat(prisma as never, { ...input, skill: 'READING' });

    const system = mocks.structured.mock.calls[0]![0].messages[0].content as string;
    expect(system).toContain('"recentObjectiveAttempts":{"scored":5,"correct":4}');
    const query = prisma.attempt.findMany.mock.calls[0]![0] as { where: { OR: unknown[] } };
    expect(query.where.OR).toEqual(expect.arrayContaining([
      expect.objectContaining({ session: expect.objectContaining({ mode: 'MOCK' }) }),
    ]));
  });

  it('includes an explicitly provisional estimate when skill evidence exists', async () => {
    mocks.searchTutorContext.mockResolvedValue([]);
    mocks.structured.mockResolvedValue({ reply: 'Hãy luyện tập.' });
    const prisma = tutorDb({ estimatedBand: 6, targetBand: 7, confidence: 0.4, evidenceCount: 2 });
    await answerTutorChat(prisma as never, input);
    const system = mocks.structured.mock.calls[0]![0].messages[0].content as string;
    expect(system).toContain('"estimatedBand":6');
    expect(system).toContain('uncalibrated estimates');
    expect(system).toContain('"evidenceCount":2');
  });

  it('falls back when Tutor redistributes deterministic minutes across skills', async () => {
    const now = new Date('2026-09-16T00:00:00.000Z');
    const resources = ['LISTENING', 'READING'].flatMap((skill) => ['a', 'b'].map((suffix) => ({
      id: skill.toLowerCase() + '-' + suffix,
      skill,
      exerciseType: 'mcq',
      title: skill + ' ' + suffix,
      payloadJson: '{}',
      tagsJson: '[]',
      provenanceJson: '{"locators":["unit 1"]}',
      lesson: null,
      contentSource: { id: 'source-' + skill, title: skill + ' source', rightsStatus: 'OPEN_LICENSE', sourcePath: null },
    })));
    resources.push(
      { ...resources[0]!, id: 'mock-type-reading', exerciseType: 'MOCK_READING' },
      { ...resources[0]!, id: 'mock-type-listening', exerciseType: 'MOCK_LISTENING' },
      { ...resources[0]!, id: 'mock-tag', tagsJson: '["mock"]' },
      { ...resources[0]!, id: 'mock-form', payloadJson: '{"formId":"ieos-composite-mock-2"}' },
    );
    const planRow = {
      id: 'plan-1',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'FALLBACK',
      jobAttempts: 1,
      diagnosticId: 'diagnostic-1',
      fallbackReason: null,
      jobUpdatedAt: now,
      startDate: now,
      endDate: now,
      rationaleJson: 'Tutor fallback',
      allocationJson: '[]',
      createdAt: now,
      updatedAt: now,
    };
    const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...planRow, ...data }));
    mocks.structured.mockResolvedValue({
      allocations: [
        { skill: 'LISTENING', minutes: 30, objective: 'Tutor objective', reason: 'Tutor reason', lessonId: null, exerciseIds: ['listening-a', 'listening-b'] },
        { skill: 'READING', minutes: 20, objective: 'Tutor objective', reason: 'Tutor reason', lessonId: null, exerciseIds: ['reading-a', 'reading-b'] },
      ],
    });
    const prisma = {
      studySession: {
        findMany: vi.fn().mockResolvedValue([{
          id: 'diagnostic-session',
          skill: 'LISTENING',
          metadataJson: '{"diagnosticId":"diagnostic-1"}',
          completedAt: now,
          attempts: [],
        }]),
      },
      studyPlan: { findMany: vi.fn().mockResolvedValue([]) },
      skillState: { findMany: vi.fn().mockResolvedValue([
        { skill: 'LISTENING', estimatedBand: 5, targetBand: 7, confidence: 0.2 },
        { skill: 'READING', estimatedBand: 5, targetBand: 7, confidence: 0.2 },
      ]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      exercise: { findMany: vi.fn().mockResolvedValue(resources) },
      $transaction: async (callback: (tx: { studyPlan: { update: typeof update } }) => Promise<unknown>) => callback({ studyPlan: { update } }),
    };

    const result = await createDiagnosticStudyPlan(prisma as never, 'diagnostic-1', 'plan-1');

    expect(result.jobStatus).toBe('FALLBACK');
    expect(result.allocations.map((allocation) => [allocation.skill, allocation.minutes])).toEqual([['LISTENING', 25], ['READING', 25]]);
    const systemPrompt = mocks.structured.mock.calls[0]![0].messages[0].content as string;
    const userPayload = JSON.parse(mocks.structured.mock.calls[0]![0].messages[1].content as string) as {
      deterministicAllocations?: unknown;
      candidateResources: Array<{ exercises: Array<{ id: string }> }>;
    };
    expect(systemPrompt).toContain('skill, minutes, objective, reason, lessonId, exerciseIds');
    expect(systemPrompt).toContain('per-skill minutes exactly');
    expect(userPayload.deterministicAllocations).toEqual([
      { skill: 'LISTENING', minutes: 25 },
      { skill: 'READING', minutes: 25 },
    ]);
    expect(userPayload.candidateResources.flatMap((candidate) => candidate.exercises.map((exercise) => exercise.id))).toEqual([
      'listening-a', 'listening-b', 'reading-a', 'reading-b',
    ]);
  });

  it.each(['resolve', 'reject'] as const)('cancels deferred Tutor work after reset when provider %s', async (outcome) => {
    const job = {
      id: 'plan-job-1',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'QUEUED',
      jobAttempts: 0,
      diagnosticId: 'diagnostic-1',
      fallbackReason: null,
      allocationJson: '[]',
    };
    let exists = true;
    const updateMany = vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (!exists || where.id !== job.id || where.status !== 'ACTIVE') return { count: 0 };
      Object.assign(job, data);
      return { count: 1 };
    });
    const update = vi.fn(async () => {
      if (!exists) throw new Error('StudyPlan was deleted');
      return job;
    });
    let resolveProvider!: (value: unknown) => void;
    let rejectProvider!: (error: Error) => void;
    const deferred = new Promise<unknown>((resolve, reject) => {
      resolveProvider = resolve;
      rejectProvider = reject;
    });
    mocks.structured.mockReturnValue(deferred);
    const prisma = {
      studySession: {
        findFirst: vi.fn().mockResolvedValue({ id: 'diagnostic-session' }),
        findMany: vi.fn().mockResolvedValue([{
          id: 'diagnostic-session',
          skill: 'WRITING',
          metadataJson: '{"diagnosticId":"diagnostic-1"}',
          completedAt: new Date(),
          attempts: [],
        }]),
      },
      studyPlan: {
        findFirst: vi.fn(async () => exists ? job : null),
        findMany: vi.fn(async () => exists ? [job] : []),
        findUnique: vi.fn(async () => ({ jobStatus: job.jobStatus, jobAttempts: job.jobAttempts, fallbackReason: job.fallbackReason })),
        findUniqueOrThrow: vi.fn(async () => job),
        update,
        updateMany,
      },
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.2 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      exercise: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (callback: (tx: { studyPlan: { update: typeof update } }) => Promise<unknown>) => callback({ studyPlan: { update } }),
    };
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      await enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-1');
      await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
      exists = false;
      if (outcome === 'resolve') {
        resolveProvider({
          allocations: [{ skill: 'WRITING', minutes: 50, objective: 'Practice', reason: 'Practice', lessonId: null, exerciseIds: ['missing-a', 'missing-b'] }],
        });
      } else {
        rejectProvider(new Error('provider failed'));
      }
      await vi.waitFor(() => expect(updateMany.mock.calls.filter((call) => call[0].data.jobStatus === 'FAILED' && !exists).length).toBeGreaterThan(0));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(exists).toBe(false);
      expect(update).toHaveBeenCalledTimes(1);
      expect(unhandled).toEqual([]);
      expect(updateMany.mock.calls.filter(() => !exists).every((call) => call[0].where.status === 'ACTIVE')).toBe(true);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('includes the previous learner question in retrieval for a short follow-up', async () => {
    mocks.searchTutorContext.mockResolvedValue([]);
    mocks.structured.mockResolvedValue({ reply: 'Đây là ví dụ.' });
    await answerTutorChat(tutorDb() as never, { skill: 'GRAMMAR', messages: [
      { role: 'user', content: 'Giải thích câu điều kiện loại hai' },
      { role: 'assistant', content: 'Ví dụ trước.' },
      { role: 'user', content: 'Cho thêm ví dụ' },
    ] });
    const query = mocks.searchTutorContext.mock.calls[0]![1] as string;
    expect(query).toContain('Cho thêm ví dụ');
    expect(query).toContain('Giải thích câu điều kiện loại hai');
    expect(query).not.toContain('Ví dụ trước.');
  });

  it('includes recommended lessons and due vocabulary in Tutor prompt and records toolsUsed in AgentRun.trace', async () => {
    mocks.searchTutorContext.mockResolvedValue([]);
    mocks.structured.mockResolvedValue({ reply: 'Hãy ôn bài đảo ngữ.' });
    const prisma = {
      ...tutorDb(),
      lesson: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'lesson-inv-1', title: 'Inversion & negative adverbials', skill: 'GRAMMAR', lessonType: 'DERIVED', objectivesJson: '["inversion"]' },
        ]),
      },
      vocabularyItem: {
        findMany: vi.fn().mockResolvedValue([{ lemma: 'seldom' }, { lemma: 'hardly' }]),
        count: vi.fn().mockResolvedValue(4),
      },
    };

    await answerTutorChat(prisma as never, {
      skill: 'GRAMMAR',
      messages: [{ role: 'user', content: 'Giải thích đảo ngữ' }],
    });

    const system = mocks.structured.mock.calls[0]![0].messages[0].content as string;
    expect(system).toContain('[lesson-inv-1] Inversion & negative adverbials');
    expect(system).toContain('Due vocabulary cards: 4 due (samples: seldom, hardly)');
    expect(mocks.recordAgentRun).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        status: 'SUCCESS',
        trace: expect.objectContaining({
          toolsUsed: ['lookupLearnerWeaknesses', 'searchRecommendedLessons', 'getDueVocabularySummary'],
        }),
      }),
    );
  });
});

describe('Diagnostic plan enqueue concurrency', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProviderConfig.mockResolvedValue(null);
    mocks.recordAgentRun.mockResolvedValue(undefined);
  });

  it('does not requeue a stale FAILED snapshot after another enqueue claims the worker', async () => {
    const job: Record<string, unknown> = {
      id: 'plan-concurrent',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'FAILED',
      jobAttempts: 1,
      diagnosticId: 'diagnostic-concurrent',
      fallbackReason: 'provider failed',
      allocationJson: '[]',
      startDate: new Date(),
      endDate: new Date(),
      rationaleJson: 'Pending Tutor plan',
    };
    let releaseSnapshots!: () => void;
    const snapshotsReady = new Promise<void>((resolve) => { releaseSnapshots = resolve; });
    let existingReads = 0;
    const findFirst = vi.fn(async () => {
      const snapshot = { ...job };
      existingReads += 1;
      if (existingReads === 2) releaseSnapshots();
      await snapshotsReady;
      return snapshot;
    });
    let releaseWorkerClaim!: () => void;
    const workerClaimed = new Promise<void>((resolve) => { releaseWorkerClaim = resolve; });
    let queueAttempts = 0;
    const transitions: Array<{ from: string; to: string }> = [];
    const updateMany = vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (data.jobStatus === 'QUEUED' && ++queueAttempts === 2) await workerClaimed;
      if (!Object.entries(where).every(([key, value]) => job[key] === value)) return { count: 0 };
      const from = String(job.jobStatus);
      const updated = { ...data };
      const attempts = updated.jobAttempts;
      if (attempts && typeof attempts === 'object' && 'increment' in attempts) {
        updated.jobAttempts = Number(job.jobAttempts) + Number(attempts.increment);
      }
      Object.assign(job, updated);
      transitions.push({ from, to: String(data.jobStatus) });
      if (data.jobStatus === 'RUNNING') releaseWorkerClaim();
      return { count: 1 };
    });
    const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(job, data);
      return { ...job };
    });
    let resolveDraft!: (value: unknown) => void;
    const deferredDraft = new Promise<unknown>((resolve) => { resolveDraft = resolve; });
    mocks.structured.mockReturnValue(deferredDraft);
    const prisma = {
      studySession: {
        findFirst: vi.fn().mockResolvedValue({ id: 'diagnostic-session' }),
        findMany: vi.fn().mockResolvedValue([{
          id: 'diagnostic-session',
          skill: 'WRITING',
          metadataJson: '{"diagnosticId":"diagnostic-concurrent"}',
          completedAt: new Date(),
          attempts: [],
        }]),
      },
      studyPlan: {
        findFirst,
        findMany: vi.fn(async () => [{ ...job }]),
        findUnique: vi.fn(async () => ({ jobStatus: job.jobStatus, jobAttempts: job.jobAttempts, fallbackReason: job.fallbackReason })),
        findUniqueOrThrow: vi.fn(async () => ({ ...job })),
        update,
        updateMany,
      },
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.2 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      exercise: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (callback: (tx: { studyPlan: { update: typeof update } }) => Promise<unknown>) => callback({ studyPlan: { update } }),
    };

    await Promise.all([
      enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-concurrent'),
      enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-concurrent'),
    ]);
    await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalled());

    expect(transitions).toEqual([
      { from: 'FAILED', to: 'QUEUED' },
      { from: 'QUEUED', to: 'RUNNING' },
    ]);
    expect(mocks.structured).toHaveBeenCalledOnce();
    expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 2 });

    resolveDraft({});
    await vi.waitFor(() => expect(job.jobStatus).toBe('FALLBACK'));
  });

  it('fences a paused callback across manual rerun and keeps one retry per run', async () => {
    const job: Record<string, unknown> = {
      id: 'plan-stale-failure',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'QUEUED',
      jobAttempts: 0,
      diagnosticId: 'diagnostic-stale-failure',
      fallbackReason: null,
      allocationJson: '[]',
      startDate: new Date(),
      endDate: new Date(),
      rationaleJson: 'Pending Tutor plan',
    };
    let releaseOldCatch!: () => void;
    const oldCatchGate = new Promise<void>((resolve) => { releaseOldCatch = resolve; });
    let signalOldCatch!: () => void;
    const oldCatchStarted = new Promise<void>((resolve) => { signalOldCatch = resolve; });
    let pauseFirstFailure = true;
    let signalFirstCatchLogged!: () => void;
    const firstCatchLogged = new Promise<void>((resolve) => { signalFirstCatchLogged = resolve; });
    let signalSecondCatchLogged!: () => void;
    const secondCatchLogged = new Promise<void>((resolve) => { signalSecondCatchLogged = resolve; });
    let catchLogs = 0;
    const updateMany = vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (data.jobStatus === 'FAILED' && !('jobAttempts' in data) && pauseFirstFailure) {
        pauseFirstFailure = false;
        signalOldCatch();
        await oldCatchGate;
      }
      if (!Object.entries(where).every(([key, value]) => job[key] === value)) return { count: 0 };
      const updated = { ...data };
      if (updated.jobAttempts && typeof updated.jobAttempts === 'object' && 'increment' in updated.jobAttempts) {
        updated.jobAttempts = Number(job.jobAttempts) + Number(updated.jobAttempts.increment);
      }
      Object.assign(job, updated);
      return { count: 1 };
    });
    const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(job, data);
      return { ...job };
    });
    let rejectSecondRead!: (error: Error) => void;
    const deferredSecondRead = new Promise<unknown[]>((_resolve, reject) => { rejectSecondRead = reject; });
    let diagnosticReads = 0;
    let secondReadStarted = false;
    const findDiagnosticSessions = vi.fn(async () => {
      diagnosticReads += 1;
      if (diagnosticReads === 1) throw new Error('invalid diagnostic state');
      if (diagnosticReads === 2) {
        secondReadStarted = true;
        return deferredSecondRead;
      }
      throw new Error('request failed 500');
    });
    const prisma = {
      studySession: {
        findFirst: vi.fn().mockResolvedValue({ id: 'diagnostic-session' }),
        findMany: findDiagnosticSessions,
      },
      studyPlan: {
        findFirst: vi.fn(async () => ({ ...job })),
        findMany: vi.fn(async () => [{ ...job }]),
        findUnique: vi.fn(async () => ({ jobStatus: job.jobStatus, jobAttempts: job.jobAttempts, fallbackReason: job.fallbackReason })),
        findUniqueOrThrow: vi.fn(async () => ({ ...job })),
        update,
        updateMany,
      },
      skillState: { findMany: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.2 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      exercise: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (callback: (tx: { studyPlan: { update: typeof update } }) => Promise<unknown>) => callback({ studyPlan: { update } }),
    };
    const loggerSpy = vi.spyOn(logger, 'warn').mockImplementation((...args) => {
      if (args[1] === 'Diagnostic Tutor plan job failed') {
        catchLogs += 1;
        if (catchLogs === 1) signalFirstCatchLogged();
        if (catchLogs === 2) signalSecondCatchLogged();
      }
    });
    try {
      await enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-stale-failure');
      await oldCatchStarted;
      expect(job).toMatchObject({ jobStatus: 'FAILED', jobAttempts: 1 });

      await expect(claimDiagnosticPlanJobRerun(prisma as never, 'plan-stale-failure')).resolves.toMatchObject({ count: 1 });
      expect(job).toMatchObject({ jobStatus: 'QUEUED', jobAttempts: 1, fallbackReason: null });
      await enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-stale-failure');
      await vi.waitFor(() => expect(findDiagnosticSessions).toHaveBeenCalledTimes(2));
      expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 2 });

      releaseOldCatch();
      await firstCatchLogged;
      expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 2 });

      await enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-stale-failure');
      expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 2 });
      expect(findDiagnosticSessions).toHaveBeenCalledTimes(2);

      rejectSecondRead(new Error('request failed 500'));
      await secondCatchLogged;
      expect(job).toMatchObject({ jobStatus: 'FAILED', jobAttempts: 3 });
      expect(findDiagnosticSessions).toHaveBeenCalledTimes(3);
    } finally {
      releaseOldCatch();
      if (secondReadStarted) rejectSecondRead(new Error('request failed 500'));
      loggerSpy.mockRestore();
    }
  });

  it('does not reuse an attempt when a stale enqueue resumes after a newer attempt fails', async () => {
    const job: Record<string, unknown> = {
      id: 'plan-stale-enqueue',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'FAILED',
      jobAttempts: 1,
      diagnosticId: 'diagnostic-stale-enqueue',
      fallbackReason: 'first failure',
      allocationJson: '[]',
    };
    let releaseStaleRequeue!: () => void;
    const staleRequeueGate = new Promise<void>((resolve) => { releaseStaleRequeue = resolve; });
    let signalStaleRequeue!: () => void;
    const staleRequeueStarted = new Promise<void>((resolve) => { signalStaleRequeue = resolve; });
    let releaseFailureCallback!: () => void;
    const failureCallbackGate = new Promise<void>((resolve) => { releaseFailureCallback = resolve; });
    let signalFailureCallback!: () => void;
    const failureCallbackStarted = new Promise<void>((resolve) => { signalFailureCallback = resolve; });
    let signalFailureCallbackFinished!: () => void;
    const failureCallbackFinished = new Promise<void>((resolve) => { signalFailureCallbackFinished = resolve; });
    let resolveThirdRead!: (sessions: unknown[]) => void;
    const thirdRead = new Promise<unknown[]>((resolve) => { resolveThirdRead = resolve; });
    let diagnosticReads = 0;
    const updateMany = vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (where.jobStatus === 'FAILED' && data.jobStatus === 'QUEUED' && data.jobAttempts === 1) {
        signalStaleRequeue();
        await staleRequeueGate;
      }
      const isPausedFailureCallback = where.jobStatus === 'RUNNING' && where.jobAttempts === 2 && data.jobStatus === 'FAILED' && !('jobAttempts' in data);
      if (isPausedFailureCallback) {
        signalFailureCallback();
        await failureCallbackGate;
      }
      if (!Object.entries(where).every(([key, value]) => job[key] === value)) {
        if (isPausedFailureCallback) signalFailureCallbackFinished();
        return { count: 0 };
      }
      const updated = { ...data };
      if (updated.jobAttempts && typeof updated.jobAttempts === 'object' && 'increment' in updated.jobAttempts) {
        updated.jobAttempts = Number(job.jobAttempts) + Number(updated.jobAttempts.increment);
      }
      Object.assign(job, updated);
      if (isPausedFailureCallback) signalFailureCallbackFinished();
      return { count: 1 };
    });
    const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(job, data);
      return { ...job };
    });
    const findDiagnosticSessions = vi.fn(async () => {
      diagnosticReads += 1;
      if (diagnosticReads === 1) throw new Error('invalid diagnostic state');
      return thirdRead;
    });
    const prisma = {
      studySession: {
        findFirst: vi.fn().mockResolvedValue({ id: 'diagnostic-session' }),
        findMany: findDiagnosticSessions,
      },
      studyPlan: {
        findFirst: vi.fn(async () => ({ ...job })),
        findMany: vi.fn(async () => [{ ...job }]),
        findUnique: vi.fn(async () => ({ jobStatus: job.jobStatus, jobAttempts: job.jobAttempts, fallbackReason: job.fallbackReason })),
        findUniqueOrThrow: vi.fn(async () => ({ ...job })),
        update,
        updateMany,
      },
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.2 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      exercise: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (callback: (tx: { studyPlan: { update: typeof update } }) => Promise<unknown>) => callback({ studyPlan: { update } }),
    };
    const loggerSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    try {
      const staleEnqueue = enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-stale-enqueue');
      await staleRequeueStarted;

      await expect(claimDiagnosticPlanJobRerun(prisma as never, 'plan-stale-enqueue')).resolves.toMatchObject({ count: 1 });
      expect(job).toMatchObject({ jobStatus: 'QUEUED', jobAttempts: 1, fallbackReason: null });
      await enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-stale-enqueue');
      await failureCallbackStarted;
      expect(job).toMatchObject({ jobStatus: 'FAILED', jobAttempts: 2 });

      releaseStaleRequeue();
      await expect(staleEnqueue).resolves.toMatchObject({ jobStatus: 'FAILED', jobAttempts: 2 });
      expect(job).toMatchObject({ jobStatus: 'FAILED', jobAttempts: 2 });
      expect(diagnosticReads).toBe(1);

      await expect(claimDiagnosticPlanJobRerun(prisma as never, 'plan-stale-enqueue')).resolves.toMatchObject({ count: 1 });
      await enqueueDiagnosticStudyPlan(prisma as never, 'diagnostic-stale-enqueue');
      await vi.waitFor(() => expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 3 }));
      expect(diagnosticReads).toBe(2);

      releaseFailureCallback();
      await failureCallbackFinished;
      expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 3 });

      resolveThirdRead([]);
      await vi.waitFor(() => expect(job).toMatchObject({ jobStatus: 'FAILED', jobAttempts: 3 }));
    } finally {
      releaseStaleRequeue();
      releaseFailureCallback();
      if (diagnosticReads > 1) resolveThirdRead([]);
      loggerSpy.mockRestore();
    }
  });

  it('claims recovered jobs before resumeDiagnosticStudyPlanJobs resolves while keeping provider work async', async () => {
    const now = new Date('2026-09-16T00:00:00.000Z');
    const job: Record<string, unknown> = {
      id: 'plan-resume-sync',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'RUNNING',
      jobAttempts: 1,
      diagnosticId: 'diagnostic-resume-sync',
      fallbackReason: null,
      jobUpdatedAt: now,
      startDate: now,
      endDate: now,
      rationaleJson: 'Pending Tutor plan',
      allocationJson: '[]',
    };
    let resolveProvider!: (value: unknown) => void;
    mocks.structured.mockReturnValue(new Promise((resolve) => { resolveProvider = resolve; }));
    const updateMany = vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      for (const [key, value] of Object.entries(where)) {
        if (value && typeof value === 'object' && 'not' in value) {
          if (job[key] === (value as { not: unknown }).not) return { count: 0 };
        } else if (job[key] !== value) {
          return { count: 0 };
        }
      }
      const updated = { ...data };
      if (updated.jobAttempts && typeof updated.jobAttempts === 'object' && 'increment' in updated.jobAttempts) {
        updated.jobAttempts = Number(job.jobAttempts) + Number(updated.jobAttempts.increment);
      }
      Object.assign(job, updated);
      return { count: 1 };
    });
    const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(job, data);
      return { ...job };
    });
    const exercises = ['writing-a', 'writing-b'].map((id) => ({
      id,
      skill: 'WRITING',
      exerciseType: 'TASK_2',
      title: id,
      payloadJson: '{}',
      tagsJson: '[]',
      provenanceJson: '{"locators":["unit 1"]}',
      lesson: null,
      contentSource: { id: 'source-writing', title: 'Writing source', rightsStatus: 'OPEN_LICENSE', sourcePath: null },
    }));
    const prisma = {
      studySession: {
        findMany: vi.fn().mockResolvedValue([{
          id: 'diagnostic-session',
          skill: 'WRITING',
          metadataJson: '{"diagnosticId":"diagnostic-resume-sync"}',
          completedAt: now,
          attempts: [],
        }]),
      },
      studyPlan: {
        findFirst: vi.fn().mockResolvedValue(job),
        findMany: vi.fn(async () => [{ ...job }]),
        findUnique: vi.fn(async () => ({ jobStatus: job.jobStatus, jobAttempts: job.jobAttempts, fallbackReason: job.fallbackReason })),
        update,
        updateMany,
      },
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.2 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      exercise: { findMany: vi.fn().mockResolvedValue(exercises) },
      $transaction: async (callback: (tx: { studyPlan: { findFirst: () => Promise<unknown>; update: typeof update; updateMany: typeof updateMany } }) => Promise<unknown>) =>
        callback({ studyPlan: { findFirst: async () => job, update, updateMany } }),
    };

    await resumeDiagnosticStudyPlanJobs(prisma as never);
    expect(job).toMatchObject({ jobStatus: 'RUNNING', jobAttempts: 2, fallbackReason: null });

    await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
    expect(job.jobStatus).toBe('RUNNING');

    resolveProvider({
      allocations: [{ skill: 'WRITING', minutes: 50, objective: 'Practice', reason: 'Practice', lessonId: null, exerciseIds: ['writing-a', 'writing-b'] }],
    });
    await vi.waitFor(() => expect(job.jobStatus).toBe('TUTOR'));
  });
});

describe('In-context mistake coach and speaking band-upgrader', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getProviderConfig.mockResolvedValue(null);
    mocks.searchTutorContext.mockResolvedValue([]);
  });

  it('returns deterministic mistake explanation offline and resolves answerKeyJson from exerciseId', async () => {
    const prisma = {
      exercise: {
        findUnique: vi.fn().mockResolvedValue({
          promptMarkdown: 'Choose the right option.',
          answerKeyJson: JSON.stringify({ answer: 'D' }),
        }),
      },
    };

    const reply = await explainMistake(prisma as never, {
      exerciseId: 'ex-1',
      skill: 'READING',
      prompt: 'Choose the right option.',
      userAnswer: 'B',
      correctAnswer: '',
    });

    expect(reply.mode).toBe('DETERMINISTIC_FALLBACK');
    expect(reply.whyWrong).toContain('B');
    expect(reply.whyWrong).toContain('D');
    expect(reply.trapType.length).toBeGreaterThan(0);
    expect(reply.howToSpot.length).toBeGreaterThan(0);
    expect(mocks.structured).not.toHaveBeenCalled();
  });

  it('uses provider output for explainMistake when valid and falls back on schema failure', async () => {
    mocks.getProviderConfig.mockResolvedValue({
      providerType: 'OPENAI_COMPATIBLE',
      fastModel: 'gpt-4o-mini',
      baseUrl: 'http://127.0.0.1:4000/v1',
      apiKey: 'secret',
    });
    mocks.structured.mockResolvedValueOnce({
      trapType: 'Paraphrase distractor',
      whyWrong: 'Option B repeats a word from paragraph 1 out of context.',
      howToSpot: 'Match the verb phrase meaning instead of isolated nouns.',
      keyEvidence: 'Paragraph 2 states the project was delayed.',
    });

    const providerReply = await explainMistake({} as never, {
      skill: 'READING',
      prompt: 'Why was the project delayed?',
      userAnswer: 'B',
      correctAnswer: 'C',
    });
    expect(providerReply).toMatchObject({
      trapType: 'Paraphrase distractor',
      mode: 'PROVIDER',
    });

    mocks.structured.mockResolvedValueOnce({ trapType: '' });
    const fallbackReply = await explainMistake({} as never, {
      skill: 'READING',
      prompt: 'Why was the project delayed?',
      userAnswer: 'B',
      correctAnswer: 'C',
    });
    expect(fallbackReply.mode).toBe('DETERMINISTIC_FALLBACK');
  });

  it('upgrades speaking response deterministically without fabricating band scores', async () => {
    const reply = await upgradeSpeakingResponse({} as never, {
      part: 'PART_2',
      prompt: 'Describe a memorable trip.',
      transcript: 'I think the trip was very good because we saw a lot of places.',
    });

    expect(reply.mode).toBe('DETERMINISTIC_FALLBACK');
    expect(reply.upgradedResponse).toContain('From my perspective');
    expect(reply.upgradedResponse).toContain('particularly rewarding');
    expect(reply.keyUpgrades.length).toBeGreaterThan(0);
    expect(reply.vocabularyCards.length).toBeGreaterThan(0);
    expect(Object.keys(reply)).not.toEqual(expect.arrayContaining(['overallBand', 'fluencyCoherence', 'pronunciation']));
  });

  it('uses provider output for upgradeSpeakingResponse when valid and falls back on error', async () => {
    mocks.getProviderConfig.mockResolvedValue({
      providerType: 'OPENAI_COMPATIBLE',
      fastModel: 'gpt-4o-mini',
      baseUrl: 'http://127.0.0.1:4000/v1',
      apiKey: 'secret',
    });
    mocks.structured.mockResolvedValueOnce({
      upgradedResponse: 'From my perspective, that journey proved genuinely transformative.',
      keyUpgrades: [{ original: 'very good', upgraded: 'genuinely transformative', reason: 'More precise evaluative adjective' }],
      vocabularyCards: [{ lemma: 'transformative', meaning: 'có tính thay đổi tích cực', example: 'Studying abroad was a transformative experience.' }],
    });

    const providerReply = await upgradeSpeakingResponse({} as never, {
      part: 'PART_2',
      prompt: 'Describe a memorable trip.',
      transcript: 'It was very good.',
    });
    expect(providerReply.mode).toBe('PROVIDER');
    expect(providerReply.keyUpgrades[0]?.upgraded).toBe('genuinely transformative');

    mocks.structured.mockRejectedValueOnce(new Error('Provider timeout'));
    const fallbackReply = await upgradeSpeakingResponse({} as never, {
      part: 'PART_1',
      prompt: 'Do you like reading?',
      transcript: 'Yes, I enjoy reading before bed.',
    });
    expect(fallbackReply.mode).toBe('DETERMINISTIC_FALLBACK');
  });
});
