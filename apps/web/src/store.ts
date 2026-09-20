import { create } from 'zustand';
import type { DashboardSnapshot, DiagnosticResultSnapshot, DiagnosticStartSnapshot, DiagnosticSubmitInput, ErrorPatternSnapshot, MockReadinessSnapshot, MockResponse, MockSessionOptions, MockSessionSnapshot, PracticeAnswerInput, PracticeAttemptSnapshot, PracticeExerciseSnapshot, ProfileUpdate, ProviderConfigInput, ShadowingAttemptSnapshot, ShadowingClipCreateInput, ShadowingClipSnapshot, Skill, StudyPlanSnapshot, TutorMessage, TutorReply, VocabularyItemSnapshot, VocabularyReviewResult, VocabularyReviewSnapshot, WritingAssessment, WritingComparison } from '@ielts/shared';

type PracticeResult = {
  sessionId: string;
  wordCount: number;
  assessment: WritingAssessment;
  findings: ErrorPatternSnapshot[] | Array<Record<string, unknown>>;
  feedback: string;
  comparison: WritingComparison | null;
  planId: string;
};

type ProgressSnapshot = {
  skills: Array<{ skill: string; band: number; target: number; confidence: number }>;
  history: Array<{ skill: string; band: number; createdAt: string }>;
  activity: Array<{ date: string; skill: string; status: string }>;
};

export type TutorPlanRunStatus = 'QUEUED' | 'RUNNING' | 'TUTOR' | 'FALLBACK' | 'FAILED';
export type PlanTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
export type PlanTaskAction = 'start' | 'complete' | 'skip';
type DiagnosticPlanJob = { status?: unknown; fallbackReason?: unknown; plan?: unknown };
export type DueQueueItem = { kind: string; id: string; skill: Skill | null; title: string; reason: string; minutes: number; priority: number };
export type TutorJobCenter = { id: string; diagnosticId: string; status: TutorPlanRunStatus; attempts: number; fallbackReason: string | null; provider: string | null; model: string | null; runStatus: string | null; latencyMs: number | null; runError: string | null };
export type SpeakingEvidenceItem = { id: string; sessionId?: string; part?: string; clipId?: string; captionId?: string; targetText?: string; status?: string; audioRef?: string | null; transcript: string | null; originalTranscript: string | null; editedTranscript: string | null; wordCount: number; durationMs: number | null; wordsPerMinute: number | null; pronunciation: null | number; createdAt: string };

export type PlanWorkspaceTask = {
  id: string;
  kind: 'LESSON' | 'EXERCISE';
  skill: Skill;
  title: string;
  minutes: number | null;
  accuracy: number | null;
  status: PlanTaskStatus | null;
};

export type PlanWorkspaceSnapshot = {
  planId: string;
  status: TutorPlanRunStatus | null;
  fallbackReason: string | null;
  tasks: PlanWorkspaceTask[];
  minutes: number | null;
  accuracy: number | null;
  streak: number | null;
  recommendations: Array<{ id: string; skill: Skill | null; title: string; reason: string }>;
};

export type ProgressReportSnapshot = {
  weeklyMinutesEstimate: number | null;
  skillGaps: Array<{ skill: Skill; current: number; target: number; gap: number }>;
  questionTypes: Array<{ label: string; count: number }>;
};

export type AgentRunStatus = 'SUCCESS' | 'FAILED' | 'RETRIED' | 'FALLBACK';
export type AgentRunSummary = {
  id: string;
  runId: string;
  sessionId: string | null;
  agentRole: string;
  provider: string;
  model: string;
  promptVersion: string;
  status: AgentRunStatus;
  inputSummary: string;
  outputSummary: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  errorMessage: string | null;
  flags: { attempt: number | null; retried: boolean; fallback: boolean; schemaValidated: boolean | null; schemaFailure: boolean };
  createdAt: string;
};

export type AgentRunConsole = {
  runs: { items: AgentRunSummary[]; page: number; pageSize: number; total: number; totalPages: number };
  aggregates: {
    total: number;
    byStatus: Record<AgentRunStatus, number>;
    latency: { count: number; minMs: number | null; averageMs: number | null; p50Ms: number | null; p95Ms: number | null; maxMs: number | null };
    retries: { count: number; rate: number };
    fallbacks: { count: number; rate: number };
    schemaFailures: { count: number; rate: number };
  };
};

