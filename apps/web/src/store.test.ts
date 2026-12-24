import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MockResponse } from '@ielts/shared';
import { sameMockResponse, shouldReplaceSavedMockResponse, useAppStore, type MockPendingResponse, type PlanWorkspaceTask } from './store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };
}

async function freshStore() {
  vi.resetModules();
  return import('./store');
}

function mockPendingEntries(storage: Storage) {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index))
    .filter((key): key is string => Boolean(key?.startsWith('ieos.mock.pending.')))
    .map((key) => ({ key, value: storage.getItem(key)! }));
}

const latest = {
  groupId: 'diagnostic-fixture',
  status: 'COMPLETED' as const,
  items: [{ skill: 'LISTENING' as const, isCorrect: true, feedback: 'Đúng.' }],
  scored: 1,
  total: 1,
};

const plan = {
  id: 'plan-fixture',
  status: 'ACTIVE' as const,
  startDate: '2026-09-19T00:00:00.000Z',
  endDate: '2026-09-20T00:00:00.000Z',
  rationale: 'Fixture plan.',
  diagnosticId: 'diagnostic-fixture',
  mode: 'TUTOR' as const,
  jobStatus: 'TUTOR' as const,
  jobAttempts: 1,
  fallbackReason: null,
  jobUpdatedAt: '2026-09-19T00:00:00.000Z',
  allocations: [{
    skill: 'READING' as const,
    minutes: 30,
    priority: 1,
    objective: 'Luyện đọc.',
    reason: 'Cần củng cố.',
    taskId: 'task-fixture',
    taskStatus: 'PENDING' as const,
    taskStartedAt: null,
    taskCompletedAt: null,
  }],
};

describe('latest Diagnostic hydration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ diagnosticLatest: null, error: null, studyPlan: null, planWorkspace: null, planWorkspaceError: null, progressReport: null, progressReportError: null });
  });

  it('hydrates result from the API response envelope', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: latest }), { status: 200 })));

    await useAppStore.getState().loadLatestDiagnostic();

    expect(useAppStore.getState().diagnosticLatest).toEqual(latest);
  });
});

describe('Writing assessment review actions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ writingSession: null, error: null });
  });

  it('posts local provenance to review and calibrate endpoints, then refreshes row metadata', async () => {
    const writingSession = { id: 'session-1', assessmentReview: { id: 'assessment-1', calibrationStatus: 'REVIEWED', evidence: [] } };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'assessment-1', calibrationStatus: 'REVIEWED' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(writingSession), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'assessment-1', calibrationStatus: 'CALIBRATED' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...writingSession, assessmentReview: { ...writingSession.assessmentReview, calibrationStatus: 'CALIBRATED' } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const input = { reviewer: 'reviewer-1', note: 'Checked locally.', provenance: { reference: 'rubric-v1', locator: 'task-2', rubricVersion: '2026-09' } };
    await useAppStore.getState().reviewWritingAssessment('assessment-1', input);
    await useAppStore.getState().calibrateWritingAssessment('assessment-1', input);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/assessments/assessment-1/review',
      '/api/v1/practice/writing/sessions/latest',
      '/api/v1/assessments/assessment-1/calibrate',
      '/api/v1/practice/writing/sessions/latest',
    ]);
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual({ kind: 'LOCAL_REVIEW', ...input, provenance: { origin: 'LOCAL', ...input.provenance } });
    expect(JSON.parse(String((fetchMock.mock.calls[2]?.[1] as RequestInit).body))).toEqual({ kind: 'LOCAL_CALIBRATION', ...input, provenance: { origin: 'LOCAL', ...input.provenance } });
    expect(useAppStore.getState().writingSession?.assessmentReview).toMatchObject({ id: 'assessment-1', calibrationStatus: 'CALIBRATED' });
  });
});

