import { create } from 'zustand';
import type { DashboardSnapshot, DiagnosticResultSnapshot, DiagnosticStartSnapshot, ErrorPatternSnapshot, MockReadinessSnapshot, MockSessionSnapshot, PracticeAttemptSnapshot, PracticeExerciseSnapshot, ShadowingAttemptSnapshot, ShadowingClipSnapshot, TutorReply, VocabularyItemSnapshot, VocabularyReviewResult, VocabularyReviewSnapshot } from '@ielts/shared';
import { ApiRequestError, api, apiErrorMessage, optionalString, record, uploadAudio } from './store-api';
import { mockDraftProtectionError, acknowledgeMockDraft, mockDraftOrders, mockDraftProtection, mockSaveError, nextMockPendingResponse, persistMockSessionId, readMockPendingResponses, refreshMockPendingBaseRevision, removeMockPendingResponse, sameMockDraft, sameMockResponse, shouldPersistMockSession } from './store-mock-storage';
import { TutorPlanFailedError, tutorPlanRunStatuses, type ProviderView, isStudyPlanSnapshot, normalizePlanWorkspace, normalizeProgressReport, type AgentRunConsole, type AgentRunsSummary, type AppState, type DiagnosticPlanJob, type DueQueueItem, type MockAnalytics, type PracticeResult, type ProgressSnapshot, type RemediationPlanResult, type RemediationRequest, type SpeakingEvidenceItem, type TutorJobCenter, type TutorPlanRunStatus, type WritingDraftSnapshot, type WritingExercise, type WritingSession } from './store-types';
export { ApiRequestError, api } from './store-api';
export { getPersistedMockSessionId, mockResponseAfterAcknowledgement, mockResponseToSave, preserveSavedMockRecordingRefs, sameMockResponse, sameSavedMockResponse, shouldReplaceSavedMockResponse, type MockPendingResponse } from './store-mock-storage';
export { TutorPlanFailedError, type AgentRunConsole, type AgentRunsSummary, type AgentRunStatus, type AgentRunSummary, type DueQueueItem, type LocalAssessmentReviewInput, type MockAnalytics, type PlanTaskAction, type PlanTaskStatus, type PlanWorkspaceSnapshot, type PlanWorkspaceTask, type ProgressReportSnapshot, type RemediationPlanResult, type RemediationRecommendedLesson, type RemediationRequest, type RemediationWeakSignal, type SpeakingEvidenceItem, type TutorJobCenter, type TutorPlanRunStatus, type WritingAssessmentReview } from './store-types';