type MockAnalyticsSection = 'LISTENING' | 'READING';
type MockAnalyticsCounts = { correct: number; incorrect: number; total: number; accuracy: number | null };
type MockAnalyticsSummary = MockAnalyticsCounts & { byExerciseType: Array<MockAnalyticsCounts & { exerciseType: string }> };
type MockAnalyticsHistoryItem = { sessionId: string; submittedAt: string | null; sections: Record<MockAnalyticsSection, MockAnalyticsSummary> };
type MockAnalyticsChange = { correctDelta: number; incorrectDelta: number; totalDelta: number; accuracyDelta: number | null };

export type MockAnalytics = {
  calibration: Record<'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING', 'CALIBRATED' | 'UNCALIBRATED'>;
  timing: { status: 'UNAVAILABLE'; reason: string };
  history: MockAnalyticsHistoryItem[];
  previous: MockAnalyticsHistoryItem | null;
  latest: MockAnalyticsHistoryItem | null;
  comparison: {
    previousSessionId: string;
    latestSessionId: string;
    sections: Record<MockAnalyticsSection, MockAnalyticsChange>;
    byExerciseType: Array<MockAnalyticsChange & { section: MockAnalyticsSection; exerciseType: string }>;
  } | null;
};

type ProviderView = ProviderConfigInput & { apiKeyConfigured: boolean };
type WritingExercise = { id: string; title: string; promptMarkdown: string; skill: string; exerciseType: string };
export type WritingAssessmentReview = { id: string; calibrationStatus: string; evidence: unknown[] };
export type LocalAssessmentReviewInput = {
  reviewer: string;
  note: string;
  provenance: { reference: string; locator?: string; rubricVersion?: string };
};
type WritingSession = { id: string; status: string; goal: string; startedAt: string | null; exercise: WritingExercise | null; draftNumber: number; response: string; wordCount: number; assessment: WritingAssessment | null; findings: Array<Record<string, unknown>>; feedback: string; comparison: WritingComparison | null; assessmentReview: WritingAssessmentReview | null };
class ApiRequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type ApiErrorBody = { error?: { code?: unknown; message?: unknown } };

async function parseApiResponse<T>(response: Response, fallback: string): Promise<T> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Keep HTTP status when an upstream returns non-JSON.
  }
  if (!response.ok) {
    const error = body && typeof body === 'object' ? (body as ApiErrorBody).error : undefined;
    const code = typeof error?.code === 'string' ? error.code : 'API_ERROR';
    const message = typeof error?.message === 'string' && error.message.trim() ? error.message : `${fallback} (HTTP ${response.status})`;
    throw new ApiRequestError(response.status, code, message);
  }
  return body as T;
}

function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

const skillValues: Skill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
const tutorPlanRunStatuses: TutorPlanRunStatus[] = ['QUEUED', 'RUNNING', 'TUTOR', 'FALLBACK', 'FAILED'];
const planTaskStatuses: PlanTaskStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isStudyPlanSnapshot(value: unknown): value is StudyPlanSnapshot {
  const plan = record(value);
  const allocations = Array.isArray(plan.allocations) ? plan.allocations : [];
  return optionalString(plan.id) !== null
    && ['ACTIVE', 'COMPLETED', 'SUPERSEDED'].includes(plan.status as string)
    && typeof plan.rationale === 'string'
    && (typeof plan.diagnosticId === 'string' || plan.diagnosticId === null)
    && Number.isFinite(Date.parse(String(plan.startDate)))
    && Number.isFinite(Date.parse(String(plan.endDate)))
    && allocations.length > 0
    && allocations.every((item) => {
      const allocation = record(item);
      return skillValues.includes(allocation.skill as Skill)
        && Number.isInteger(allocation.minutes) && Number(allocation.minutes) > 0
        && typeof allocation.priority === 'number' && allocation.priority >= 0 && allocation.priority <= 1
        && typeof allocation.objective === 'string' && typeof allocation.reason === 'string';
    });
}

function normalizePlanTaskStatus(value: unknown): PlanTaskStatus | null {
  if (value === 'ACTIVE') return 'IN_PROGRESS';
  return planTaskStatuses.includes(value as PlanTaskStatus) ? value as PlanTaskStatus : null;
}