describe('study plan contracts', () => {
  it('keeps queued Tutor jobs pending when polling times out', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(
        init?.method === 'POST'
          ? new Response(JSON.stringify({ status: 'QUEUED' }), { status: 202 })
          : new Response(JSON.stringify({ status: 'RUNNING' }), { status: 200 }),
      ));
      vi.stubGlobal('fetch', fetchMock);
      const pending = useAppStore.getState().createDiagnosticStudyPlan('diagnostic-fixture');

      await vi.runAllTimersAsync();
      await expect(pending).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(31);
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks only a confirmed failed Tutor job as FAILED', async () => {
    const jobCenter = {
      id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'FAILED', attempts: 2,
      canRerun: true, fallbackReason: 'Tutor provider failed.', provider: 'local', model: 'mock', runStatus: 'FAILED', latencyMs: 23, runError: 'Tutor provider failed.',
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'QUEUED' }), { status: 202 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'FAILED', fallbackReason: 'Tutor provider failed.' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(jobCenter), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const error = await useAppStore.getState().createDiagnosticStudyPlan('diagnostic-fixture').catch((value: unknown) => value);
    const app = await import('./App') as typeof import('./App') & { tutorPlanStatusForError?: (error: unknown) => string | null };

    expect(error).toMatchObject({ name: 'TutorPlanFailedError', message: 'Tutor provider failed.' });
    expect(app.tutorPlanStatusForError?.(error)).toBe('FAILED');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/plans/from-diagnostic',
      '/api/v1/plans/from-diagnostic/diagnostic-fixture',
      '/api/v1/plans/job-center/diagnostic-fixture',
    ]);
    expect(useAppStore.getState().tutorJobCenter).toEqual(jobCenter);
  });

  it('does not mark a lost Tutor status poll as a failed job', async () => {
    const networkError = new TypeError('offline');
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'QUEUED' }), { status: 202 }))
      .mockRejectedValueOnce(networkError));

    const error = await useAppStore.getState().createDiagnosticStudyPlan('diagnostic-fixture').catch((value: unknown) => value);
    const app = await import('./App') as typeof import('./App') & { tutorPlanStatusForError?: (error: unknown) => string | null };

    expect(error).toBe(networkError);
    expect(app.tutorPlanStatusForError?.(error)).toBeNull();
  });

  it('preserves a Tutor rerun rejection for the caller to report', async () => {
    const jobCenter = {
      id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'FAILED', attempts: 2,
      canRerun: false, fallbackReason: null, provider: null, model: null, runStatus: null, latencyMs: null, runError: null,
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'PLAN_JOB_NOT_RERUNNABLE', message: 'Only failed Tutor jobs without task progress can be rerun.' } }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(jobCenter), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(useAppStore.getState().rerunTutorJob('diagnostic-fixture')).rejects.toMatchObject({
      code: 'PLAN_JOB_NOT_RERUNNABLE',
      message: 'Only failed Tutor jobs without task progress can be rerun.',
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/plans/job-center/diagnostic-fixture/rerun',
      '/api/v1/plans/job-center/diagnostic-fixture',
    ]);
    expect(useAppStore.getState().tutorJobCenter).toEqual(jobCenter);
  });

  it('keeps an accepted Tutor rerun ineligible when refreshing the job center fails', async () => {
    const failedJob = {
      id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'FAILED' as const, attempts: 2,
      canRerun: true, fallbackReason: 'Tutor provider failed.', provider: 'local', model: 'mock', runStatus: 'FAILED', latencyMs: 23, runError: 'Tutor provider failed.',
    };
    const acceptedJob = { id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'RUNNING', attempts: 3, fallbackReason: null };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(acceptedJob), { status: 202 }))
      .mockRejectedValueOnce(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ tutorJobCenter: failedJob, error: null });

    try {
      await expect(useAppStore.getState().rerunTutorJob('diagnostic-fixture')).resolves.toBeUndefined();

      expect(useAppStore.getState().tutorJobCenter).toMatchObject({
        id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'RUNNING', attempts: 3, canRerun: false,
      });
      expect(useAppStore.getState().error).toBe('offline');
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        '/api/v1/plans/job-center/diagnostic-fixture/rerun',
        '/api/v1/plans/job-center/diagnostic-fixture',
      ]);
    } finally {
      vi.unstubAllGlobals();
      useAppStore.setState({ tutorJobCenter: null, error: null });
    }
  });

  it('keeps the navigated diagnostic when a Tutor rerun finishes later', async () => {
    const staleJob = {
      id: 'plan-old', diagnosticId: 'diagnostic-old', status: 'FAILED' as const, attempts: 1,
      canRerun: true, fallbackReason: 'Old job failed.', provider: null, model: null, runStatus: 'FAILED', latencyMs: null, runError: null,
    };
    const currentJob = {
      id: 'plan-current', diagnosticId: 'diagnostic-current', status: 'FAILED' as const, attempts: 1,
      canRerun: true, fallbackReason: 'Current job failed.', provider: null, model: null, runStatus: 'FAILED', latencyMs: null, runError: null,
    };
    const staleGet = deferred<Response>();
    const rerunPost = deferred<Response>();
    let oldGetCount = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/diagnostic-old/rerun')) return rerunPost.promise;
      if (url.endsWith('/diagnostic-old')) {
        oldGetCount += 1;
        return oldGetCount === 1
          ? staleGet.promise
          : Promise.resolve(new Response(JSON.stringify(staleJob), { status: 200 }));
      }
      if (url.endsWith('/diagnostic-current')) return Promise.resolve(new Response(JSON.stringify(currentJob), { status: 200 }));
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const oldLoad = useAppStore.getState().loadTutorJobCenter('diagnostic-old');
      const rerun = useAppStore.getState().rerunTutorJob('diagnostic-old');
      await useAppStore.getState().loadTutorJobCenter('diagnostic-current');

      rerunPost.resolve(new Response(JSON.stringify({
        id: 'plan-old', diagnosticId: 'diagnostic-old', status: 'RUNNING', attempts: 2, fallbackReason: null,
      }), { status: 202 }));
      await rerun;
      staleGet.resolve(new Response(JSON.stringify(staleJob), { status: 200 }));
      await oldLoad;

      expect(useAppStore.getState().tutorJobCenter).toEqual(currentJob);
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
        '/api/v1/plans/job-center/diagnostic-old',
        '/api/v1/plans/job-center/diagnostic-old/rerun',
        '/api/v1/plans/job-center/diagnostic-current',
      ]);
    } finally {
      vi.unstubAllGlobals();
      useAppStore.setState({ tutorJobCenter: null, error: null });
    }
  });

  it('ignores a stale failed Tutor job after accepted rerun refresh fails', async () => {
    const failedJob = {
      id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'FAILED' as const, attempts: 2,
      canRerun: true, fallbackReason: 'Tutor provider failed.', provider: 'local', model: 'mock', runStatus: 'FAILED', latencyMs: 23, runError: 'Tutor provider failed.',
    };
    const staleGet = deferred<Response>();
    const fetchMock = vi.fn()
      .mockReturnValueOnce(staleGet.promise)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'RUNNING', attempts: 3, fallbackReason: null,
      }), { status: 202 }))
      .mockRejectedValueOnce(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ tutorJobCenter: failedJob, error: null });

    try {
      const staleLoad = useAppStore.getState().loadTutorJobCenter('diagnostic-fixture');
      await useAppStore.getState().rerunTutorJob('diagnostic-fixture');
      staleGet.resolve(new Response(JSON.stringify(failedJob), { status: 200 }));
      await staleLoad;

      expect(useAppStore.getState().tutorJobCenter).toMatchObject({
        id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'RUNNING', attempts: 3, canRerun: false,
      });
      expect(useAppStore.getState().error).toBe('offline');
    } finally {
      vi.unstubAllGlobals();
      useAppStore.setState({ tutorJobCenter: null, error: null });
    }
  });

  it('does not apply a Tutor rerun response to a different diagnostic job', async () => {
    const otherJob = {
      id: 'other-plan', diagnosticId: 'other-diagnostic', status: 'FAILED' as const, attempts: 1,
      canRerun: true, fallbackReason: 'Other job failed.', provider: null, model: null, runStatus: 'FAILED', latencyMs: null, runError: null,
    };
    const acceptedJob = { id: 'plan-fixture', diagnosticId: 'diagnostic-fixture', status: 'RUNNING', attempts: 3, fallbackReason: null };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(acceptedJob), { status: 202 }))
      .mockRejectedValueOnce(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ tutorJobCenter: otherJob, error: null });

    try {
      await useAppStore.getState().rerunTutorJob('diagnostic-fixture');

      expect(useAppStore.getState().tutorJobCenter).toEqual(otherJob);
    } finally {
      vi.unstubAllGlobals();
      useAppStore.setState({ tutorJobCenter: null, error: null });
    }
  });

  it('shows Tutor rerun only when the job center marks failed job as eligible', async () => {
    const app = await import('./App') as typeof import('./App') & { canRerunTutorJob?: (job: { status: string; canRerun: boolean }) => boolean };

    expect(app.canRerunTutorJob).toBeTypeOf('function');
    expect(app.canRerunTutorJob?.({ status: 'FAILED', canRerun: false })).toBe(false);
    expect(app.canRerunTutorJob?.({ status: 'FAILED', canRerun: true })).toBe(true);
    expect(app.canRerunTutorJob?.({ status: 'RUNNING', canRerun: true })).toBe(false);
  });

  it('polls queued Tutor jobs until it receives a real plan snapshot', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'QUEUED' }), { status: 202 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'TUTOR', fallbackReason: null, plan }), { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(useAppStore.getState().createDiagnosticStudyPlan('diagnostic-fixture')).resolves.toEqual(plan);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/plans/from-diagnostic',
      '/api/v1/plans/from-diagnostic/diagnostic-fixture',
      '/api/v1/dashboard',
    ]);
    expect(useAppStore.getState().studyPlan).toEqual(plan);
  });

  it('maps daily task fields and refreshes daily state after an action', async () => {
    const daily = (taskStatus: 'ACTIVE' | 'COMPLETED') => ({
      plan: { id: 'plan-fixture', jobStatus: 'TUTOR', fallbackReason: null },
      tasks: [{ taskId: 'task-fixture', taskStatus, taskAccuracy: taskStatus === 'COMPLETED' ? 1 : 0.75, objective: 'Luyện đọc.', skill: 'READING', minutes: 30 }],
      metrics: { minutes: 15, accuracy: 0.75, streak: 2 },
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(daily('ACTIVE')), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ task: { taskId: 'task-fixture', taskStatus: 'COMPLETED' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(daily('COMPLETED')), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadPlanWorkspace('plan-fixture');
    expect(useAppStore.getState().planWorkspace?.tasks[0]).toMatchObject({ id: 'task-fixture', title: 'Luyện đọc.', status: 'IN_PROGRESS', accuracy: 0.75 });

    await useAppStore.getState().updatePlanTask('plan-fixture', 'task-fixture', 'complete');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/plans/daily',
      '/api/v1/plans/tasks/task-fixture/complete',
      '/api/v1/plans/daily',
    ]);
    expect(useAppStore.getState().planWorkspace?.tasks[0]).toMatchObject({ status: 'COMPLETED', accuracy: 1 });
  });

  it('routes daily Lesson allocations with exercises through LessonPage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      plan: { id: 'plan-fixture', jobStatus: 'TUTOR' },
      tasks: [{
        taskId: 'diagnostic:READING:1', taskStatus: 'PENDING', objective: 'Lesson task', skill: 'READING', minutes: 30,
        lesson: { id: 'roadmap-s1-reading', title: 'Lesson task', provenance: { sourceId: 'roadmap', sourceTitle: 'Roadmap', rights: 'OPEN', locator: null } },
        exercises: [
          { id: 'exercise-1', title: 'Exercise 1', type: 'READING', provenance: { sourceId: 'source-1', sourceTitle: 'Source 1', rights: 'OPEN', locator: null } },
          { id: 'exercise-2', title: 'Exercise 2', type: 'READING', provenance: { sourceId: 'source-2', sourceTitle: 'Source 2', rights: 'OPEN', locator: null } },
        ],
      }],
      metrics: { minutes: 0, accuracy: null, streak: 0 },
    }), { status: 200 })));

    await useAppStore.getState().loadPlanWorkspace('plan-fixture');

    const task = useAppStore.getState().planWorkspace?.tasks[0];
    expect(task).toMatchObject({ id: 'diagnostic:READING:1', kind: 'LESSON', lessonId: 'roadmap-s1-reading', exerciseIds: ['exercise-1', 'exercise-2'] });

    const app = await import('./App') as typeof import('./App') & { planTaskPath?: (task: PlanWorkspaceTask, sessionId: string) => string };
    const path = app.planTaskPath?.(task!, 'plan-session');
    const params = new URLSearchParams(path?.split('?')[1] ?? '');
    expect(path?.split('?')[0]).toBe('/lessons');
    expect(params.get('lesson')).toBe('roadmap-s1-reading');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual(['exercise-1', 'exercise-2']);
  });

  it('normalizes exercise IDs from daily task exercises', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      plan: { id: 'plan-fixture', jobStatus: 'TUTOR' },
      tasks: [{ taskId: 'writing-task', taskStatus: 'PENDING', objective: 'Writing', skill: 'WRITING', minutes: 30, exercises: [{ id: 'writing-exercise-1' }, { id: ' ' }, { title: 'No ID' }, { id: 42 }, { id: 'writing-exercise-2' }] }],
    }), { status: 200 })));

    await useAppStore.getState().loadPlanWorkspace('plan-fixture');

    expect(useAppStore.getState().planWorkspace?.tasks[0]?.exerciseIds).toEqual(['writing-exercise-1', 'writing-exercise-2']);
  });

  it('preserves an explicit empty exercise ID list over task exercises', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      plan: { id: 'plan-fixture', jobStatus: 'TUTOR' },
      tasks: [{ taskId: 'writing-task', taskStatus: 'PENDING', objective: 'Writing', skill: 'WRITING', minutes: 30, exerciseIds: [], exercises: [{ id: 'stale-exercise' }] }],
    }), { status: 200 })));

    await useAppStore.getState().loadPlanWorkspace('plan-fixture');

    expect(useAppStore.getState().planWorkspace?.tasks[0]?.exerciseIds).toEqual([]);
  });

  it('carries the server plan session through two answers and completion', async () => {
    const daily = (taskStatus: 'ACTIVE' | 'COMPLETED', accuracy: number | null) => ({
      plan: { id: 'plan-fixture', jobStatus: 'TUTOR', fallbackReason: null },
      tasks: [{ taskId: 'task-fixture', taskStatus, taskAccuracy: accuracy, objective: 'Luyện đọc.', skill: 'READING', minutes: 30 }],
      metrics: { minutes: 15, accuracy, streak: 2 },
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ task: { taskId: 'task-fixture' }, sessionId: 'server-plan-session' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(daily('ACTIVE', null)), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ attemptId: 'attempt-1', sessionId: 'server-plan-session', isCorrect: true, feedback: 'Correct.' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ attemptId: 'attempt-2', sessionId: 'server-plan-session', isCorrect: false, feedback: 'Try again.' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ task: { taskId: 'task-fixture' }, sessionId: 'server-plan-session', accuracy: 0.5 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(daily('COMPLETED', 0.5)), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const started = await useAppStore.getState().updatePlanTask('plan-fixture', 'task-fixture', 'start');
    expect(started).toMatchObject({ sessionId: 'server-plan-session' });
    await useAppStore.getState().submitPracticeAnswer('READING', 'exercise-1', { answer: 'yes', sessionId: started!.sessionId });
    await useAppStore.getState().submitPracticeAnswer('READING', 'exercise-2', { answer: 'no', sessionId: started!.sessionId });
    await useAppStore.getState().updatePlanTask('plan-fixture', 'task-fixture', 'complete');

    expect(fetchMock.mock.calls.slice(2, 4).map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { answer: 'yes', sessionId: 'server-plan-session' },
      { answer: 'no', sessionId: 'server-plan-session' },
    ]);
    expect(useAppStore.getState().planWorkspace?.tasks[0]?.accuracy).toBe(0.5);
  });

  it('normalizes backend progress report fields', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      weeklySkillGaps: [{ skill: 'READING', estimatedBand: 5.2, targetBand: 7, gap: 1.8 }],
      wrongExerciseTypes: [{ key: 'READING:mcq', count: 3 }],
      estimatedStudyMinutes: { weekly: 210 },
    }), { status: 200 })));

    await expect(useAppStore.getState().loadProgressReport()).resolves.toEqual({
      skillGaps: [{ skill: 'READING', current: 5.2, target: 7, gap: 1.8 }],
      questionTypes: [{ label: 'READING:mcq', count: 3 }],
      weeklyMinutesEstimate: 210,
    });
  });
});