function isMissingContract(error: unknown): boolean {
  return error instanceof ApiRequestError && [404, 405, 501].includes(error.status);
}
const mockSaveQueues = new Map<string, Promise<MockSessionSnapshot>>();
const mockDispatchedSaves = new Map<string, Promise<MockSessionSnapshot>>();
const mockSaveGenerations = new Map<string, number>();
const mockExplicitSessionLoads = new Map<string, Promise<MockSessionSnapshot>>();
const mockSessionRevisions = new Map<string, number>();
const writingDraftSaveQueues = new Map<string, Promise<WritingDraftSnapshot>>();
const writingDraftRevisions = new Map<string, number>();
let writingPendingCount = 0;
let writingRecoveryPromise: Promise<void> | null = null;
let practiceExerciseListRequest = 0;
let mockSessionLoadRequest = 0;
let tutorJobCenterRequestGeneration = 0;
let tutorJobCenterRequestOwner: string | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  dashboard: null,
  mockReadiness: null,
  mockReadinessLoading: false,
  mockReadinessError: null,
  mockSession: null,
  mockPendingResponses: [],
  mockSessionLoading: false,
  mockSessionError: null,
  progress: null,
  progressReport: null,
  progressReportLoading: false,
  progressReportError: null,
  agentRunConsole: null,
  agentRunConsoleLoading: false,
  agentRunConsoleError: null,
  mockAnalytics: null,
  mockAnalyticsLoading: false,
  mockAnalyticsError: null,
  planWorkspace: null,
  planWorkspaceLoading: false,
  planWorkspaceError: null,
  errors: [],
  vocabulary: [],
  vocabularyReview: null,
  vocabularyReviewLoading: false,
  vocabularyReviewError: null,
  diagnosticLatest: null,
  studyPlan: null,
  shadowingClips: [],
  shadowingClip: null,
  shadowingLoading: false,
  shadowingError: null,
  provider: null,
  writingExercise: null,
  writingSession: null,
  practiceExercise: null,
  practiceExercises: [],
  practiceLoading: false,
  practiceError: null,
  dueQueue: [],
  writingPending: false,
  contentHealth: null,
  tutorJobCenter: null,
  speakingEvidence: null,
  loading: false,
  error: null,
  loadDashboard: async () => {
    set({ loading: true, error: null });
    try {
      set({ dashboard: await api<DashboardSnapshot>('/api/v1/dashboard'), loading: false });
    } catch (error) {
      set({ loading: false, error: error instanceof Error ? error.message : 'Không tải được dữ liệu.' });
    }
  },
  loadMockReadiness: async (formId) => {
    set({ mockReadinessLoading: true, mockReadinessError: null });
    try {
      const query = formId ? '?formId=' + encodeURIComponent(formId) : '';
      set({ mockReadiness: await api<MockReadinessSnapshot>('/api/v1/mock/readiness' + query), mockReadinessLoading: false, mockReadinessError: null, error: null });
    } catch (error) {
      set({ mockReadinessLoading: false, mockReadinessError: apiErrorMessage(error, 'Không tải được readiness của Mock Test.') });
    }
  },
  prepareMockSession: async (options = {}) => {
    try {
      const session = await api<MockSessionSnapshot>('/api/v1/mock/sessions', { method: 'POST', body: JSON.stringify({ options, start: false }) });
      mockSessionLoadRequest += 1;
      mockSessionRevisions.set(session.id, session.revision);
      persistMockSessionId(session.id);
      set({ mockSession: session, mockSessionLoading: false, error: null });
      return session;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409 && error.code === 'MOCK_NOT_READY') {
        const message = 'Mock Test đang ở trạng thái DRAFT; chưa thể bắt đầu.';
        persistMockSessionId(null);
        set({ mockSession: null, error: message });
        throw new ApiRequestError(error.status, error.code, message);
      }
      throw error;
    }
  },
  startMockSession: async (sessionId) => {
    const session = await api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}/start`, { method: 'POST', body: '{}' });
    mockSessionLoadRequest += 1;
    mockSessionRevisions.set(session.id, session.revision);
    persistMockSessionId(session.id);
    set({ mockSession: session, mockSessionLoading: false, error: null });
    return session;
  },
  loadMockSession: (sessionId, refreshRevision = false) => {
    const explicitLoad = mockExplicitSessionLoads.get(sessionId);
    if (!refreshRevision && explicitLoad) return explicitLoad;
    const dispatchedSave = refreshRevision ? mockDispatchedSaves.get(sessionId) : undefined;
    if (refreshRevision) mockSaveGenerations.set(sessionId, (mockSaveGenerations.get(sessionId) ?? 0) + 1);
    const loadRequest = ++mockSessionLoadRequest;
    const request = (async () => {
      set({ mockSessionLoading: true, mockSessionError: null });
      try {
        if (dispatchedSave) await dispatchedSave.catch(() => undefined);
        const session = await api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}`);
        if (loadRequest !== mockSessionLoadRequest) return get().mockSession ?? session;
        const currentSession = get().mockSession;
        const knownRevision = Math.max(mockSessionRevisions.get(sessionId) ?? -1, currentSession?.id === sessionId ? currentSession.revision : -1);
        if (session.revision < knownRevision) {
          if (loadRequest === mockSessionLoadRequest) set({ mockSessionLoading: false });
          return get().mockSession?.id === sessionId ? get().mockSession! : session;
        }
        if (refreshRevision || !mockSessionRevisions.has(sessionId)) mockSessionRevisions.set(sessionId, session.revision);
        const stored = readMockPendingResponses(sessionId);
        const inMemory = get().mockPendingResponses.filter((draft) => draft.sessionId === sessionId && !draft.protected);
        let pending = stored === undefined ? get().mockPendingResponses.filter((draft) => draft.sessionId === sessionId) : [
          ...stored,
          ...inMemory.filter((draft) => !stored.some((item) => sameMockDraft(item, draft))),
        ];
        if (stored !== undefined) {
          for (const draft of stored) {
            if (draft.baseRevision !== null && draft.baseRevision < session.revision
              && sameMockResponse(draft.response, session.response) && acknowledgeMockDraft(draft, session.response)) {
              mockSessionRevisions.set(sessionId, session.revision);
              pending = pending.filter((item) => !sameMockDraft(item, draft));
            }
          }
        }
        for (const draft of pending) {
          const key = `${sessionId}:${draft.tabId}`;
          mockDraftOrders.set(key, Math.max(mockDraftOrders.get(key) ?? 0, draft.order));
          mockDraftProtection.set(key, { order: draft.order, protected: draft.protected });
        }
        persistMockSessionId(shouldPersistMockSession(session) ? session.id : null);
        set({ mockSession: session, mockPendingResponses: [...get().mockPendingResponses.filter((draft) => draft.sessionId !== sessionId), ...pending], mockSessionLoading: loadRequest === mockSessionLoadRequest ? false : get().mockSessionLoading, mockSessionError: null });
        return session;
      } catch (error) {
        if (loadRequest === mockSessionLoadRequest) {
          if (error instanceof ApiRequestError && (error.status === 404 || error.status === 410)) {
            persistMockSessionId(null);
            set({ mockSession: null, mockSessionLoading: false, mockSessionError: null });
          } else {
            set({ mockSessionLoading: false, mockSessionError: apiErrorMessage(error, 'Không tải được trạng thái Mock Test.') });
          }
        }
        throw error;
      }
    })();
    if (refreshRevision) {
      mockExplicitSessionLoads.set(sessionId, request);
      const clear = () => { if (mockExplicitSessionLoads.get(sessionId) === request) mockExplicitSessionLoads.delete(sessionId); };
      void request.then(clear, clear);
    }
    return request;
  },
  saveMockResponses: (sessionId, response, keepalive = false) => {
    const saved = nextMockPendingResponse(sessionId, response, mockSessionRevisions.get(sessionId) ?? get().mockSession?.revision);
    const saveGeneration = mockSaveGenerations.get(sessionId) ?? 0;
    const duringExplicitLoad = mockExplicitSessionLoads.has(sessionId);
    set((state) => ({ mockPendingResponses: [...state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, saved.draft)), saved.draft], ...(!saved.protected && state.mockSession?.id === sessionId ? { mockSessionError: mockDraftProtectionError } : {}) }));
    const previous = mockSaveQueues.get(sessionId) ?? Promise.resolve();
    const request = previous.catch(() => undefined).then(async () => {
      await mockExplicitSessionLoads.get(sessionId)?.catch(() => undefined);
      if (duringExplicitLoad || saveGeneration !== (mockSaveGenerations.get(sessionId) ?? 0)) {
        throw new ApiRequestError(409, 'MOCK_SAVE_SUPERSEDED', 'Lần tự động lưu đã bị hủy sau khi tải lại đáp án đã lưu; bản nháp vẫn được giữ để khôi phục.');
      }
      const expectedRevision = mockSessionRevisions.get(sessionId) ?? get().mockSession?.revision;
      if (expectedRevision === undefined) throw new ApiRequestError(409, 'MOCK_REVISION_MISSING', 'Reload the Mock session before saving answers.');
      const pending = refreshMockPendingBaseRevision(saved.draft, expectedRevision);
      set((state) => ({ mockPendingResponses: [...state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, saved.draft)), pending] }));
      const dispatched = api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}/responses`, {
        method: 'PUT',
        body: JSON.stringify({ response, expectedRevision }),
        keepalive,
      });
      mockDispatchedSaves.set(sessionId, request);
      try {
        const session = await dispatched;
        if (saveGeneration !== (mockSaveGenerations.get(sessionId) ?? 0)) {
          throw new ApiRequestError(409, 'MOCK_SAVE_SUPERSEDED', 'Lần tự động lưu đã bị hủy sau khi tải lại đáp án đã lưu; bản nháp vẫn được giữ để khôi phục.');
        }
        const currentSession = get().mockSession;
        const currentSessionOwner = currentSession?.id === sessionId;
        const knownRevision = Math.max(mockSessionRevisions.get(sessionId) ?? -1, currentSessionOwner ? currentSession.revision : -1);
        if (session.revision < knownRevision) throw new ApiRequestError(409, 'MOCK_STALE_REVISION', 'A newer Mock session version is already loaded.');
        mockSessionRevisions.set(sessionId, session.revision);
        const acknowledged = acknowledgeMockDraft(pending, response);
        if (currentSessionOwner) {
          persistMockSessionId(shouldPersistMockSession(session) ? session.id : null);
          set((state) => ({
            mockSession: session,
            ...(acknowledged ? { mockPendingResponses: state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, pending)), mockSessionError: null } : {}),
          }));
        } else if (acknowledged) {
          set((state) => ({ mockPendingResponses: state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, pending)) }));
        }
        return session;
      } finally {
        if (mockDispatchedSaves.get(sessionId) === request) mockDispatchedSaves.delete(sessionId);
      }
    });
    mockSaveQueues.set(sessionId, request);
    return request
      .catch((error) => {
        const message = mockSaveError(error, 'Không tự động lưu được câu trả lời.', sessionId);
        if (get().mockSession?.id === sessionId) set({ mockSessionError: message });
        throw error;
      })
      .finally(() => {
        if (mockSaveQueues.get(sessionId) === request) mockSaveQueues.delete(sessionId);
      });
  },
  submitMockSession: async (sessionId, response, keepalive = false) => {
    const submitGeneration = mockSaveGenerations.get(sessionId) ?? 0;
    const submitDuringExplicitLoad = mockExplicitSessionLoads.has(sessionId);
    const saved = nextMockPendingResponse(sessionId, response, mockSessionRevisions.get(sessionId) ?? get().mockSession?.revision);
    set((state) => ({ mockPendingResponses: [...state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, saved.draft)), saved.draft], ...(saved.protected ? {} : { mockSessionError: mockDraftProtectionError }) }));
    try {
      await mockSaveQueues.get(sessionId);
      const explicitLoad = mockExplicitSessionLoads.get(sessionId);
      if (explicitLoad) await explicitLoad;
      if (submitDuringExplicitLoad || submitGeneration !== (mockSaveGenerations.get(sessionId) ?? 0)) {
        throw new ApiRequestError(409, 'MOCK_SUBMIT_SUPERSEDED', 'Lần nộp đã bị hủy sau khi tải lại đáp án đã lưu; bản nháp vẫn được giữ để khôi phục.');
      }
      const expectedRevision = mockSessionRevisions.get(sessionId) ?? get().mockSession?.revision;
      if (expectedRevision === undefined) throw new ApiRequestError(409, 'MOCK_REVISION_MISSING', 'Reload the Mock session before submitting answers.');
      const pending = refreshMockPendingBaseRevision(saved.draft, expectedRevision);
      set((state) => ({ mockPendingResponses: [...state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, saved.draft)), pending] }));
      const session = await api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}/submit`, { method: 'POST', body: JSON.stringify({ response, expectedRevision }), keepalive });
      const currentSession = get().mockSession;
      const currentSessionOwner = currentSession?.id === sessionId;
      const knownRevision = Math.max(mockSessionRevisions.get(sessionId) ?? -1, currentSessionOwner ? currentSession.revision : -1);
      if (session.revision >= knownRevision) mockSessionRevisions.set(sessionId, session.revision);
      const acknowledged = acknowledgeMockDraft(pending, response);
      if (currentSessionOwner && session.revision >= knownRevision) {
        persistMockSessionId(shouldPersistMockSession(session) ? session.id : null);
        set((state) => ({
          mockSession: session,
          ...(acknowledged ? { mockPendingResponses: state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, pending)), mockSessionError: null } : {}),
        }));
      } else if (acknowledged) {
        set((state) => ({ mockPendingResponses: state.mockPendingResponses.filter((draft) => !sameMockDraft(draft, pending)) }));
      }
      return session;
    } catch (error) {
      const message = mockSaveError(error, 'Không nộp được Mock Test.', sessionId);
      if (get().mockSession?.id === sessionId) set({ mockSessionError: message });
      throw error;
    }
  },
  assessMockSession: async (sessionId) => {
    const session = await api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}/assess`, { method: 'POST' });
    if (get().mockSession?.id === sessionId) set({ mockSession: session });
    return session;
  },
  discardMockRecovery: (draft) => {
    const stored = readMockPendingResponses(draft.sessionId);
    if (draft.protected && (stored === undefined || (stored.some((item) => sameMockDraft(item, draft)) && !removeMockPendingResponse(draft)))) {
      set({ mockSessionError: 'Không thể xác nhận đã bỏ nháp Mock; hãy thử lại khi localStorage khả dụng.' });
      return false;
    }
    const orderKey = `${draft.sessionId}:${draft.tabId}`;
    if (mockDraftProtection.get(orderKey)?.order === draft.order) mockDraftProtection.delete(orderKey);
    set((state) => ({ mockPendingResponses: state.mockPendingResponses.filter((item) => !sameMockDraft(item, draft)), mockSessionError: null }));
    return true;
  },
  loadProgress: async () => {
    try {
      set({ progress: await api<ProgressSnapshot>('/api/v1/progress') });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được tiến độ.' });
    }
  },
  loadProgressReport: async () => {
    set({ progressReportLoading: true, progressReportError: null });
    try {
      const report = normalizeProgressReport(await api<unknown>('/api/v1/progress/report'));
      set({ progressReport: report, progressReportLoading: false, progressReportError: null });
      return report;
    } catch (error) {
      const message = isMissingContract(error)
        ? 'Backend chưa cung cấp báo cáo tiến bộ mở rộng.'
        : apiErrorMessage(error, 'Không tải được báo cáo tiến bộ mở rộng.');
      set({ progressReportLoading: false, progressReportError: message });
      return null;
    }
  },
  loadAgentRunConsole: async () => {
    set({ agentRunConsoleLoading: true, agentRunConsoleError: null });
    try {
      const [runs, aggregates] = await Promise.all([api<AgentRunConsole['runs']>('/api/v1/agent-runs?pageSize=25'), api<AgentRunConsole['aggregates']>('/api/v1/agent-runs/aggregates')]);
      set({ agentRunConsole: { runs, aggregates }, agentRunConsoleLoading: false });
    } catch (error) {
      set({ agentRunConsoleLoading: false, agentRunConsoleError: apiErrorMessage(error, 'Không tải được AgentRun.') });
    }
  },
  loadMockAnalytics: async () => {
    set({ mockAnalyticsLoading: true, mockAnalyticsError: null });
    try {
      set({ mockAnalytics: await api<MockAnalytics>('/api/v1/mock/analytics'), mockAnalyticsLoading: false });
    } catch (error) {
      set({ mockAnalyticsLoading: false, mockAnalyticsError: apiErrorMessage(error, 'Không tải được Mock analytics.') });
    }
  },
  loadPlanWorkspace: async (planId) => {
    set({ planWorkspaceLoading: true, planWorkspaceError: null });
    try {
      const workspace = normalizePlanWorkspace(planId, await api<unknown>('/api/v1/plans/daily'));
      set({ planWorkspace: workspace, planWorkspaceLoading: false, planWorkspaceError: null });
      return workspace;
    } catch (error) {
      const message = isMissingContract(error)
        ? 'Backend chưa cung cấp workspace thực thi kế hoạch.'
        : apiErrorMessage(error, 'Không tải được workspace kế hoạch.');
      set({ planWorkspaceLoading: false, planWorkspaceError: message });
      return null;
    }
  },
  updatePlanTask: async (planId, taskId, action) => {
    set({ planWorkspaceLoading: true, planWorkspaceError: null });
    try {
      const result = record(await api<unknown>(`/api/v1/plans/tasks/${encodeURIComponent(taskId)}/${action}`, { method: 'POST', body: '{}' }));
      const sessionId = action === 'start' ? optionalString(result.sessionId) : null;
      if (action === 'start' && !sessionId) throw new ApiRequestError(502, 'PLAN_SESSION_MISSING', 'Plan task start response did not include sessionId.');
      const workspace = normalizePlanWorkspace(planId, await api<unknown>('/api/v1/plans/daily'));
      set({ planWorkspace: workspace, planWorkspaceLoading: false, planWorkspaceError: null });
      return sessionId ? { ...workspace, sessionId } : workspace;
    } catch (error) {
      const message = isMissingContract(error)
        ? 'Backend chưa cung cấp thao tác checklist cho kế hoạch.'
        : apiErrorMessage(error, 'Không cập nhật được nhiệm vụ kế hoạch.');
      set({ planWorkspaceLoading: false, planWorkspaceError: message });
      return null;
    }
  },
  loadDueQueue: async () => {
    try {
      const result = await api<{ items: DueQueueItem[] }>('/api/v1/plans/due');
      set({ dueQueue: result.items });
    } catch (error) {
      set({ error: apiErrorMessage(error, 'Không tải được hàng đợi học.') });
    }
  },
  loadContentHealth: async () => {
    try {
      set({ contentHealth: await api<Record<string, unknown>>('/api/v1/content/health') });
    } catch (error) {
      set({ error: apiErrorMessage(error, 'Không tải được Content Health.') });
    }
  },
  loadTutorJobCenter: async (diagnosticId) => {
    const requestGeneration = ++tutorJobCenterRequestGeneration;
    tutorJobCenterRequestOwner = diagnosticId;
    try {
      const tutorJobCenter = await api<TutorJobCenter>(`/api/v1/plans/job-center/${encodeURIComponent(diagnosticId)}`);
      if (requestGeneration !== tutorJobCenterRequestGeneration || tutorJobCenterRequestOwner !== diagnosticId) return;
      set({ tutorJobCenter });
    } catch (error) {
      if (requestGeneration !== tutorJobCenterRequestGeneration || tutorJobCenterRequestOwner !== diagnosticId) return;
      set({ error: apiErrorMessage(error, 'Không tải được trạng thái Tutor job.') });
    }
  },
  rerunTutorJob: async (diagnosticId) => {
    try {
      const rerun = await api<Pick<TutorJobCenter, 'id' | 'diagnosticId' | 'status' | 'attempts' | 'fallbackReason'>>(`/api/v1/plans/job-center/${encodeURIComponent(diagnosticId)}/rerun`, { method: 'POST', body: '{}' });
      if (tutorJobCenterRequestOwner === diagnosticId) tutorJobCenterRequestGeneration += 1;
      const current = get().tutorJobCenter;
      if (current?.diagnosticId === diagnosticId && rerun.diagnosticId === diagnosticId) {
        set({ tutorJobCenter: { ...current, ...rerun, canRerun: false, provider: null, model: null, runStatus: null, latencyMs: null, runError: null } });
      }
    } finally {
      if (tutorJobCenterRequestOwner === null || tutorJobCenterRequestOwner === diagnosticId) {
        await useAppStore.getState().loadTutorJobCenter(diagnosticId);
      }
    }
  },
  loadSpeakingEvidence: async () => {
    try {
      set({ speakingEvidence: await api<{ recordings: SpeakingEvidenceItem[]; shadowing: SpeakingEvidenceItem[] }>('/api/v1/speaking/evidence') });
    } catch (error) {
      set({ error: apiErrorMessage(error, 'Không tải được Speaking evidence.') });
    }
  },
  reviseSpeakingEvidence: async (id, transcript) => {
    await api(`/api/v1/speaking/evidence/${encodeURIComponent(id)}/revise`, { method: 'POST', body: JSON.stringify({ transcript }) });
    await useAppStore.getState().loadSpeakingEvidence();
  },
  loadErrors: async () => {
    try {
      const result = await api<{ patterns: ErrorPatternSnapshot[] }>('/api/v1/errors');
      set({ errors: result.patterns });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được error notebook.' });
    }
  },
  loadProvider: async () => {
    try {
      const result = await api<{ provider: ProviderView }>('/api/v1/settings/provider');
      set({ provider: result.provider });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được cấu hình AI.' });
    }
  },
  loadWritingExercise: async () => {
    try {
      set({ writingExercise: await api<WritingExercise>('/api/v1/practice/writing/exercise') });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được đề Writing.' });
    }
  },
  loadPracticeExercise: async (skill) => {
    set({ practiceLoading: true, practiceError: null, practiceExercise: null });
    try {
      set({ practiceExercise: await api<PracticeExerciseSnapshot>(`/api/v1/practice/skills/${skill}`), practiceLoading: false });
    } catch (error) {
      set({ practiceLoading: false, practiceError: error instanceof Error ? error.message : 'Không tải được bài luyện.' });
    }
  },
  loadPracticeExercises: async (skill, exerciseIds) => {
    const requestId = ++practiceExerciseListRequest;
    set({ practiceLoading: true, practiceError: null, practiceExercise: null, practiceExercises: [] });
    if (exerciseIds?.length === 0) {
      set({ practiceLoading: false, practiceError: 'Nhiệm vụ kế hoạch không có bài tập được phân bổ.' });
      return;
    }
    try {
      const result = await api<{ exercises: PracticeExerciseSnapshot[] }>(`/api/v1/practice/skills/${skill}/exercises`);
      if (requestId !== practiceExerciseListRequest) return;
      const exercises = exerciseIds ? result.exercises.filter((exercise) => exerciseIds.includes(exercise.id)) : result.exercises;
      set({
        practiceExercises: exercises,
        practiceExercise: exercises[0] ?? null,
        practiceLoading: false,
        practiceError: exerciseIds && !exercises.length ? 'Không tìm thấy bài tập được phân bổ trong kho luyện tập.' : null,
      });
    } catch (error) {
      if (requestId !== practiceExerciseListRequest) return;
      set({ practiceLoading: false, practiceError: error instanceof Error ? error.message : 'Không tải được danh sách bài luyện.' });
    }
  },
  loadPracticeLesson: async (skill, exerciseId) => {
    try {
      const result = await api<{ lesson: PracticeExerciseSnapshot['lesson'] }>(`/api/v1/practice/skills/${skill}/exercises/${encodeURIComponent(exerciseId)}/lesson`);
      set((state) => ({
        practiceExercise: state.practiceExercise?.id === exerciseId ? { ...state.practiceExercise, lesson: result.lesson } : state.practiceExercise,
        practiceExercises: state.practiceExercises.map((item) => item.id === exerciseId ? { ...item, lesson: result.lesson } : item),
      }));
    } catch (error) {
      set({ practiceError: error instanceof Error ? error.message : 'Không tải được phần học trước.' });
    }
  },
  submitPracticeAnswer: (skill, exerciseId, input) =>
    api<PracticeAttemptSnapshot>(`/api/v1/practice/skills/${skill}/exercises/${exerciseId}/attempts`, { method: 'POST', body: JSON.stringify(input) }),
  loadWritingSession: () => {
    if (writingRecoveryPromise) return writingRecoveryPromise;
    const recovery = Promise.resolve().then(async () => {
      try {
        const writingSession = await api<WritingSession | null>('/api/v1/practice/writing/sessions/latest');
        if (writingSession) writingDraftRevisions.set(`${writingSession.id}:${writingSession.draftNumber}`, writingSession.revision);
        set({ writingSession });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'Không tải được phiên Writing.' });
      } finally {
        if (writingRecoveryPromise === recovery) writingRecoveryPromise = null;
        writingPendingCount = Math.max(0, writingPendingCount - 1);
        set({ writingPending: writingPendingCount > 0 });
      }
    });
    writingRecoveryPromise = recovery;
    writingPendingCount += 1;
    set({ writingPending: true });
    return recovery;
  },
  saveWritingDraft: (sessionId, draftNumber, response) => {
    writingPendingCount += 1;
    set({ writingPending: true });
    const key = `${sessionId}:${draftNumber}`;
    const previous = writingDraftSaveQueues.get(key) ?? Promise.resolve({ sessionId, draftNumber, revision: 0, wordCount: 0 });
    const request = previous.catch(() => undefined).then(async () => {
      const writingSession = get().writingSession;
      const expectedRevision = writingDraftRevisions.get(key)
        ?? (writingSession?.id === sessionId && writingSession.draftNumber === draftNumber ? writingSession.revision : 0);
      const snapshot = await api<WritingDraftSnapshot>(`/api/v1/practice/writing/sessions/${encodeURIComponent(sessionId)}/drafts/${draftNumber}`, {
        method: 'PUT',
        body: JSON.stringify({ response, expectedRevision }),
      });
      writingDraftRevisions.set(key, snapshot.revision);
      return snapshot;
    });
    writingDraftSaveQueues.set(key, request);
    return request.finally(() => {
      if (writingDraftSaveQueues.get(key) === request) writingDraftSaveQueues.delete(key);
      writingPendingCount = Math.max(0, writingPendingCount - 1);
      set({ writingPending: writingPendingCount > 0 });
    });
  },
  reviewWritingAssessment: async (id, input) => {
    await api(`/api/v1/assessments/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ kind: 'LOCAL_REVIEW', ...input, provenance: { origin: 'LOCAL', ...input.provenance } }) });
    await useAppStore.getState().loadWritingSession();
  },
  calibrateWritingAssessment: async (id, input) => {
    await api(`/api/v1/assessments/${encodeURIComponent(id)}/calibrate`, { method: 'POST', body: JSON.stringify({ kind: 'LOCAL_CALIBRATION', ...input, provenance: { origin: 'LOCAL', ...input.provenance } }) });
    await useAppStore.getState().loadWritingSession();
  },
  clearWritingSession: () => {
    if (writingRecoveryPromise) return;
    set({ writingSession: null });
  },
  loadVocabulary: async () => {
    try {
      const result = await api<{ items: VocabularyItemSnapshot[] }>('/api/v1/vocabulary');
      set({ vocabulary: result.items });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được vocabulary.' });
    }
  },
  loadVocabularyReview: async () => {
    set({ vocabularyReviewLoading: true, vocabularyReviewError: null });
    try {
      set({ vocabularyReview: await api<VocabularyReviewSnapshot>('/api/v1/vocabulary/review'), vocabularyReviewLoading: false });
    } catch (error) {
      set({ vocabularyReviewLoading: false, vocabularyReviewError: apiErrorMessage(error, 'Không tải được hàng đợi ôn vocabulary.') });
    }
  },
  submitVocabularyCloze: async (id, answer) => {
    const result = await api<VocabularyReviewResult>(`/api/v1/vocabulary/${encodeURIComponent(id)}/cloze-review`, { method: 'POST', body: JSON.stringify({ answer }) });
    await useAppStore.getState().loadVocabularyReview();
    return result;
  },
  extractVocabulary: async (text) => {
    const result = await api<{ items: VocabularyItemSnapshot[] }>('/api/v1/vocabulary/extract', { method: 'POST', body: JSON.stringify({ text }) });
    set({ vocabulary: result.items });
  },
  reviewVocabulary: async (id, recalled, used) => {
    await api(`/api/v1/vocabulary/${id}/review`, { method: 'POST', body: JSON.stringify({ recalled, used }) });
    await useAppStore.getState().loadVocabulary();
  },
  loadShadowingClips: async () => {
    set({ shadowingLoading: true, shadowingError: null });
    try {
      const result = await api<{ items: ShadowingClipSnapshot[] }>('/api/v1/shadowing/clips');
      set({ shadowingClips: result.items, shadowingLoading: false, shadowingError: null });
    } catch (error) {
      set({ shadowingLoading: false, shadowingError: apiErrorMessage(error, 'Không tải được danh sách Shadowing.') });
    }
  },
  createShadowingClip: async (input) => {
    set({ shadowingLoading: true, shadowingError: null });
    try {
      const clip = await api<ShadowingClipSnapshot>('/api/v1/shadowing/clips', { method: 'POST', body: JSON.stringify(input) });
      set((state) => ({ shadowingClip: clip, shadowingClips: [clip, ...state.shadowingClips.filter((item) => item.id !== clip.id)], shadowingLoading: false, shadowingError: null }));
      return clip;
    } catch (error) {
      set({ shadowingLoading: false, shadowingError: apiErrorMessage(error, 'Không tải được phụ đề Shadowing.') });
      throw error;
    }
  },
  submitShadowingAttempt: async (clipId, captionId, audio, transcribe = true) => {
    const query = new URLSearchParams({ captionId, transcribe: String(transcribe) });
    return uploadAudio<ShadowingAttemptSnapshot>(`/api/v1/shadowing/clips/${encodeURIComponent(clipId)}/attempts?${query.toString()}`, audio);
  },
  reviewError: async (id, correct) => {
    await api(`/api/v1/errors/${id}/review`, { method: 'POST', body: JSON.stringify({ correct }) });
    await useAppStore.getState().loadErrors();
  },
  updateProfile: async (input) => {
    await api('/api/v1/profile', { method: 'PATCH', body: JSON.stringify(input) });
    await useAppStore.getState().loadDashboard();
  },
  resetLearningProgress: async () => {
    const result = await api<{ backupPath: string; resetAt: string; deleted: Record<string, number> }>('/api/v1/profile/reset', {
      method: 'POST',
      body: JSON.stringify({ confirmation: 'RESET_LEARNING_PROGRESS' }),
    });
    persistMockSessionId(null);
    set({ dashboard: null, progress: null, progressReport: null, progressReportError: null, planWorkspace: null, planWorkspaceError: null, errors: [], vocabulary: [], vocabularyReview: null, mockSession: null, writingSession: null, studyPlan: null });
    const state = useAppStore.getState();
    await Promise.all([state.loadDashboard(), state.loadProgress(), state.loadErrors(), state.loadVocabulary(), state.loadVocabularyReview()]);
    return result;
  },
  saveProvider: async (input) => {
    const result = await api<{ provider: ProviderView }>('/api/v1/settings/provider', { method: 'PUT', body: JSON.stringify(input) });
    set({ provider: result.provider });
  },
  testProvider: (input) => api<{ ok: boolean; message: string }>('/api/v1/settings/provider/test', { method: 'POST', body: JSON.stringify(input) }),
  startWriting: async () => {
    if (writingRecoveryPromise) {
      await writingRecoveryPromise;
      const recovered = get().writingSession;
      if (recovered && !recovered.comparison) {
        return { id: recovered.id };
      }
    }
    writingPendingCount += 1;
    set({ writingPending: true });
    try {
      const session = await api<{ id: string }>('/api/v1/practice/writing/sessions', { method: 'POST', body: '{}' });
      writingDraftRevisions.set(`${session.id}:1`, 0);
      set({ writingSession: null });
      return session;
    } finally {
      writingPendingCount = Math.max(0, writingPendingCount - 1);
      set({ writingPending: writingPendingCount > 0 });
    }
  },
  submitWriting: async (sessionId, response, draftNumber, expectedRevision) => {
    writingPendingCount += 1;
    set({ writingPending: true });
    try {
      const key = `${sessionId}:${draftNumber}`;
      const pendingSave = writingDraftSaveQueues.get(key);
      if (pendingSave) await pendingSave;
      const revision = expectedRevision ?? writingDraftRevisions.get(key)
        ?? (get().writingSession?.id === sessionId && get().writingSession?.draftNumber === draftNumber ? get().writingSession?.revision : 0)
        ?? 0;
      const result = await api<PracticeResult>(`/api/v1/practice/writing/sessions/${sessionId}/submit`, { method: 'POST', body: JSON.stringify({ response, draftNumber, expectedRevision: revision }) });
      await useAppStore.getState().loadWritingSession();
      return result;
    } finally {
      writingPendingCount = Math.max(0, writingPendingCount - 1);
      set({ writingPending: writingPendingCount > 0 });
    }
  },
  sendTutorMessage: (skill, messages) =>
    api<TutorReply>('/api/v1/tutor/chat', { method: 'POST', body: JSON.stringify({ skill, messages }) }),
  requestRemediationPlan: (input: RemediationRequest = {}) =>
    api<RemediationPlanResult>('/api/v1/agent/remediate', { method: 'POST', body: JSON.stringify(input) }),
  fetchAgentRunsSummary: () =>
    api<AgentRunsSummary>('/api/v1/agent/runs/summary'),
  startDiagnostic: () => api<DiagnosticStartSnapshot>('/api/v1/diagnostic/sessions', { method: 'POST', body: '{}' }),
  completeDiagnostic: (diagnosticId, input) => api<DiagnosticResultSnapshot>(`/api/v1/diagnostic/sessions/${diagnosticId}/complete`, { method: 'POST', body: JSON.stringify(input) }),
  startDiagnosticRetest: (skill) => api<DiagnosticStartSnapshot>(`/api/v1/diagnostic/retest/${skill}`, { method: 'POST', body: '{}' }),
  completeDiagnosticRetest: (diagnosticId, input) => api<DiagnosticResultSnapshot>(`/api/v1/diagnostic/retest/${diagnosticId}/complete`, { method: 'POST', body: JSON.stringify(input) }),
  createDiagnosticStudyPlan: async (diagnosticId) => {
    await api<DiagnosticPlanJob>('/api/v1/plans/from-diagnostic', {
      method: 'POST',
      body: JSON.stringify(diagnosticId ? { diagnosticId } : {}),
    });
    let job: DiagnosticPlanJob = {};
    for (let attempt = 0; attempt < 30; attempt += 1) {
      job = await api<DiagnosticPlanJob>(`/api/v1/plans/from-diagnostic/${encodeURIComponent(diagnosticId ?? '')}`);
      const status = tutorPlanRunStatuses.includes(job.status as TutorPlanRunStatus) ? job.status as TutorPlanRunStatus : null;
      if (status === 'FAILED') {
        if (diagnosticId) await useAppStore.getState().loadTutorJobCenter(diagnosticId);
        throw new TutorPlanFailedError(optionalString(job.fallbackReason) ?? 'Tutor không tạo được kế hoạch.');
      }
      if (status === 'TUTOR' || status === 'FALLBACK') {
        if (!isStudyPlanSnapshot(job.plan)) throw new Error('Tutor trả về kế hoạch không hợp lệ.');
        const plan = job.plan;
        set({ studyPlan: plan, error: null });
        await useAppStore.getState().loadDashboard();
        return plan;
      }
      if (attempt < 29) await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (job.status === 'QUEUED' || job.status === 'RUNNING') return null;
    throw new Error('Hết thời gian chờ Tutor tạo kế hoạch.');
  },
  loadLatestDiagnostic: async () => {
    try {
      set({ diagnosticLatest: (await api<{ result: DiagnosticResultSnapshot | null }>('/api/v1/diagnostic/latest')).result });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được Diagnostic gần nhất.' });
    }
  },
}));