function normalizePlanWorkspace(planId: string, value: unknown): PlanWorkspaceSnapshot {
  const root = record(value);
  const tutor = record(root.tutor ?? root.plan ?? root);
  const daily = record(root.daily ?? root.checklist ?? root);
  const metrics = record(root.metrics ?? daily);
  const rawTasks = Array.isArray(daily.tasks) ? daily.tasks : Array.isArray(root.tasks) ? root.tasks : [];
  const tasks = rawTasks.flatMap((item): PlanWorkspaceTask[] => {
    const task = record(item);
    const lesson = record(task.lesson);
    const firstExercise = Array.isArray(task.exercises) ? record(task.exercises[0]) : {};
    const id = optionalString(task.id ?? task.taskId);
    const title = optionalString(task.title ?? lesson.title ?? firstExercise.title ?? task.objective);
    const skill = skillValues.includes(task.skill as Skill) ? task.skill as Skill : null;
    const kind = task.kind === 'LESSON' || task.kind === 'EXERCISE' ? task.kind : Array.isArray(task.exercises) && task.exercises.length ? 'EXERCISE' : optionalString(lesson.id) ? 'LESSON' : 'EXERCISE';
    if (!id || !title || !skill || !kind) return [];
    return [{
      id,
      kind,
      skill,
      title,
      minutes: optionalNumber(task.minutes),
      accuracy: optionalNumber(task.accuracy ?? task.taskAccuracy),
      status: normalizePlanTaskStatus(task.status ?? task.taskStatus),
    }];
  });
  const recommendations = (Array.isArray(root.recommendations) ? root.recommendations : []).flatMap((item): PlanWorkspaceSnapshot['recommendations'] => {
    const recommendation = record(item);
    const id = optionalString(recommendation.id);
    const title = optionalString(recommendation.title);
    const reason = optionalString(recommendation.reason);
    if (!id || !title || !reason) return [];
    return [{ id, title, reason, skill: skillValues.includes(recommendation.skill as Skill) ? recommendation.skill as Skill : null }];
  });
  const status = tutorPlanRunStatuses.includes((tutor.status ?? tutor.jobStatus) as TutorPlanRunStatus)
    ? (tutor.status ?? tutor.jobStatus) as TutorPlanRunStatus
    : null;
  return {
    planId,
    status,
    fallbackReason: optionalString(tutor.fallbackReason ?? root.fallbackReason),
    tasks,
    minutes: optionalNumber(metrics.minutes ?? metrics.minutesCompleted),
    accuracy: optionalNumber(metrics.accuracy),
    streak: optionalNumber(metrics.streak),
    recommendations,
  };
}

function normalizeProgressReport(value: unknown): ProgressReportSnapshot {
  const root = record(value);
  const skillGaps = (Array.isArray(root.weeklySkillGaps) ? root.weeklySkillGaps : Array.isArray(root.skillGaps) ? root.skillGaps : []).flatMap((item): ProgressReportSnapshot['skillGaps'] => {
    const gap = record(item);
    const skill = skillValues.includes(gap.skill as Skill) ? gap.skill as Skill : null;
    const current = optionalNumber(gap.current ?? gap.estimatedBand);
    const target = optionalNumber(gap.target ?? gap.targetBand);
    const computedGap = optionalNumber(gap.gap);
    if (!skill || current === null || target === null) return [];
    return [{ skill, current, target, gap: computedGap ?? Math.max(0, target - current) }];
  });
  const questionTypes = (Array.isArray(root.wrongExerciseTypes) ? root.wrongExerciseTypes : Array.isArray(root.questionTypes) ? root.questionTypes : []).flatMap((item): ProgressReportSnapshot['questionTypes'] => {
    const questionType = record(item);
    const label = optionalString(questionType.label ?? questionType.key);
    const count = optionalNumber(questionType.count);
    if (!label || count === null) return [];
    return [{ label, count }];
  });
  const estimatedMinutes = record(root.estimatedStudyMinutes);
  return { weeklyMinutesEstimate: optionalNumber(root.weeklyMinutesEstimate ?? estimatedMinutes.weekly), skillGaps, questionTypes };
}

function isMissingContract(error: unknown): boolean {
  return error instanceof ApiRequestError && [404, 405, 501].includes(error.status);
}

const mockSessionStorageKey = 'ieos.mock.sessionId';
const mockSaveQueues = new Map<string, Promise<MockSessionSnapshot>>();

function shouldPersistMockSession(session: MockSessionSnapshot): boolean {
  return session.status === 'CREATED' || session.status === 'ACTIVE' || session.status === 'SUBMITTED';
}

function persistMockSessionId(sessionId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (sessionId) window.localStorage.setItem(mockSessionStorageKey, sessionId);
    else window.localStorage.removeItem(mockSessionStorageKey);
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
}

export function getPersistedMockSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(mockSessionStorageKey);
  } catch {
    return null;
  }
}