describe('Mock revision requests', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ mockSession: null, mockPendingResponses: [], mockSessionLoading: false, mockSessionError: null });
  });

  it('only flags differing saved answers for replacement', () => {
    const current = { LISTENING: [{ exerciseId: 'l1', answer: 'A' }], READING: [], WRITING: [], SPEAKING: [] };
    const saved = { LISTENING: [{ exerciseId: 'l1', answer: 'A' }], READING: [], WRITING: [], SPEAKING: [] };
    const differingSaved = { LISTENING: [{ exerciseId: 'l1', answer: 'B' }], READING: [], WRITING: [], SPEAKING: [] };

    expect(shouldReplaceSavedMockResponse(current, saved)).toBe(false);
    expect(shouldReplaceSavedMockResponse(current, differingSaved)).toBe(true);
  });

  it('rejects a delayed PUT ACK older than the latest revision and keeps its local draft', async () => {
    const sessionId = 'mock-delayed-stale-ack';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const initial: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const submitted = { LISTENING: [{ exerciseId: 'l1', answer: 'local' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'remote' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof initial) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const delayedAck = deferred<Response>();
    let getCount = 0;
    let putCount = 0;
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return putCount++ === 0
          ? delayedAck.promise
          : Promise.resolve(new Response(JSON.stringify(snapshot(13, remote)), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify(getCount++ === 0 ? snapshot(10, initial) : snapshot(12, remote)), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadMockSession(sessionId);
    const save = useAppStore.getState().saveMockResponses(sessionId, submitted);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const reload = useAppStore.getState().loadMockSession(sessionId, true);
    delayedAck.resolve(new Response(JSON.stringify(snapshot(11, submitted)), { status: 200 }));
    await reload;

    await expect(save).rejects.toMatchObject({ code: 'MOCK_SAVE_SUPERSEDED' });
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 12, response: remote });
    expect(useAppStore.getState().mockPendingResponses).toMatchObject([{ sessionId, response: submitted, protected: true }]);
    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value))).toMatchObject([{ sessionId, response: submitted }]);

    await useAppStore.getState().saveMockResponses(sessionId, remote);
    expect(JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body)).expectedRevision).toBe(12);
    expect(mockPendingEntries(localStorage)).toHaveLength(1);
  });

  it.each(['ack', 'error'] as const)('keeps the current Mock session and message after an old autosave %s', async (outcome) => {
    const sessionOne = `mock-save-owner-old-${outcome}`;
    const sessionTwo = `mock-save-owner-new-${outcome}`;
    const localStorage = memoryStorage({ 'ieos.mock.sessionId': sessionOne });
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const empty: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const response: MockResponse = { LISTENING: [{ exerciseId: 'l1', answer: 'old session' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (id: string, revision: number, savedResponse: MockResponse, status: 'CREATED' | 'ACTIVE' = 'ACTIVE') => ({
      id, revision, status, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response: savedResponse, result: null,
    });
    const delayedSave = deferred<Response>();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/start')) return Promise.resolve(new Response(JSON.stringify(snapshot(sessionTwo, 1, empty, 'CREATED')), { status: 200 }));
      if (init?.method === 'PUT') return delayedSave.promise;
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(sessionOne, 4, empty), mockSessionError: null });

    const save = useAppStore.getState().saveMockResponses(sessionOne, response);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await useAppStore.getState().startMockSession(sessionTwo);
    useAppStore.setState({ mockSessionError: 'Message for the current session.' });
    if (outcome === 'ack') {
      delayedSave.resolve(new Response(JSON.stringify(snapshot(sessionOne, 5, response)), { status: 200 }));
      await expect(save).resolves.toMatchObject({ id: sessionOne, revision: 5 });
    } else {
      delayedSave.reject(new TypeError('offline'));
      await expect(save).rejects.toThrow('offline');
    }

    expect(useAppStore.getState().mockSession).toMatchObject({ id: sessionTwo, revision: 1 });
    expect(localStorage.getItem('ieos.mock.sessionId')).toBe(sessionTwo);
    expect(useAppStore.getState().mockSessionError).toBe('Message for the current session.');
    expect(mockPendingEntries(localStorage)).toHaveLength(outcome === 'ack' ? 0 : 1);
  });

  it('ignores a restore GET after preparing a different Mock session', async () => {
    const sessionOne = 'mock-restore-old';
    const sessionTwo = 'mock-restore-new';
    const localStorage = memoryStorage({ 'ieos.mock.sessionId': sessionOne });
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const savedOne = { LISTENING: [{ exerciseId: 'l1', answer: 'saved' }], READING: [], WRITING: [], SPEAKING: [] };
    const savedTwo = { LISTENING: [{ exerciseId: 'l2', answer: 'keep' }], READING: [], WRITING: [], SPEAKING: [] };
    const empty: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (id: string, revision: number, response: typeof empty, status: 'CREATED' | 'ACTIVE' = 'ACTIVE') => ({
      id, revision, status, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const oldRestore = deferred<Response>();
    const draftOne: MockPendingResponse = { sessionId: sessionOne, tabId: 'tab-one', baseRevision: 4, order: 1, response: savedOne, protected: true };
    const draftTwo: MockPendingResponse = { sessionId: sessionTwo, tabId: 'tab-two', baseRevision: 6, order: 1, response: savedTwo, protected: true };
    localStorage.setItem('ieos.mock.pending.mock-restore-old.tab-one.1.4', JSON.stringify({ ...draftOne, protected: undefined }));
    localStorage.setItem('ieos.mock.pending.mock-restore-new.tab-two.1.6', JSON.stringify({ ...draftTwo, protected: undefined }));
    useAppStore.setState({ mockPendingResponses: [draftOne, draftTwo] });
    let postCount = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify(postCount++ === 0
          ? snapshot(sessionTwo, 7, empty, 'CREATED')
          : snapshot(sessionTwo, 8, empty, 'ACTIVE')), { status: 200 }));
      }
      return oldRestore.promise;
    });
    vi.stubGlobal('fetch', fetchMock);

    const oldLoad = useAppStore.getState().loadMockSession(sessionOne);
    await useAppStore.getState().prepareMockSession();
    await useAppStore.getState().startMockSession(sessionTwo);
    oldRestore.resolve(new Response(JSON.stringify(snapshot(sessionOne, 5, savedOne)), { status: 200 }));
    await oldLoad;

    expect(useAppStore.getState().mockSession).toMatchObject({ id: sessionTwo, revision: 8, status: 'ACTIVE' });
    expect(localStorage.getItem('ieos.mock.sessionId')).toBe(sessionTwo);
    expect(useAppStore.getState().mockSessionLoading).toBe(false);
    expect(useAppStore.getState().mockPendingResponses).toEqual([draftOne, draftTwo]);
    expect(mockPendingEntries(localStorage)).toHaveLength(2);
  });

