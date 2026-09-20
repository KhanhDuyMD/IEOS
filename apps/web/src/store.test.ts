import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from './store';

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