type AppState = {
  dashboard: DashboardSnapshot | null;
  mockReadiness: MockReadinessSnapshot | null;
  mockReadinessLoading: boolean;
  mockReadinessError: string | null;
  mockSession: MockSessionSnapshot | null;
  mockSessionLoading: boolean;
  mockSessionError: string | null;
  progress: ProgressSnapshot | null;
  progressReport: ProgressReportSnapshot | null;
  progressReportLoading: boolean;
  progressReportError: string | null;
  agentRunConsole: AgentRunConsole | null;
  agentRunConsoleLoading: boolean;
  agentRunConsoleError: string | null;
  mockAnalytics: MockAnalytics | null;
  mockAnalyticsLoading: boolean;
  mockAnalyticsError: string | null;
  planWorkspace: PlanWorkspaceSnapshot | null;
  planWorkspaceLoading: boolean;
  planWorkspaceError: string | null;
  errors: ErrorPatternSnapshot[];
  vocabulary: VocabularyItemSnapshot[];
  vocabularyReview: VocabularyReviewSnapshot | null;
  vocabularyReviewLoading: boolean;
  vocabularyReviewError: string | null;
  diagnosticLatest: DiagnosticResultSnapshot | null;
  studyPlan: StudyPlanSnapshot | null;
  shadowingClips: ShadowingClipSnapshot[];
  shadowingClip: ShadowingClipSnapshot | null;
  shadowingLoading: boolean;
  shadowingError: string | null;
  provider: ProviderView | null;
  writingExercise: WritingExercise | null;
  writingSession: WritingSession | null;
  practiceExercise: PracticeExerciseSnapshot | null;
  practiceExercises: PracticeExerciseSnapshot[];
  practiceLoading: boolean;
  practiceError: string | null;
  dueQueue: DueQueueItem[];
  contentHealth: Record<string, unknown> | null;
  tutorJobCenter: TutorJobCenter | null;
  speakingEvidence: { recordings: SpeakingEvidenceItem[]; shadowing: SpeakingEvidenceItem[] } | null;
  loading: boolean;
  error: string | null;
  loadDashboard: () => Promise<void>;
  loadMockReadiness: () => Promise<void>;
  prepareMockSession: (options?: MockSessionOptions) => Promise<MockSessionSnapshot>;
  startMockSession: (sessionId: string) => Promise<MockSessionSnapshot>;
  loadMockSession: (sessionId: string) => Promise<MockSessionSnapshot>;
  saveMockResponses: (sessionId: string, response: MockResponse, keepalive?: boolean) => Promise<MockSessionSnapshot>;
  submitMockSession: (sessionId: string, response: MockResponse, keepalive?: boolean) => Promise<MockSessionSnapshot>;
  loadProgress: () => Promise<void>;
  loadProgressReport: () => Promise<ProgressReportSnapshot | null>;
  loadAgentRunConsole: () => Promise<void>;
  loadMockAnalytics: () => Promise<void>;
  loadPlanWorkspace: (planId: string) => Promise<PlanWorkspaceSnapshot | null>;
  updatePlanTask: (planId: string, taskId: string, action: PlanTaskAction) => Promise<PlanWorkspaceSnapshot | null>;
  loadDueQueue: () => Promise<void>;
  loadContentHealth: () => Promise<void>;
  loadTutorJobCenter: (diagnosticId: string) => Promise<void>;
  rerunTutorJob: (diagnosticId: string) => Promise<void>;
  loadSpeakingEvidence: () => Promise<void>;
  reviseSpeakingEvidence: (id: string, transcript: string) => Promise<void>;
  loadErrors: () => Promise<void>;
  loadProvider: () => Promise<void>;
  loadWritingExercise: () => Promise<void>;
  loadWritingSession: () => Promise<void>;
  reviewWritingAssessment: (id: string, input: LocalAssessmentReviewInput) => Promise<void>;
  calibrateWritingAssessment: (id: string, input: LocalAssessmentReviewInput) => Promise<void>;
  loadPracticeExercise: (skill: Skill) => Promise<void>;
  loadPracticeExercises: (skill: Skill) => Promise<void>;
  loadPracticeLesson: (skill: Skill, exerciseId: string) => Promise<void>;
  submitPracticeAnswer: (skill: Skill, exerciseId: string, input: PracticeAnswerInput) => Promise<PracticeAttemptSnapshot>;
  startDiagnostic: () => Promise<DiagnosticStartSnapshot>;
  completeDiagnostic: (diagnosticId: string, input: DiagnosticSubmitInput) => Promise<DiagnosticResultSnapshot>;
  startDiagnosticRetest: (skill: Skill) => Promise<DiagnosticStartSnapshot>;
  completeDiagnosticRetest: (diagnosticId: string, input: DiagnosticSubmitInput) => Promise<DiagnosticResultSnapshot>;
  loadLatestDiagnostic: () => Promise<void>;
  createDiagnosticStudyPlan: (diagnosticId?: string) => Promise<StudyPlanSnapshot>;
  clearWritingSession: () => void;
  loadVocabulary: () => Promise<void>;
  loadVocabularyReview: () => Promise<void>;
  submitVocabularyCloze: (id: string, answer: string) => Promise<VocabularyReviewResult>;
  extractVocabulary: (text: string) => Promise<void>;
  reviewVocabulary: (id: string, recalled: boolean, used: boolean) => Promise<void>;
  loadShadowingClips: () => Promise<void>;
  createShadowingClip: (input: ShadowingClipCreateInput) => Promise<ShadowingClipSnapshot>;
  submitShadowingAttempt: (clipId: string, captionId: string, audio: Blob, transcribe?: boolean) => Promise<ShadowingAttemptSnapshot>;
  reviewError: (id: string, correct: boolean) => Promise<void>;
  updateProfile: (input: ProfileUpdate) => Promise<void>;
  resetLearningProgress: () => Promise<{ backupPath: string; resetAt: string; deleted: Record<string, number> }>;
  saveProvider: (input: ProviderConfigInput) => Promise<void>;
  testProvider: (input: ProviderConfigInput) => Promise<{ ok: boolean; message: string }>;
  startWriting: () => Promise<{ id: string }>;
  submitWriting: (sessionId: string, response: string, draftNumber: number) => Promise<PracticeResult>;
  sendTutorMessage: (skill: Skill, messages: TutorMessage[]) => Promise<TutorReply>;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  return parseApiResponse<T>(await fetch(url, { headers: { 'content-type': 'application/json' }, ...init }), 'API request failed');
}