describe('Mock assessment action', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ mockSession: null });
  });

  it('posts an assessment retry and updates only the current Mock session', async () => {
    const sessionId = 'mock-assess-session';
    const otherSessionId = 'mock-assess-other';
    const snapshot = (id: string, status: 'SUBMITTED' | 'CREATED') => ({
      id, revision: 4, status, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 0, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] },
      response: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, result: null,
    });
    const assessed = snapshot(sessionId, 'SUBMITTED');
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(assessed), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(assessed), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(sessionId, 'SUBMITTED') as never });

    await expect(useAppStore.getState().assessMockSession(sessionId)).resolves.toEqual(assessed);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/v1/mock/sessions/${sessionId}/assess`);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).method).toBe('POST');
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).body).toBeUndefined();
    expect(useAppStore.getState().mockSession).toEqual(assessed);

    useAppStore.setState({ mockSession: snapshot(otherSessionId, 'CREATED') as never });
    await useAppStore.getState().assessMockSession(sessionId);
    expect(useAppStore.getState().mockSession?.id).toBe(otherSessionId);
  });
});

  it('does not let a delayed submit ACK replace a newer prepared Mock session', async () => {
    const sessionOne = 'mock-submit-old';
    const sessionTwo = 'mock-submit-new';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const response: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (id: string, revision: number, status: 'CREATED' | 'ACTIVE' | 'SUBMITTED') => ({
      id, revision, status, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const submitAck = deferred<Response>();
    const fetchMock = vi.fn((input: RequestInfo | URL) => String(input).endsWith('/submit')
      ? submitAck.promise
      : Promise.resolve(new Response(JSON.stringify(snapshot(sessionTwo, 1, 'CREATED')), { status: 200 })));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(sessionOne, 4, 'ACTIVE') });

    const submission = useAppStore.getState().submitMockSession(sessionOne, response);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await useAppStore.getState().prepareMockSession();
    submitAck.resolve(new Response(JSON.stringify(snapshot(sessionOne, 5, 'SUBMITTED')), { status: 200 }));

    await expect(submission).resolves.toMatchObject({ id: sessionOne, status: 'SUBMITTED' });
    expect(useAppStore.getState().mockSession).toMatchObject({ id: sessionTwo, revision: 1, status: 'CREATED' });
    expect(localStorage.getItem('ieos.mock.sessionId')).toBe(sessionTwo);
    expect(mockPendingEntries(localStorage)).toHaveLength(0);
  });

  it('does not apply a delayed submit ACK older than the current session revision', async () => {
    const sessionId = 'mock-submit-stale-revision';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const submitted: MockResponse = { LISTENING: [{ exerciseId: 'l1', answer: 'submitted' }], READING: [], WRITING: [], SPEAKING: [] };
    const newer: MockResponse = { LISTENING: [{ exerciseId: 'l1', answer: 'newer' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: MockResponse, status: 'ACTIVE' | 'SUBMITTED' = 'ACTIVE') => ({
      id: sessionId, revision, status, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const submitAck = deferred<Response>();
    const fetchMock = vi.fn((input: RequestInfo | URL) => String(input).endsWith('/submit')
      ? submitAck.promise
      : Promise.resolve(new Response(JSON.stringify(snapshot(6, newer)), { status: 200 })));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(4, { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }) });

    const submission = useAppStore.getState().submitMockSession(sessionId, submitted);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await useAppStore.getState().loadMockSession(sessionId, true);
    submitAck.resolve(new Response(JSON.stringify(snapshot(5, submitted, 'SUBMITTED')), { status: 200 }));

    await expect(submission).resolves.toMatchObject({ revision: 5, status: 'SUBMITTED' });
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 6, response: newer, status: 'ACTIVE' });
  });

  it('keeps the draft and skips submission when a queued autosave fails', async () => {
    const sessionId = 'mock-submit-after-failed-save';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const response = { LISTENING: [{ exerciseId: 'l1', answer: 'draft' }], READING: [], WRITING: [], SPEAKING: [] };
    const delayedSave = deferred<Response>();
    let markSaveStarted!: () => void;
    const saveStarted = new Promise<void>((resolve) => { markSaveStarted = resolve; });
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        markSaveStarted();
        return delayedSave.promise;
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: { id: sessionId, revision: 4 } as never });

    const save = useAppStore.getState().saveMockResponses(sessionId, response);
    await saveStarted;
    const submission = useAppStore.getState().submitMockSession(sessionId, response);
    delayedSave.resolve(new Response(JSON.stringify({ error: { code: 'MOCK_STALE_REVISION', message: 'Stale Mock session.' } }), { status: 409 }));

    await expect(save).rejects.toMatchObject({ code: 'MOCK_STALE_REVISION' });
    await expect(submission).rejects.toMatchObject({ code: 'MOCK_STALE_REVISION' });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value)))
      .toContainEqual(expect.objectContaining({ sessionId, response }));
  });

  it('does not submit a draft after an explicit reload invalidates it', async () => {
    const sessionId = 'mock-submit-explicit-reload';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const response = { LISTENING: [{ exerciseId: 'l1', answer: 'local' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'remote' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, answers: typeof response) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response: answers, result: null,
    });
    const forcedReload = deferred<Response>();
    let getCount = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return Promise.resolve(new Response(JSON.stringify(snapshot(6, response)), { status: 200 }));
      if (getCount++ === 0) return Promise.resolve(new Response(JSON.stringify(snapshot(4, remote)), { status: 200 }));
      return forcedReload.promise;
    });
    vi.stubGlobal('fetch', fetchMock);
    await useAppStore.getState().loadMockSession(sessionId);

    const reload = useAppStore.getState().loadMockSession(sessionId, true);
    const submission = useAppStore.getState().submitMockSession(sessionId, response);
    await Promise.resolve();
    forcedReload.resolve(new Response(JSON.stringify(snapshot(5, remote)), { status: 200 }));
    await reload;

    await expect(submission).rejects.toMatchObject({ code: 'MOCK_SUBMIT_SUPERSEDED' });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 5, response: remote });
    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value)))
      .toContainEqual(expect.objectContaining({ sessionId, response }));
  });

  it('ignores stale Mock refreshes after a newer save', async () => {
    const sessionId = 'mock-out-of-order-refresh';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const responseA = { LISTENING: [{ exerciseId: 'l1', answer: 'A' }], READING: [], WRITING: [], SPEAKING: [] };
    const responseB = { LISTENING: [{ exerciseId: 'l1', answer: 'B' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof responseA) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const oldRefresh = deferred<Response>();
    const forcedRefresh = deferred<Response>();
    let getCount = 0;
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') return Promise.resolve(new Response(JSON.stringify(snapshot(11, responseB)), { status: 200 }));
      if (getCount++ === 0) return Promise.resolve(new Response(JSON.stringify(snapshot(10, responseA)), { status: 200 }));
      return getCount === 2 ? oldRefresh.promise : forcedRefresh.promise;
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadMockSession(sessionId);
    const oldLoad = useAppStore.getState().loadMockSession(sessionId);
    await expect(useAppStore.getState().saveMockResponses(sessionId, responseB)).resolves.toMatchObject({ revision: 11, response: responseB });

    const staleDraft = { sessionId, tabId: 'stale-tab', baseRevision: 9, order: 1, response: responseA };
    localStorage.setItem(`ieos.mock.pending.${sessionId}.${staleDraft.tabId}.1.9`, JSON.stringify(staleDraft));
    const forcedLoad = useAppStore.getState().loadMockSession(sessionId, true);
    oldRefresh.resolve(new Response(JSON.stringify(snapshot(10, responseA)), { status: 200 }));
    await oldLoad;

    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 11, response: responseB });
    expect(useAppStore.getState().mockSessionLoading).toBe(true);
    expect(mockPendingEntries(localStorage)).toHaveLength(1);

    forcedRefresh.resolve(new Response(JSON.stringify(snapshot(10, responseA)), { status: 200 }));
    await forcedLoad;

    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 11, response: responseB });
    expect(useAppStore.getState().mockSessionLoading).toBe(false);
    expect(mockPendingEntries(localStorage)).toHaveLength(1);
  });

  it('waits for a dispatched autosave before explicit reload and preserves a conflicting draft', async () => {
    const sessionId = 'mock-reload-inflight-save';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const original = { LISTENING: [{ exerciseId: 'l1', answer: 'original' }], READING: [], WRITING: [], SPEAKING: [] };
    const local = { LISTENING: [{ exerciseId: 'l1', answer: 'local draft' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'new server answer' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof original) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const delayedSave = deferred<Response>();
    const delayedReload = deferred<Response>();
    let getCount = 0;
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') return delayedSave.promise;
      if (getCount++ === 0) return Promise.resolve(new Response(JSON.stringify(snapshot(4, original)), { status: 200 }));
      return delayedReload.promise;
    });
    vi.stubGlobal('fetch', fetchMock);
    await useAppStore.getState().loadMockSession(sessionId);

    const save = useAppStore.getState().saveMockResponses(sessionId, local);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const reload = useAppStore.getState().loadMockSession(sessionId, true);

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method !== 'PUT')).toHaveLength(1);
    delayedSave.resolve(new Response(JSON.stringify(snapshot(5, local)), { status: 200 }));
    await expect(save).rejects.toMatchObject({ code: 'MOCK_SAVE_SUPERSEDED' });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method !== 'PUT')).toHaveLength(2);
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 4, response: original });

    delayedReload.resolve(new Response(JSON.stringify(snapshot(6, remote)), { status: 200 }));
    await reload;

    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 6, response: remote });
    expect(useAppStore.getState().mockPendingResponses).toContainEqual(expect.objectContaining({ sessionId, response: local }));
    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value)))
      .toContainEqual(expect.objectContaining({ sessionId, response: local }));
  });

  it('cancels queued autosaves after explicit reload and keeps the draft recoverable', async () => {
    const sessionId = 'mock-reload-queued-save';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const responseA = { LISTENING: [{ exerciseId: 'l1', answer: 'A' }], READING: [], WRITING: [], SPEAKING: [] };
    const responseA1 = { LISTENING: [{ exerciseId: 'l1', answer: 'A1' }], READING: [], WRITING: [], SPEAKING: [] };
    const responseB = { LISTENING: [{ exerciseId: 'l1', answer: 'B' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'remote' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof responseA) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const delayedPut = deferred<Response>();
    let getCount = 0;
    let putCount = 0;
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return putCount++ === 0
          ? delayedPut.promise
          : Promise.resolve(new Response(JSON.stringify(snapshot(13, remote)), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify(getCount++ === 0 ? snapshot(10, responseA) : snapshot(12, remote)), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadMockSession(sessionId);
    const firstSave = useAppStore.getState().saveMockResponses(sessionId, responseA1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const queuedSave = useAppStore.getState().saveMockResponses(sessionId, responseB);
    const submission = useAppStore.getState().submitMockSession(sessionId, responseB);
    const reload = useAppStore.getState().loadMockSession(sessionId, true);
    delayedPut.resolve(new Response(JSON.stringify(snapshot(11, responseA1)), { status: 200 }));
    await reload;

    await expect(firstSave).rejects.toMatchObject({ code: 'MOCK_SAVE_SUPERSEDED' });
    await expect(queuedSave).rejects.toMatchObject({ code: 'MOCK_SAVE_SUPERSEDED' });
    await expect(submission).rejects.toMatchObject({ code: 'MOCK_SAVE_SUPERSEDED' });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 12, response: remote });
    expect(useAppStore.getState().mockPendingResponses)
      .toContainEqual(expect.objectContaining({ sessionId, response: responseB }));
    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value)))
      .toContainEqual(expect.objectContaining({ sessionId, response: responseB }));
  });

  it('keeps autosave started by timer during explicit reload recoverable', async () => {
    const sessionId = 'mock-reload-timer-save';
    const localStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage: memoryStorage() });
    const original = { LISTENING: [{ exerciseId: 'l1', answer: 'saved' }], READING: [], WRITING: [], SPEAKING: [] };
    const local = { LISTENING: [{ exerciseId: 'l1', answer: 'old local answer' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'new server answer' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof original) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const delayedReload = deferred<Response>();
    let getCount = 0;
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') return Promise.resolve(new Response(JSON.stringify(snapshot(8, local)), { status: 200 }));
      return getCount++ === 0
        ? Promise.resolve(new Response(JSON.stringify(snapshot(4, original)), { status: 200 }))
        : delayedReload.promise;
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadMockSession(sessionId);
    const reload = useAppStore.getState().loadMockSession(sessionId, true);
    const saveFromTimer = new Promise<{ save: Promise<unknown> }>((resolve) => {
      setTimeout(() => resolve({ save: useAppStore.getState().saveMockResponses(sessionId, local) }), 0);
    });
    const { save } = await saveFromTimer;

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
    delayedReload.resolve(new Response(JSON.stringify(snapshot(7, remote)), { status: 200 }));
    await reload;
    await expect(save).rejects.toMatchObject({ code: 'MOCK_SAVE_SUPERSEDED' });

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 7, response: remote });
    expect(useAppStore.getState().mockPendingResponses).toContainEqual(expect.objectContaining({ sessionId, response: local }));
    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value)))
      .toContainEqual(expect.objectContaining({ sessionId, response: local }));
  });

  it('keeps an explicit reload ahead of a background refresh for the same Mock session', async () => {
    const sessionId = 'mock-explicit-refresh-priority';
    const oldResponse = { LISTENING: [{ exerciseId: 'l1', answer: 'old' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'remote' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof oldResponse) => ({
      id: sessionId, revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const forcedRefresh = deferred<Response>();
    let getCount = 0;
    const fetchMock = vi.fn(() => {
      if (getCount++ === 0) return Promise.resolve(new Response(JSON.stringify(snapshot(10, oldResponse)), { status: 200 }));
      if (getCount === 2) return forcedRefresh.promise;
      return Promise.resolve(new Response(JSON.stringify(snapshot(10, oldResponse)), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadMockSession(sessionId);
    const forcedLoad = useAppStore.getState().loadMockSession(sessionId, true);
    const backgroundLoad = useAppStore.getState().loadMockSession(sessionId);
    forcedRefresh.resolve(new Response(JSON.stringify(snapshot(12, remote)), { status: 200 }));
    const [forcedResult] = await Promise.all([forcedLoad, backgroundLoad]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(forcedResult).toMatchObject({ revision: 12, response: remote });
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 12, response: remote });
    expect(useAppStore.getState().mockSessionLoading).toBe(false);
  });

  it('advances expectedRevision across queued autosaves and submit', async () => {
    const response = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number) => ({
      id: 'mock-queue-fixture', revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    let revision = 4;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      void _input;
      void _init;
      revision += 1;
      return new Response(JSON.stringify(snapshot(revision)), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(4) });

    await Promise.all([
      useAppStore.getState().saveMockResponses('mock-queue-fixture', response),
      useAppStore.getState().saveMockResponses('mock-queue-fixture', response),
    ]);
    await useAppStore.getState().submitMockSession('mock-queue-fixture', response);

    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).expectedRevision)).toEqual([4, 5, 6]);
    expect(useAppStore.getState().mockSession).toMatchObject({ revision: 7 });
  });

  it('keeps local answers and revision through background refresh until explicit reload', async () => {
    const response = { LISTENING: [{ exerciseId: 'l1', answer: 'tab answer' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number) => ({
      id: 'mock-refresh-fixture', revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] },
      response: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, result: null,
    });
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => { void _input; void _init; return Promise.resolve(new Response('{}', { status: 200 })); })
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(4)), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(9)), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'MOCK_STALE_REVISION', message: 'Stale Mock session.' } }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(9)), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(10)), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadMockSession('mock-refresh-fixture');
    await useAppStore.getState().loadMockSession('mock-refresh-fixture');
    await expect(useAppStore.getState().saveMockResponses('mock-refresh-fixture', response)).rejects.toMatchObject({ code: 'MOCK_STALE_REVISION' });
    expect(response.LISTENING[0]?.answer).toBe('tab answer');
    expect(useAppStore.getState().mockSessionError).toContain('vẫn được giữ');
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body)).expectedRevision).toBe(4);

    await useAppStore.getState().loadMockSession('mock-refresh-fixture', true);
    await useAppStore.getState().saveMockResponses('mock-refresh-fixture', response);

    expect(JSON.parse(String(fetchMock.mock.calls[4]?.[1]?.body)).expectedRevision).toBe(9);
  });

  it('keeps the latest queued response recoverable while pagehide save waits behind the current revision', async () => {
    const values = memoryStorage();
    vi.stubGlobal('window', { sessionStorage: memoryStorage(), localStorage: values });
    const response1 = { LISTENING: [{ exerciseId: 'l1', answer: 'first' }], READING: [], WRITING: [], SPEAKING: [] };
    const response2 = { LISTENING: [{ exerciseId: 'l1', answer: 'second' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof response1) => ({
      id: 'mock-pagehide-queue', revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    let resolveFirst!: (value: Response) => void;
    const fetchMock = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      if (fetchMock.mock.calls.length === 1) return new Promise<Response>((resolve) => { resolveFirst = resolve; });
      const body = JSON.parse(String(init?.body));
      return Promise.resolve(new Response(JSON.stringify(snapshot(6, body.response)), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(4, response1) as never });

    const first = useAppStore.getState().saveMockResponses('mock-pagehide-queue', response1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pagehide = useAppStore.getState().saveMockResponses('mock-pagehide-queue', response2, true);
    const pending = mockPendingEntries(values).map(({ value }) => JSON.parse(value)).find((draft) => draft.order === 2);
    expect(pending).toMatchObject({ baseRevision: 4, order: 2, response: response2 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFirst(new Response(JSON.stringify(snapshot(5, response1)), { status: 200 }));
    await Promise.all([first, pagehide]);

    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).expectedRevision)).toEqual([4, 5]);
    expect(fetchMock.mock.calls[1]?.[1]?.keepalive).toBe(true);
    expect(fetchMock.mock.calls.every(([url]) => String(url).endsWith('/responses'))).toBe(true);
    expect(mockPendingEntries(values)).toHaveLength(0);
  });

  it('retains a 409 draft and exposes it only after loading the newer server snapshot', async () => {
    const values = memoryStorage();
    const sessionStorage = memoryStorage();
    vi.stubGlobal('window', { sessionStorage, localStorage: values });
    const local = { LISTENING: [{ exerciseId: 'l1', answer: 'local' }], READING: [], WRITING: [], SPEAKING: [] };
    const remote = { LISTENING: [{ exerciseId: 'l1', answer: 'remote' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number, response: typeof local) => ({
      id: 'mock-conflict-recovery', revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    sessionStorage.setItem('ieos.mock.pending.mock-conflict-recovery', JSON.stringify({ sessionId: 'mock-conflict-recovery', baseRevision: 4, order: 1, response: local }));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'MOCK_STALE_REVISION', message: 'Stale Mock session.' } }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(9, remote)), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(4, remote) as never });

    await expect(useAppStore.getState().saveMockResponses('mock-conflict-recovery', local)).rejects.toMatchObject({ code: 'MOCK_STALE_REVISION' });
    useAppStore.setState({ mockSession: null, mockPendingResponses: [] });
    await useAppStore.getState().loadMockSession('mock-conflict-recovery', true);

    expect(useAppStore.getState().mockPendingResponses).toHaveLength(2);
    expect(useAppStore.getState().mockPendingResponses.every((draft) => draft.baseRevision === 4 && draft.response.LISTENING[0]?.answer === 'local')).toBe(true);
    expect(useAppStore.getState().mockSession?.response).toEqual(remote);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockPendingEntries(values)).toHaveLength(2);
    expect(useAppStore.getState().mockPendingResponses.every((draft) => draft.baseRevision !== useAppStore.getState().mockSession?.revision)).toBe(true);
  });

  it('clears a request whose response was lost after server commit', async () => {
    const values = memoryStorage();
    vi.stubGlobal('window', { sessionStorage: memoryStorage(), localStorage: values });
    const response = { LISTENING: [{ exerciseId: 'l1', answer: 'committed' }], READING: [], WRITING: [], SPEAKING: [] };
    const snapshot = (revision: number) => ({
      id: 'mock-lost-response', revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    const fetchMock = vi.fn()
      .mockImplementationOnce(async (_url: RequestInfo | URL, init?: RequestInit) => {
        void init;
        throw new TypeError('response lost');
      })
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(5)), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(snapshot(6)), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ mockSession: snapshot(4) as never });

    await expect(useAppStore.getState().saveMockResponses('mock-lost-response', response)).rejects.toThrow('response lost');
    expect(mockPendingEntries(values)).toHaveLength(1);
    await useAppStore.getState().loadMockSession('mock-lost-response');

    expect(mockPendingEntries(values)).toHaveLength(0);
    expect(useAppStore.getState().mockPendingResponses).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await useAppStore.getState().saveMockResponses('mock-lost-response', response);
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body)).expectedRevision).toBe(5);
  });

  it('reports an unprotected latest draft when local storage is unavailable', async () => {
    const storage = { get length() { return 0; }, clear: () => undefined, key: () => null, getItem: () => null, setItem: () => { throw new DOMException('quota', 'QuotaExceededError'); }, removeItem: () => undefined } as Storage;
    vi.stubGlobal('window', { sessionStorage: memoryStorage(), localStorage: storage });
    const response = { LISTENING: [{ exerciseId: 'l1', answer: 'latest' }], READING: [], WRITING: [], SPEAKING: [] };
    useAppStore.setState({ mockSession: { id: 'mock-storage-failure', revision: 4 } as never });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    await expect(useAppStore.getState().saveMockResponses('mock-storage-failure', response)).rejects.toThrow('offline');

    expect(useAppStore.getState().mockSessionError).toContain('chưa được bảo vệ');
  });

  it('recovers transcript changes and supports explicit discard', async () => {
    const values = memoryStorage();
    vi.stubGlobal('window', { sessionStorage: values, localStorage: memoryStorage() });
    const response = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [{ exerciseId: 's1', answer: 'edited transcript', transcript: 'edited transcript', part: 'PART_1' as const }] };
    const snapshot = {
      id: 'mock-transcript-recovery', revision: 7, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, result: null,
    };
    values.setItem('ieos.mock.pending.mock-transcript-recovery', JSON.stringify({ sessionId: snapshot.id, baseRevision: 7, order: 3, response }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(snapshot), { status: 200 })));

    await useAppStore.getState().loadMockSession(snapshot.id);
    const draft = useAppStore.getState().mockPendingResponses[0]!;
    expect(draft.response.SPEAKING[0]?.transcript).toBe('edited transcript');
    useAppStore.getState().discardMockRecovery(draft);

    expect(mockPendingEntries(values)).toHaveLength(0);
    expect(useAppStore.getState().mockPendingResponses).toHaveLength(0);
  });
});

describe('Plan-linked Practice', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ practiceExercise: null, practiceExercises: [], practiceError: null, practiceLoading: false });
  });

  it('filters allocated exercises on load and reload', async () => {
    const bank = [
      { id: 'exercise-1', skill: 'WRITING', title: 'Allocated' },
      { id: 'exercise-2', skill: 'WRITING', title: 'Other' },
    ];
    const fetchMock = vi.fn().mockImplementation(() => new Response(JSON.stringify({ exercises: bank }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadPracticeExercises('WRITING', ['exercise-1']);
    expect(useAppStore.getState().practiceExercises.map((exercise) => exercise.id)).toEqual(['exercise-1']);
    await useAppStore.getState().loadPracticeExercises('WRITING', ['exercise-1']);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(useAppStore.getState().practiceExercises.map((exercise) => exercise.id)).toEqual(['exercise-1']);
  });

  it('ignores a late unrestricted list response after an allocated load', async () => {
    const bankRequest = deferred<Response>();
    const planRequest = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => bankRequest.promise)
      .mockImplementationOnce(() => planRequest.promise));

    const bankLoad = useAppStore.getState().loadPracticeExercises('READING');
    const planLoad = useAppStore.getState().loadPracticeExercises('READING', ['allocated']);
    planRequest.resolve(new Response(JSON.stringify({ exercises: [{ id: 'allocated' }] }), { status: 200 }));
    await planLoad;
    bankRequest.resolve(new Response(JSON.stringify({ exercises: [{ id: 'unallocated' }, { id: 'allocated' }] }), { status: 200 }));
    await bankLoad;

    expect(useAppStore.getState().practiceExercises.map((exercise) => exercise.id)).toEqual(['allocated']);
    expect(useAppStore.getState().practiceExercise?.id).toBe('allocated');
  });

  it('ignores a stale list request error after a newer request succeeds', async () => {
    const bankRequest = deferred<Response>();
    const planRequest = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => bankRequest.promise)
      .mockImplementationOnce(() => planRequest.promise));

    const bankLoad = useAppStore.getState().loadPracticeExercises('READING');
    const planLoad = useAppStore.getState().loadPracticeExercises('READING', ['allocated']);
    planRequest.resolve(new Response(JSON.stringify({ exercises: [{ id: 'allocated' }] }), { status: 200 }));
    await planLoad;
    bankRequest.reject(new Error('stale request failed'));
    await bankLoad;

    expect(useAppStore.getState().practiceExercises.map((exercise) => exercise.id)).toEqual(['allocated']);
    expect(useAppStore.getState().practiceError).toBeNull();
    expect(useAppStore.getState().practiceLoading).toBe(false);
  });

  it('fails closed when Plan task has no allocated exercises', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    useAppStore.setState({ practiceExercise: { id: 'stale-exercise' } as never, practiceExercises: [{ id: 'stale-exercise' } as never] });

    await useAppStore.getState().loadPracticeExercises('WRITING', []);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(useAppStore.getState().practiceExercises).toEqual([]);
    expect(useAppStore.getState().practiceExercise).toBeNull();
    expect(useAppStore.getState().practiceError).toBeTruthy();
  });

  it('routes Writing task exercise IDs to independent Practice with Plan session', async () => {
    const app = await import('./App') as typeof import('./App') & { planTaskPath?: (task: PlanWorkspaceTask, sessionId: string) => string };
    expect(app.planTaskPath).toBeTypeOf('function');

    const path = app.planTaskPath?.({ id: 'writing-task', kind: 'EXERCISE', skill: 'WRITING', title: 'Writing', minutes: 30, accuracy: null, status: 'IN_PROGRESS', exerciseIds: ['writing-exercise-1', 'writing-exercise-2'] }, 'plan-writing-session');
    const params = new URLSearchParams(path?.split('?')[1]);
    expect(params.get('skill')).toBe('WRITING');
    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-writing-session');
    expect(params.getAll('exerciseId')).toEqual(['writing-exercise-1', 'writing-exercise-2']);
  });

  it('routes roadmap Lesson task exercise IDs through LessonPage query', async () => {
    const app = await import('./App') as typeof import('./App') & { planTaskPath?: (task: PlanWorkspaceTask, sessionId: string) => string };
    expect(app.planTaskPath).toBeTypeOf('function');

    const path = app.planTaskPath?.({ id: 'lesson-task', kind: 'LESSON', lessonId: 'roadmap-s1-reading', skill: 'READING', title: 'Lesson', minutes: 30, accuracy: null, status: 'IN_PROGRESS', exerciseIds: ['exercise-1', 'exercise-2'] }, 'plan-session');
    const params = new URLSearchParams(path?.split('?')[1] ?? '');

    expect(path?.split('?')[0]).toBe('/lessons');
    expect(params.get('lesson')).toBe('roadmap-s1-reading');
    expect(params.get('planLessonId')).toBe('roadmap-s1-reading');
    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual(['exercise-1', 'exercise-2']);
  });

  it('routes derived Lesson allocations to linked Practice with allocated IDs', async () => {
    const app = await import('./App') as typeof import('./App') & { planTaskPath?: (task: PlanWorkspaceTask, sessionId: string) => string };
    expect(app.planTaskPath).toBeTypeOf('function');

    const path = app.planTaskPath?.({ id: 'lesson-task', kind: 'LESSON', lessonId: 'edmicro-unit10-conditionals-zero-first-order', skill: 'GRAMMAR', title: 'Lesson', minutes: 30, accuracy: null, status: 'IN_PROGRESS', exerciseIds: ['exercise-1', 'exercise-2'] }, 'plan-session');
    const params = new URLSearchParams(path?.split('?')[1] ?? '');

    expect(path?.split('?')[0]).toBe('/practice');
    expect(params.get('skill')).toBe('GRAMMAR');
    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual(['exercise-1', 'exercise-2']);
  });

  it('keeps Lesson allocations without IDs linked to an empty Practice allocation', async () => {
    const app = await import('./App') as typeof import('./App') & { planTaskPath?: (task: PlanWorkspaceTask, sessionId: string) => string };
    expect(app.planTaskPath).toBeTypeOf('function');

    const path = app.planTaskPath?.({ id: 'lesson-task', kind: 'LESSON', lessonId: 'edmicro-unit10-conditionals-zero-first-order', skill: 'GRAMMAR', title: 'Lesson', minutes: 30, accuracy: null, status: 'IN_PROGRESS', exerciseIds: [] }, 'plan-session');
    const params = new URLSearchParams(path?.split('?')[1] ?? '');

    expect(path?.split('?')[0]).toBe('/practice');
    expect(params.get('skill')).toBe('GRAMMAR');
    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual([]);
  });

  it('drops Plan context when opening an unrelated prerequisite lesson', async () => {
    const lessonPage = await import('./LessonPage') as typeof import('./LessonPage') & {
      lessonParamsFor?: (params: URLSearchParams, lessonId: string, stage: number) => URLSearchParams;
    };
    expect(lessonPage.lessonParamsFor).toBeTypeOf('function');

    const planParams = new URLSearchParams('stage=1&lesson=lesson-one&planLessonId=lesson-one&sessionId=plan-session&exerciseId=exercise-1&filter=kept');
    const reopened = lessonPage.lessonParamsFor?.(planParams, 'lesson-one', 1);
    expect(reopened?.get('sessionId')).toBe('plan-session');
    expect(reopened?.getAll('exerciseId')).toEqual(['exercise-1']);

    const params = lessonPage.lessonParamsFor?.(planParams, 'prerequisite', 2);

    expect(params?.get('lesson')).toBe('prerequisite');
    expect(params?.get('stage')).toBe('2');
    expect(params?.get('planLessonId')).toBeNull();
    expect(params?.get('sessionId')).toBeNull();
    expect(params?.getAll('exerciseId')).toEqual([]);
    expect(params?.get('filter')).toBe('kept');
  });

  it('carries Lesson Plan session and allocated IDs to independent Practice checkpoint', async () => {
    const lessonPage = await import('./LessonPage') as typeof import('./LessonPage') & { lessonCheckpointPath?: (skill: 'READING', params: URLSearchParams) => string };
    expect(lessonPage.lessonCheckpointPath).toBeTypeOf('function');

    const path = lessonPage.lessonCheckpointPath?.('READING', new URLSearchParams('lesson=lesson-one&planLessonId=lesson-one&sessionId=plan-session&exerciseId=exercise-1&exerciseId=exercise-2'));
    const params = new URLSearchParams(path?.split('?')[1] ?? '');

    expect(path?.split('?')[0]).toBe('/practice');
    expect(params.get('skill')).toBe('READING');
    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual(['exercise-1', 'exercise-2']);

    const otherLessonPath = lessonPage.lessonCheckpointPath?.('READING', new URLSearchParams('lesson=prerequisite&planLessonId=lesson-one&sessionId=plan-session&exerciseId=exercise-1'));
    const otherLessonParams = new URLSearchParams(otherLessonPath?.split('?')[1] ?? '');
    expect(otherLessonParams.has('sessionId')).toBe(false);
    expect(otherLessonParams.getAll('exerciseId')).toEqual([]);
  });

  it('uses Plan session only for an allocated exercise in the designated Lesson quiz', async () => {
    const lessonPage = await import('./LessonPage') as typeof import('./LessonPage') & {
      lessonPracticeAnswerInput?: (lessonId: string, exerciseId: string, answer: string, params: URLSearchParams) => { answer: string; sessionId?: string };
    };
    expect(lessonPage.lessonPracticeAnswerInput).toBeTypeOf('function');

    const params = new URLSearchParams('lesson=lesson-one&planLessonId=lesson-one&sessionId=plan-session&exerciseId=allocated');
    expect(lessonPage.lessonPracticeAnswerInput?.('lesson-one', 'allocated', 'Answer', params)).toEqual({ answer: 'Answer', sessionId: 'plan-session' });
    expect(lessonPage.lessonPracticeAnswerInput?.('lesson-one', 'other', 'Answer', params)).toEqual({ answer: 'Answer' });
    expect(lessonPage.lessonPracticeAnswerInput?.('prerequisite', 'allocated', 'Answer', params)).toEqual({ answer: 'Answer' });
  });

  it('fails closed for a Plan checkpoint without allocated IDs', async () => {
    const lessonPage = await import('./LessonPage') as typeof import('./LessonPage') & { lessonCheckpointPath?: (skill: 'READING', params: URLSearchParams) => string };
    expect(lessonPage.lessonCheckpointPath).toBeTypeOf('function');

    const path = lessonPage.lessonCheckpointPath?.('READING', new URLSearchParams('lesson=lesson-one&planLessonId=lesson-one&sessionId=plan-session'));
    const params = new URLSearchParams(path?.split('?')[1] ?? '');

    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual([]);
  });

  it('uses refreshed Plan task IDs before Start navigation and falls back if task is absent', async () => {
    const app = await import('./App') as typeof import('./App') & {
      planTaskPathAfterStart?: (task: PlanWorkspaceTask, tasks: PlanWorkspaceTask[], sessionId: string) => string;
    };
    expect(app.planTaskPathAfterStart).toBeTypeOf('function');
    const original = { id: 'writing-task', kind: 'EXERCISE', skill: 'WRITING', title: 'Writing', minutes: 30, accuracy: null, status: 'IN_PROGRESS', exerciseIds: [] } satisfies PlanWorkspaceTask;
    const refreshed = { ...original, exerciseIds: ['assigned-1', 'assigned-2'] };
    const other = { ...original, id: 'other-task', exerciseIds: ['other-exercise'] };

    const path = app.planTaskPathAfterStart?.(original, [other, refreshed], 'plan-session');
    const params = new URLSearchParams(path?.split('?')[1] ?? '');
    expect(params.get('mode')).toBe('independent');
    expect(params.get('sessionId')).toBe('plan-session');
    expect(params.getAll('exerciseId')).toEqual(['assigned-1', 'assigned-2']);

    const fallbackPath = app.planTaskPathAfterStart?.(original, [], 'plan-session');
    expect(new URLSearchParams(fallbackPath?.split('?')[1] ?? '').getAll('exerciseId')).toEqual([]);
  });

  it('keeps allocation exercise IDs in fallback plan tasks', async () => {
    const app = await import('./App') as typeof import('./App') & { planTasksFromAllocations?: (allocations: Array<{ skill: 'WRITING'; minutes: number; priority: number; objective: string; reason: string; taskId: string; exercises: Array<{ id: string }> }>) => PlanWorkspaceTask[] };
    expect(app.planTasksFromAllocations).toBeTypeOf('function');

    const tasks = app.planTasksFromAllocations?.([{ skill: 'WRITING', minutes: 30, priority: 1, objective: 'Writing', reason: 'Practice', taskId: 'writing-task', exercises: [{ id: 'writing-exercise-1' }, { id: 'writing-exercise-2' }] }]);

    expect(tasks?.[0]?.exerciseIds).toEqual(['writing-exercise-1', 'writing-exercise-2']);
  });

  it('keeps Writing attempts attached to Plan session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ attemptId: 'attempt-1', sessionId: 'plan-writing-session', isCorrect: true, feedback: 'Correct.' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().submitPracticeAnswer('WRITING', 'writing-exercise-1', { answer: 'Draft', sessionId: 'plan-writing-session' });

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ answer: 'Draft', sessionId: 'plan-writing-session' });
  });

  it.each([[0, '0%'], [0.5, '50%'], [1, '100%'], [null, 'Chưa có dữ liệu']] as const)(
    'formats plan accuracy %s as %s',
    async (value, expected) => {
      const app = await import('./App') as typeof import('./App') & { formatAccuracy?: (value: number | null | undefined) => string };
      expect(app.formatAccuracy).toBeTypeOf('function');
      expect(app.formatAccuracy?.(value)).toBe(expected);
    },
  );
});

describe('Writing draft autosave', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ writingSession: null, error: null });
  });

  it('sends expected revisions for autosaves', async () => {
    let revision = 0;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      void _input;
      void _init;
      revision += 1;
      return new Response(JSON.stringify({ sessionId: 'writing-session', draftNumber: 1, revision, wordCount: 3 }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const saveDraft = (useAppStore.getState() as unknown as {
      saveWritingDraft: (sessionId: string, draftNumber: number, response: string) => Promise<{ revision: number }>;
    }).saveWritingDraft;

    await saveDraft('writing-session', 1, 'A saved response.');
    await saveDraft('writing-session', 1, 'A newer response.');

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/practice/writing/sessions/writing-session/drafts/1',
      '/api/v1/practice/writing/sessions/writing-session/drafts/1',
    ]);
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).expectedRevision)).toEqual([0, 1]);
  });

  it('restores latest saved text and uses its revision for the next autosave', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: 'writing-restored', status: 'WAITING_FOR_USER', goal: 'Task 2', startedAt: null, exercise: null,
        draftNumber: 1, response: 'Restored response.', wordCount: 2, revision: 7,
        assessment: null, findings: [], feedback: '', comparison: null, assessmentReview: null,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessionId: 'writing-restored', draftNumber: 1, revision: 8, wordCount: 3 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadWritingSession();
    await useAppStore.getState().saveWritingDraft('writing-restored', 1, 'A newer response.');

    expect(useAppStore.getState().writingSession?.response).toBe('Restored response.');
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).expectedRevision).toBe(7);
  });

  it('saves reverted editor text after a delayed different autosave', async () => {
    const app = await import('./App') as typeof import('./App') & {
      reconcileWritingDraftAck?: (
        saved: { key: string; response: string | null; revision: number; wordCount: number } | null,
        pending: { key: string; response: string } | null,
        key: string,
        response: string,
      ) => { key: string; response: string | null; revision: number; wordCount: number } | null;
    };
    expect(app.reconcileWritingDraftAck).toBeTypeOf('function');

    const delayedResponse = deferred<Response>();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      const call = fetchMock.mock.calls.length;
      if (call === 1) return Promise.resolve(new Response(JSON.stringify({ sessionId: 'writing-revert', draftNumber: 1, revision: 1, wordCount: 1 }), { status: 200 }));
      if (call === 2) return delayedResponse.promise;
      return Promise.resolve(new Response(JSON.stringify({ sessionId: 'writing-revert', draftNumber: 1, revision: 3, wordCount: 1 }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().saveWritingDraft('writing-revert', 1, 'A');
    const savingB = useAppStore.getState().saveWritingDraft('writing-revert', 1, 'B');
    const key = 'writing-revert:1';
    const savedA = { key, response: 'A', revision: 1, wordCount: 1 };
    const pendingB = { key, response: 'B' };
    expect(app.reconcileWritingDraftAck!(savedA, pendingB, key, 'A')).toMatchObject({ key, response: null, revision: 1 });
    const savingRevertedA = useAppStore.getState().saveWritingDraft('writing-revert', 1, 'A');

    delayedResponse.resolve(new Response(JSON.stringify({ sessionId: 'writing-revert', draftNumber: 1, revision: 2, wordCount: 1 }), { status: 200 }));
    await Promise.all([savingB, savingRevertedA]);

    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { response: 'A', expectedRevision: 0 },
      { response: 'B', expectedRevision: 1 },
      { response: 'A', expectedRevision: 2 },
    ]);
  });
});

describe('durable Mock recovery', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('recognizes a restored saved response as unchanged', () => {
    const saved = { LISTENING: [{ exerciseId: 'l1', answer: 'saved' }], READING: [], WRITING: [], SPEAKING: [] };
    const edited = { ...saved, LISTENING: [{ exerciseId: 'l1', answer: 'edited' }] };

    expect(sameMockResponse(saved, saved)).toBe(true);
    expect(sameMockResponse(saved, edited)).toBe(false);
  });

  it('skips unchanged hydration, reschedules a revert after acknowledgement, and flushes it on pagehide', async () => {
    const store = await import('./store') as typeof import('./store') & {
      mockResponseToSave?: (current: MockResponse, saved: MockResponse, pending?: MockResponse, event?: 'local-change' | 'save-ack' | 'remote-refresh' | 'pagehide') => MockResponse | null;
    };
    expect(store.mockResponseToSave).toBeTypeOf('function');
    const responseToSave = store.mockResponseToSave!;
    const responseA: MockResponse = { LISTENING: [{ exerciseId: 'l1', answer: 'A' }], READING: [], WRITING: [], SPEAKING: [] };
    const responseB: MockResponse = { LISTENING: [{ exerciseId: 'l1', answer: 'B' }], READING: [], WRITING: [], SPEAKING: [] };

    expect(responseToSave(responseA, responseA)).toBeNull();
    expect(responseToSave(responseA, responseA, responseB)).toBeNull();
    expect(responseToSave(responseA, responseB)).toEqual(responseA);
    expect(responseToSave(responseA, responseB, responseB, 'save-ack')).toEqual(responseA);
    expect(responseToSave(responseA, responseB, undefined, 'remote-refresh')).toBeNull();
    expect(responseToSave(responseB, responseA, responseB, 'pagehide')).toBeNull();
    expect(responseToSave(responseA, responseA, responseB, 'pagehide')).toEqual(responseA);
  });

  it('reconciles a save acknowledgement only when response has no newer local edit', async () => {
    const store = await import('./store') as typeof import('./store') & {
      mockResponseAfterAcknowledgement?: (current: MockResponse, submitted: MockResponse, saved: MockResponse) => MockResponse | null;
    };
    expect(store.mockResponseAfterAcknowledgement).toBeTypeOf('function');
    const submitted: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [{ exerciseId: 's1', transcript: 'submitted' }] };
    const merged: MockResponse = { ...submitted, SPEAKING: [...submitted.SPEAKING, { exerciseId: 's2', transcript: 'saved on server' }] };
    const newer: MockResponse = { ...submitted, SPEAKING: [{ exerciseId: 's1', transcript: 'newer edit' }] };

    expect(store.mockResponseAfterAcknowledgement!(submitted, submitted, merged)).toEqual(merged);
    expect(store.mockResponseAfterAcknowledgement!(newer, submitted, merged)).toBeNull();
  });

  it('treats recordingRef-only changes as saved-state changes while keeping local comparison sanitized', async () => {
    const store = await import('./store') as typeof import('./store') & {
      sameSavedMockResponse?: (left: MockResponse, right: MockResponse) => boolean;
      mockResponseToSave?: (current: MockResponse, saved: MockResponse) => MockResponse | null;
    };
    expect(store.sameSavedMockResponse).toBeTypeOf('function');
    expect(store.mockResponseToSave).toBeTypeOf('function');
    const responseWithoutRecording: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [{ exerciseId: 's1', transcript: 'same transcript' }] };
    const responseWithRecording: MockResponse = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [{ exerciseId: 's1', transcript: 'same transcript', recordingRef: '/api/v1/mock/recordings/r1' }] };

    expect(sameMockResponse(responseWithRecording, responseWithoutRecording)).toBe(true);
    expect(store.sameSavedMockResponse!(responseWithRecording, responseWithoutRecording)).toBe(false);
    expect(shouldReplaceSavedMockResponse(responseWithoutRecording, responseWithRecording)).toBe(true);
    expect(store.mockResponseToSave!(responseWithRecording, responseWithoutRecording)).toEqual(responseWithRecording);
  });

  it('restores saved recording references only for unchanged Speaking answers', async () => {
    const store = await import('./store') as typeof import('./store') & {
      preserveSavedMockRecordingRefs?: (draft: MockResponse, saved: MockResponse) => MockResponse;
    };
    expect(store.preserveSavedMockRecordingRefs).toBeTypeOf('function');
    const saved: MockResponse = {
      LISTENING: [], READING: [], WRITING: [],
      SPEAKING: [
        { exerciseId: 's1', transcript: 'unchanged', recordingRef: '/recordings/s1' },
        { exerciseId: 's2', transcript: 'saved text', recordingRef: '/recordings/s2' },
        { exerciseId: 's3', transcript: 'same text', answer: 'saved answer', recordingRef: '/recordings/s3' },
        { exerciseId: 's4', transcript: 'shared text', recordingRef: '/recordings/s4' },
      ],
    };
    const draft: MockResponse = {
      LISTENING: [], READING: [], WRITING: [],
      SPEAKING: [
        { exerciseId: 's1', transcript: 'unchanged' },
        { exerciseId: 's2', transcript: 'edited text' },
        { exerciseId: 's3', transcript: 'same text', answer: 'edited answer' },
        { exerciseId: 'other', transcript: 'shared text' },
      ],
    };

    expect(store.preserveSavedMockRecordingRefs!(draft, saved).SPEAKING).toEqual([
      { exerciseId: 's1', transcript: 'unchanged', recordingRef: '/recordings/s1' },
      { exerciseId: 's2', transcript: 'edited text' },
      { exerciseId: 's3', transcript: 'same text', answer: 'edited answer' },
      { exerciseId: 'other', transcript: 'shared text' },
    ]);
  });

  it('keeps tab drafts independent and lets a new tab discover both without storing snapshots or audio', async () => {
    const localStorage = memoryStorage();
    const sessionOne = memoryStorage();
    const sessionTwo = memoryStorage();
    const response = (answer: string) => ({
      LISTENING: [{ exerciseId: 'l1', answer, recordingRef: 'blob:private-audio' }],
      READING: [], WRITING: [], SPEAKING: [],
    });
    const snapshot = (savedResponse: ReturnType<typeof response>) => ({
      id: 'mock-tabs', revision: 4, status: 'ACTIVE' as const, options: { apiKey: 'api-key-sentinel' },
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [{ answerKey: 'answer-key-sentinel' }], READING: [], WRITING: [], SPEAKING: [] },
      response: savedResponse, result: null,
    });

    vi.stubGlobal('window', { localStorage, sessionStorage: sessionOne });
    const tabOne = await freshStore();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    tabOne.useAppStore.setState({ mockSession: snapshot(response('tab one')) as never });
    await expect(tabOne.useAppStore.getState().saveMockResponses('mock-tabs', response('tab one'))).rejects.toThrow('offline');

    vi.stubGlobal('window', { localStorage, sessionStorage: sessionTwo });
    const tabTwo = await freshStore();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(snapshot(response('server'))), { status: 200 })));
    await tabTwo.useAppStore.getState().loadMockSession('mock-tabs');
    expect((tabTwo.useAppStore.getState() as unknown as { mockPendingResponses: unknown[] }).mockPendingResponses).toHaveLength(1);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    tabTwo.useAppStore.setState({ mockSession: snapshot(response('tab two')) as never });
    await expect(tabTwo.useAppStore.getState().saveMockResponses('mock-tabs', response('tab two'))).rejects.toThrow('offline');

    const records = mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value));
    expect(records).toHaveLength(2);
    expect(new Set(records.map((record) => record.tabId)).size).toBe(2);
    expect(records.every((record) => Object.keys(record).sort().join(',') === 'baseRevision,order,response,sessionId,tabId')).toBe(true);
    expect(JSON.stringify(records)).not.toMatch(/api-key-sentinel|answer-key-sentinel|private-audio|recordingRef|audioBlob/);
    expect(records.map((record) => record.response.LISTENING[0])).toEqual([
      { exerciseId: 'l1', answer: 'tab one' },
      { exerciseId: 'l1', answer: 'tab two' },
    ]);
  });

  it('removes only the exact acknowledged tab draft', async () => {
    const localStorage = memoryStorage();
    const sessionOne = memoryStorage();
    const sessionTwo = memoryStorage();
    const empty = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const responseOne = { ...empty, LISTENING: [{ exerciseId: 'l1', answer: 'acknowledged' }] };
    const responseTwo = { ...empty, LISTENING: [{ exerciseId: 'l1', answer: 'other tab' }] };
    const snapshot = (revision: number, response: typeof responseOne) => ({
      id: 'mock-ack', revision, status: 'ACTIVE' as const, options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response, result: null,
    });
    vi.stubGlobal('window', { localStorage, sessionStorage: sessionOne });
    const tabOne = await freshStore();
    let resolveFirst!: (response: Response) => void;
    let markFirstStarted!: () => void;
    const firstStarted = new Promise<void>((resolve) => { markFirstStarted = resolve; });
    const firstFetch = vi.fn(() => new Promise<Response>((resolve) => { resolveFirst = resolve; markFirstStarted(); }));
    vi.stubGlobal('fetch', firstFetch);
    tabOne.useAppStore.setState({ mockSession: snapshot(4, empty) as never });
    const firstSave = tabOne.useAppStore.getState().saveMockResponses('mock-ack', responseOne);
    await firstStarted;

    vi.stubGlobal('window', { localStorage, sessionStorage: sessionTwo });
    const tabTwo = await freshStore();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    tabTwo.useAppStore.setState({ mockSession: snapshot(4, empty) as never });
    await expect(tabTwo.useAppStore.getState().saveMockResponses('mock-ack', responseTwo)).rejects.toThrow('offline');
    expect(mockPendingEntries(localStorage)).toHaveLength(2);

    vi.stubGlobal('window', { localStorage, sessionStorage: sessionOne });
    resolveFirst(new Response(JSON.stringify(snapshot(5, responseOne)), { status: 200 }));
    await firstSave;

    const remaining = mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value));
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ sessionId: 'mock-ack', tabId: sessionTwo.getItem('ieos.mock.tabId'), order: 1, baseRevision: 4 });
    expect(remaining[0].response.LISTENING[0]?.answer).toBe('other tab');
  });

  it('clears an older tab draft acknowledged by the loaded server response', async () => {
    const sessionId = 'mock-cross-tab-ack';
    const localStorage = memoryStorage();
    const sessionStorage = memoryStorage({ 'ieos.mock.tabId': 'new-tab' });
    const empty = { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] };
    const committed = { ...empty, LISTENING: [{ exerciseId: 'l1', answer: 'committed' }] };
    const otherResponse = { ...empty, LISTENING: [{ exerciseId: 'l1', answer: 'other' }] };
    const drafts = [
      { sessionId, tabId: 'old-tab', baseRevision: 5, order: 1, response: committed },
      { sessionId, tabId: 'new-tab', baseRevision: 5, order: 2, response: otherResponse },
    ];
    for (const draft of drafts) {
      localStorage.setItem(
        `ieos.mock.pending.${encodeURIComponent(sessionId)}.${draft.tabId}.${draft.order}.${draft.baseRevision}`,
        JSON.stringify(draft),
      );
    }
    vi.stubGlobal('window', { localStorage, sessionStorage });
    const tab = await freshStore();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      id: sessionId, revision: 6, status: 'ACTIVE', options: {},
      startedAt: '2026-10-31T00:00:00.000Z', expiresAt: '2026-11-01T00:00:00.000Z',
      remainingSeconds: 100, durationSeconds: 100, lastSavedAt: null,
      questions: { LISTENING: [], READING: [], WRITING: [], SPEAKING: [] }, response: committed, result: null,
    }), { status: 200 })));

    await tab.useAppStore.getState().loadMockSession(sessionId);

    expect(mockPendingEntries(localStorage).map(({ value }) => JSON.parse(value))).toEqual([drafts[1]]);
    expect(tab.useAppStore.getState().mockPendingResponses).toMatchObject([drafts[1]]);
  });

  it('reports quota and security failures as unprotected drafts without falling back to sessionStorage', async () => {
    for (const errorName of ['QuotaExceededError', 'SecurityError']) {
      const localStorage = {
        get length() { return 0; },
        clear: () => undefined,
        getItem: () => null,
        key: () => null,
        removeItem: () => undefined,
        setItem: () => { throw new DOMException(errorName, errorName); },
      } as Storage;
      const sessionStorage = memoryStorage();
      vi.stubGlobal('window', { localStorage, sessionStorage });
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
      useAppStore.setState({ mockSession: { id: `mock-${errorName}`, revision: 4 } as never });

      await expect(useAppStore.getState().saveMockResponses(`mock-${errorName}`, {
        LISTENING: [{ exerciseId: 'l1', answer: 'latest' }], READING: [], WRITING: [], SPEAKING: [],
      })).rejects.toThrow('offline');

      expect(useAppStore.getState().mockSessionError).toContain('chưa được bảo vệ');
      expect(mockPendingEntries(sessionStorage)).toHaveLength(0);
    }
  });

  it('discards only the selected recovery record', async () => {
    const localStorage = memoryStorage();
    const sessionStorage = memoryStorage();
    vi.stubGlobal('window', { localStorage, sessionStorage });
    const tab = await freshStore();
    const response = { LISTENING: [{ exerciseId: 'l1', answer: 'draft' }], READING: [], WRITING: [], SPEAKING: [] };
    const records = [
      { sessionId: 'mock-discard', tabId: 'tab-one', baseRevision: 4, order: 1, response },
      { sessionId: 'mock-discard', tabId: 'tab-two', baseRevision: 4, order: 1, response },
    ];
    for (const record of records) localStorage.setItem(`ieos.mock.pending.${encodeURIComponent(record.sessionId)}.${record.tabId}.${record.order}.${record.baseRevision}`, JSON.stringify(record));
    tab.useAppStore.setState({ mockSession: { id: 'mock-discard', revision: 4 } as never });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'mock-discard', revision: 4, status: 'ACTIVE', options: {}, startedAt: '', expiresAt: '', remainingSeconds: 1, durationSeconds: 1, lastSavedAt: null, questions: {}, response, result: null }), { status: 200 })));
    await tab.useAppStore.getState().loadMockSession('mock-discard');

    const pending = (tab.useAppStore.getState() as unknown as { mockPendingResponses: Array<Record<string, unknown>> }).mockPendingResponses;
    expect(pending).toHaveLength(2);
    expect((tab.useAppStore.getState() as unknown as { discardMockRecovery: (record: unknown) => boolean }).discardMockRecovery(pending[0])).toBe(true);
    expect(mockPendingEntries(localStorage)).toHaveLength(1);
    expect((tab.useAppStore.getState() as unknown as { mockPendingResponses: unknown[] }).mockPendingResponses).toHaveLength(1);
  });
});

describe('Writing editor protection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAppStore.setState({ writingSession: null, writingPending: false, error: null });
  });

  it('coalesces concurrent Writing recovery requests and clears pending after completion', async () => {
    const response = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValueOnce(response.promise);
    vi.stubGlobal('fetch', fetchMock);

    const first = useAppStore.getState().loadWritingSession();
    const second = useAppStore.getState().loadWritingSession();
    expect(second).toBe(first);
    expect(useAppStore.getState().writingPending).toBe(true);
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    response.resolve(new Response('null', { status: 200 }));
    await Promise.all([first, second]);
    expect(useAppStore.getState().writingPending).toBe(false);
  });

  it('cleans up a synchronous fetch failure so Writing recovery can retry', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => { throw new Error('Synchronous fetch failure'); })
      .mockResolvedValueOnce(new Response('null', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await useAppStore.getState().loadWritingSession();
    expect(useAppStore.getState().error).toBe('Synchronous fetch failure');
    expect(useAppStore.getState().writingPending).toBe(false);

    const retry = useAppStore.getState().loadWritingSession();
    expect(useAppStore.getState().writingPending).toBe(true);
    await retry;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(useAppStore.getState().writingPending).toBe(false);
  });

  it('toggles writingPending during initial recovery and blocks startWriting from clearing a recovering draft', async () => {
    const recovery = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValueOnce(recovery.promise);
    vi.stubGlobal('fetch', fetchMock);

    const loading = useAppStore.getState().loadWritingSession();
    expect(useAppStore.getState().writingPending).toBe(true);
    useAppStore.getState().clearWritingSession();
    const starting = useAppStore.getState().startWriting();

    recovery.resolve(new Response(JSON.stringify({
      id: 'recovered-session',
      status: 'COMPLETED',
      goal: 'Task 2',
      startedAt: null,
      exercise: null,
      draftNumber: 2,
      response: 'Preserved draft 2 text.',
      wordCount: 4,
      revision: 3,
      assessment: null,
      findings: [],
      feedback: '',
      comparison: null,
      assessmentReview: null,
    }), { status: 200 }));

    const [started] = await Promise.all([loading, starting]).then(([, s]) => [s]);
    expect(started).toEqual({ id: 'recovered-session' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().writingPending).toBe(false);
    expect(useAppStore.getState().writingSession).toMatchObject({
      id: 'recovered-session',
      draftNumber: 2,
      response: 'Preserved draft 2 text.',
      revision: 3,
      assessment: null,
      feedback: '',
    });
  });

  it('toggles writingPending during start, autosave, and submission after save acknowledgement', async () => {
    const startDef = deferred<Response>();
    const saveDef = deferred<Response>();
    const submitDef = deferred<Response>();
    const fetchMock = vi.fn()
      .mockReturnValueOnce(startDef.promise)
      .mockReturnValueOnce(saveDef.promise)
      .mockReturnValueOnce(submitDef.promise)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: 'session-1', status: 'COMPLETED', goal: 'Task 2', startedAt: null, exercise: null,
        draftNumber: 1, response: 'Essay text', wordCount: 2, revision: 1,
        assessment: { overallBand: 7 }, findings: [], feedback: 'Good', comparison: null, assessmentReview: null,
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const starting = useAppStore.getState().startWriting();
    expect(useAppStore.getState().writingPending).toBe(true);
    startDef.resolve(new Response(JSON.stringify({ id: 'session-1' }), { status: 200 }));
    await starting;
    expect(useAppStore.getState().writingPending).toBe(false);

    const saving = useAppStore.getState().saveWritingDraft('session-1', 1, 'Essay text');
    await new Promise(resolve => setTimeout(resolve, 10)); // Allow microtasks to process
    const submitting = useAppStore.getState().submitWriting('session-1', 'Essay text', 1);
    expect(useAppStore.getState().writingPending).toBe(true);
    // Fetch count: 1 (start) + 1 (save) = 2.
    expect(fetchMock).toHaveBeenCalledTimes(2);

    saveDef.resolve(new Response(JSON.stringify({ sessionId: 'session-1', draftNumber: 1, revision: 1, wordCount: 2 }), { status: 200 }));
    await saving;
    expect(useAppStore.getState().writingPending).toBe(true);

    submitDef.resolve(new Response(JSON.stringify({ sessionId: 'session-1', wordCount: 2, assessment: { overallBand: 7 }, findings: [], feedback: 'Good', comparison: null, planId: 'p1' }), { status: 200 }));
    await submitting;
    expect(useAppStore.getState().writingPending).toBe(false);
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toEqual({
      response: 'Essay text',
      draftNumber: 1,
      expectedRevision: 1,
    });
  });

  it('blocks submission on revision conflict or failed autosave and preserves saved draft on provider failure for retry', async () => {
    useAppStore.setState({
      writingSession: {
        id: 'session-conflict', status: 'WAITING_FOR_USER', goal: 'Task 2', startedAt: null, exercise: null,
        draftNumber: 1, response: 'Saved draft text.', wordCount: 3, revision: 2,
        assessment: null, findings: [], feedback: '', comparison: null, assessmentReview: null,
      },
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'WRITING_DRAFT_STALE_REVISION', message: 'Stale revision' } }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessionId: 'session-conflict', draftNumber: 1, revision: 3, wordCount: 3 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'PROVIDER_FAILED', message: 'Provider failed' } }), { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessionId: 'session-conflict', wordCount: 3, assessment: { overallBand: 6.5 }, findings: [], feedback: 'Recovered', comparison: null, planId: 'p1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: 'session-conflict', status: 'COMPLETED', goal: 'Task 2', startedAt: null, exercise: null,
        draftNumber: 1, response: 'Saved draft text.', wordCount: 3, revision: 3,
        assessment: { overallBand: 6.5 }, findings: [], feedback: 'Recovered', comparison: null, assessmentReview: null,
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const conflictingSave = useAppStore.getState().saveWritingDraft('session-conflict', 1, 'Saved draft text.');
    await expect(useAppStore.getState().submitWriting('session-conflict', 'Saved draft text.', 1)).rejects.toThrow('Stale revision');
    await expect(conflictingSave).rejects.toThrow('Stale revision');
    expect(useAppStore.getState().writingSession?.response).toBe('Saved draft text.');
    // The previous failed submission leaves writingPending at false because it's caught in the finally block
    expect(useAppStore.getState().writingPending).toBe(false);

    await useAppStore.getState().saveWritingDraft('session-conflict', 1, 'Saved draft text.');
    // Provider failed, should be false after catch
    await expect(useAppStore.getState().submitWriting('session-conflict', 'Saved draft text.', 1, 3)).rejects.toThrow('Provider failed');
    expect(useAppStore.getState().writingSession?.response).toBe('Saved draft text.');
    expect(useAppStore.getState().writingPending).toBe(false);

    const retried = await useAppStore.getState().submitWriting('session-conflict', 'Saved draft text.', 1, 3);
    expect(retried.assessment).toEqual({ overallBand: 6.5 });
    expect(useAppStore.getState().writingPending).toBe(false);
  });
});