async function uploadAudio<T>(url: string, blob: Blob): Promise<T> {
  return parseApiResponse<T>(await fetch(url, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob }), 'Audio upload failed');
}

export const useAppStore = create<AppState>((set) => ({
  dashboard: null,
  mockReadiness: null,
  mockReadinessLoading: false,
  mockReadinessError: null,
  mockSession: null,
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
  loadMockReadiness: async () => {
    set({ mockReadinessLoading: true, mockReadinessError: null });
    try {
      set({ mockReadiness: await api<MockReadinessSnapshot>('/api/v1/mock/readiness'), mockReadinessLoading: false, mockReadinessError: null, error: null });
    } catch (error) {
      set({ mockReadinessLoading: false, mockReadinessError: apiErrorMessage(error, 'Không tải được readiness của Mock Test.') });
    }
  },
  prepareMockSession: async (options = {}) => {
    try {
      const session = await api<MockSessionSnapshot>('/api/v1/mock/sessions', { method: 'POST', body: JSON.stringify({ options, start: false }) });
      persistMockSessionId(session.id);
      set({ mockSession: session, error: null });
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
    persistMockSessionId(session.id);
    set({ mockSession: session, error: null });
    return session;
  },
  loadMockSession: async (sessionId) => {
    set({ mockSessionLoading: true, mockSessionError: null });
    try {
      const session = await api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}`);
      persistMockSessionId(shouldPersistMockSession(session) ? session.id : null);
      set({ mockSession: session, mockSessionLoading: false, mockSessionError: null });
      return session;
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 404 || error.status === 410)) {
        persistMockSessionId(null);
        set({ mockSession: null, mockSessionLoading: false, mockSessionError: null });
      } else {
        set({ mockSessionLoading: false, mockSessionError: apiErrorMessage(error, 'Không tải được trạng thái Mock Test.') });
      }
      throw error;
    }
  },
  saveMockResponses: (sessionId, response, keepalive = false) => {
    const previous = mockSaveQueues.get(sessionId) ?? Promise.resolve();
    const request = previous.catch(() => undefined).then(() => api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}/responses`, {
      method: 'PUT',
      body: JSON.stringify({ response }),
      keepalive,
    }));
    mockSaveQueues.set(sessionId, request);
    return request
      .then((session) => {
        persistMockSessionId(shouldPersistMockSession(session) ? session.id : null);
        set({ mockSession: session, mockSessionError: null });
        return session;
      })
      .catch((error) => {
        set({ mockSessionError: apiErrorMessage(error, 'Không tự động lưu được câu trả lời.') });
        throw error;
      })
      .finally(() => {
        if (mockSaveQueues.get(sessionId) === request) mockSaveQueues.delete(sessionId);
      });
  },
  submitMockSession: async (sessionId, response, keepalive = false) => {
    try {
      if (!keepalive) await mockSaveQueues.get(sessionId)?.catch(() => undefined);
      const session = await api<MockSessionSnapshot>(`/api/v1/mock/sessions/${sessionId}/submit`, { method: 'POST', body: JSON.stringify({ response }), keepalive });
      persistMockSessionId(shouldPersistMockSession(session) ? session.id : null);
      set({ mockSession: session, mockSessionError: null });
      return session;
    } catch (error) {
      set({ mockSessionError: apiErrorMessage(error, 'Không nộp được Mock Test.') });
      throw error;
    }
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
      await api<unknown>(`/api/v1/plans/tasks/${encodeURIComponent(taskId)}/${action}`, { method: 'POST', body: '{}' });
      const workspace = normalizePlanWorkspace(planId, await api<unknown>('/api/v1/plans/daily'));
      set({ planWorkspace: workspace, planWorkspaceLoading: false, planWorkspaceError: null });
      return workspace;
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
    try {
      set({ tutorJobCenter: await api<TutorJobCenter>(`/api/v1/plans/job-center/${encodeURIComponent(diagnosticId)}`) });
    } catch (error) {
      set({ error: apiErrorMessage(error, 'Không tải được trạng thái Tutor job.') });
    }
  },
  rerunTutorJob: async (diagnosticId) => {
    await api(`/api/v1/plans/job-center/${encodeURIComponent(diagnosticId)}/rerun`, { method: 'POST', body: '{}' });
    await useAppStore.getState().loadTutorJobCenter(diagnosticId);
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
  loadPracticeExercises: async (skill) => {
    set({ practiceLoading: true, practiceError: null, practiceExercise: null, practiceExercises: [] });
    try {
      const result = await api<{ exercises: PracticeExerciseSnapshot[] }>(`/api/v1/practice/skills/${skill}/exercises`);
      set({ practiceExercises: result.exercises, practiceExercise: result.exercises[0] ?? null, practiceLoading: false });
    } catch (error) {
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
  loadWritingSession: async () => {
    try {
      set({ writingSession: await api<WritingSession | null>('/api/v1/practice/writing/sessions/latest') });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Không tải được phiên Writing.' });
    }
  },
  reviewWritingAssessment: async (id, input) => {
    await api(`/api/v1/assessments/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ kind: 'LOCAL_REVIEW', ...input, provenance: { origin: 'LOCAL', ...input.provenance } }) });
    await useAppStore.getState().loadWritingSession();
  },
  calibrateWritingAssessment: async (id, input) => {
    await api(`/api/v1/assessments/${encodeURIComponent(id)}/calibrate`, { method: 'POST', body: JSON.stringify({ kind: 'LOCAL_CALIBRATION', ...input, provenance: { origin: 'LOCAL', ...input.provenance } }) });
    await useAppStore.getState().loadWritingSession();
  },
  clearWritingSession: () => set({ writingSession: null }),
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
  startWriting: () => api<{ id: string }>('/api/v1/practice/writing/sessions', { method: 'POST', body: '{}' }),
  submitWriting: async (sessionId, response, draftNumber) => {
    const result = await api<PracticeResult>(`/api/v1/practice/writing/sessions/${sessionId}/submit`, { method: 'POST', body: JSON.stringify({ response, draftNumber }) });
    await useAppStore.getState().loadWritingSession();
    return result;
  },
  sendTutorMessage: (skill, messages) =>
    api<TutorReply>('/api/v1/tutor/chat', { method: 'POST', body: JSON.stringify({ skill, messages }) }),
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
      if (status === 'FAILED') throw new Error(optionalString(job.fallbackReason) ?? 'Tutor không tạo được kế hoạch.');
      if (status === 'TUTOR' || status === 'FALLBACK') {
        if (!isStudyPlanSnapshot(job.plan)) throw new Error('Tutor trả về kế hoạch không hợp lệ.');
        const plan = job.plan;
        set({ studyPlan: plan, error: null });
        await useAppStore.getState().loadDashboard();
        return plan;
      }
      if (attempt < 29) await new Promise((resolve) => setTimeout(resolve, 500));
    }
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
