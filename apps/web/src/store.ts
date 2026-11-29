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
export class TutorPlanFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TutorPlanFailedError';
  }
}
export type DueQueueItem = { kind: string; id: string; skill: Skill | null; title: string; reason: string; minutes: number; priority: number };
export type TutorJobCenter = { id: string; diagnosticId: string; status: TutorPlanRunStatus; attempts: number; canRerun: boolean; fallbackReason: string | null; provider: string | null; model: string | null; runStatus: string | null; latencyMs: number | null; runError: string | null };
export type SpeakingEvidenceItem = { id: string; sessionId?: string; part?: string; clipId?: string; captionId?: string; targetText?: string; status?: string; audioRef?: string | null; transcript: string | null; originalTranscript: string | null; editedTranscript: string | null; wordCount: number; durationMs: number | null; wordsPerMinute: number | null; pronunciation: null | number; createdAt: string };

export type PlanWorkspaceTask = {
  id: string;
  kind: 'LESSON' | 'EXERCISE';
  lessonId?: string;
  exerciseIds?: string[];
  skill: Skill;
  title: string;
  minutes: number | null;
  accuracy: number | null;
  status: PlanTaskStatus | null;
};

export type PlanWorkspaceSnapshot = {
  planId: string;
  sessionId?: string;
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
type MockAnalyticsCounts = {
  correct: number;
  incorrect: number;
  unanswered: number;
  invalid: number;
  total: number;
  accuracy: number | null;
  rateLabel: string;
};
type MockAnalyticsSummary = MockAnalyticsCounts & { byExerciseType: Array<MockAnalyticsCounts & { exerciseType: string }> };
type MockAnalyticsHistoryItem = { sessionId: string; status: 'COMPLETED' | 'EXPIRED'; submittedAt: string | null; sections: Record<MockAnalyticsSection, MockAnalyticsSummary> };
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
type WritingSession = { id: string; status: string; goal: string; startedAt: string | null; exercise: WritingExercise | null; draftNumber: number; response: string; wordCount: number; revision: number; assessment: WritingAssessment | null; findings: Array<Record<string, unknown>>; feedback: string; comparison: WritingComparison | null; assessmentReview: WritingAssessmentReview | null };
type WritingDraftSnapshot = { sessionId: string; draftNumber: number; revision: number; wordCount: number };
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
    const lessonId = optionalString(task.lessonId) ?? optionalString(lesson.id);
    const exerciseIds = (Array.isArray(task.exerciseIds)
      ? task.exerciseIds
      : Array.isArray(task.exercises) ? task.exercises.map((exercise) => record(exercise).id) : [])
      .flatMap((value) => {
        const id = optionalString(value);
        return id ? [id.trim()] : [];
      });
    const skill = skillValues.includes(task.skill as Skill) ? task.skill as Skill : null;
    const kind = task.kind === 'LESSON' || task.kind === 'EXERCISE' ? task.kind : lessonId ? 'LESSON' : 'EXERCISE';
    if (!id || !title || !skill || !kind) return [];
    return [{
      id,
      kind,
      lessonId: lessonId ?? undefined,
      exerciseIds,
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
const mockPendingStoragePrefix = 'ieos.mock.pending.';
const mockTabStorageKey = 'ieos.mock.tabId';
const mockSaveQueues = new Map<string, Promise<MockSessionSnapshot>>();
const mockDispatchedSaves = new Map<string, Promise<MockSessionSnapshot>>();
const mockSaveGenerations = new Map<string, number>();
const mockExplicitSessionLoads = new Map<string, Promise<MockSessionSnapshot>>();
const mockSessionRevisions = new Map<string, number>();
const mockDraftOrders = new Map<string, number>();
const mockDraftProtection = new Map<string, { order: number; protected: boolean }>();
const writingDraftSaveQueues = new Map<string, Promise<WritingDraftSnapshot>>();
const writingDraftRevisions = new Map<string, number>();
let writingPendingCount = 0;
let writingRecoveryPromise: Promise<void> | null = null;
let practiceExerciseListRequest = 0;
let mockSessionLoadRequest = 0;
let tutorJobCenterRequestGeneration = 0;
let tutorJobCenterRequestOwner: string | null = null;
let mockTabId: string | null = null;

export type MockPendingResponse = { sessionId: string; tabId: string; baseRevision: number | null; order: number; response: MockResponse; protected: boolean };

function isStoredMockResponse(value: unknown): value is MockResponse {
  const response = record(value);
  const limits = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 } as const;
  const parts = ['TASK_1', 'TASK_2', 'PART_1', 'PART_2', 'PART_3'];
  return (Object.keys(limits) as Array<keyof typeof limits>).every((skill) => {
    const items = response[skill];
    if (!Array.isArray(items) || items.length > limits[skill]) return false;
    const ids = new Set<string>();
    return items.every((entry) => {
      const item = record(entry);
      const id = item.exerciseId;
      if (typeof id !== 'string' || !id.trim() || id.length > 120 || ids.has(id)) return false;
      ids.add(id);
      return (item.answer === undefined || (typeof item.answer === 'string' && item.answer.length <= 20000))
        && (item.transcript === undefined || (typeof item.transcript === 'string' && item.transcript.length <= 20000))
        && (item.part === undefined || parts.includes(item.part as string));
    });
  });
}

function safeMockResponse(response: MockResponse, includeRecordingRef = false): MockResponse {
  const items = (entries: MockResponse['LISTENING']) => entries.map((item) => ({
    exerciseId: item.exerciseId,
    ...(item.answer === undefined ? {} : { answer: item.answer }),
    ...(item.transcript === undefined ? {} : { transcript: item.transcript }),
    ...(includeRecordingRef ? { recordingRef: item.recordingRef } : {}),
    ...(item.part === undefined ? {} : { part: item.part }),
  }));
  return { LISTENING: items(response.LISTENING), READING: items(response.READING), WRITING: items(response.WRITING), SPEAKING: items(response.SPEAKING) };
}

function currentMockTabId(): string {
  if (mockTabId) return mockTabId;
  const createId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  try {
    const existing = typeof window === 'undefined' ? null : window.sessionStorage.getItem(mockTabStorageKey);
    if (existing && /^[\w-]{1,120}$/.test(existing)) return mockTabId = existing;
  } catch {
    // Restricted session storage still gets a per-page identifier.
  }
  mockTabId = createId();
  try { if (typeof window !== 'undefined') window.sessionStorage.setItem(mockTabStorageKey, mockTabId); } catch { /* Tab ID remains in memory. */ }
  return mockTabId;
}

function mockPendingSessionPrefix(sessionId: string): string {
  return `${mockPendingStoragePrefix}${encodeURIComponent(sessionId)}.`;
}

function mockPendingStorageKey(draft: MockPendingResponse): string {
  return `${mockPendingSessionPrefix(draft.sessionId)}${encodeURIComponent(draft.tabId)}.${draft.order}.${draft.baseRevision ?? 'null'}`;
}

function sameMockDraft(left: MockPendingResponse, right: MockPendingResponse): boolean {
  return left.sessionId === right.sessionId && left.tabId === right.tabId && left.order === right.order && left.baseRevision === right.baseRevision;
}

function parseMockPendingResponse(value: string, sessionId: string, fallbackTabId?: string): MockPendingResponse | null {
  try {
    const draft = record(JSON.parse(value));
    const tabId = typeof draft.tabId === 'string' && /^[\w-]{1,120}$/.test(draft.tabId) ? draft.tabId : fallbackTabId;
    if (draft.sessionId !== sessionId || !tabId || !Number.isSafeInteger(draft.order) || Number(draft.order) < 1
      || (draft.baseRevision !== null && (!Number.isSafeInteger(draft.baseRevision) || Number(draft.baseRevision) < 0))
      || !isStoredMockResponse(draft.response)) return null;
    return { sessionId, tabId, baseRevision: draft.baseRevision as number | null, order: Number(draft.order), response: safeMockResponse(draft.response as MockResponse), protected: true };
  } catch {
    return null;
  }
}

function writeMockPendingResponse(draft: MockPendingResponse): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const { sessionId, tabId, baseRevision, order } = draft;
    window.localStorage.setItem(mockPendingStorageKey(draft), JSON.stringify({ sessionId, tabId, baseRevision, order, response: safeMockResponse(draft.response) }));
    return true;
  } catch {
    return false;
  }
}

function removeMockPendingResponse(draft: MockPendingResponse): boolean {
  try {
    if (typeof window === 'undefined') return false;
    window.localStorage.removeItem(mockPendingStorageKey(draft));
    return true;
  } catch { return false; }
}

function readMockPendingResponses(sessionId: string): MockPendingResponse[] | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const storage = window.localStorage;
    const prefix = mockPendingSessionPrefix(sessionId);
    const drafts: MockPendingResponse[] = [];
    const legacyKey = mockPendingStoragePrefix + encodeURIComponent(sessionId);
    for (const getLegacyStorage of [() => window.sessionStorage, () => storage]) {
      try {
        const legacyStorage = getLegacyStorage();
        const legacy = legacyStorage.getItem(legacyKey);
        const parsed = legacy && parseMockPendingResponse(legacy, sessionId, currentMockTabId());
        if (parsed && writeMockPendingResponse(parsed)) legacyStorage.removeItem(legacyKey);
      } catch { /* Preserve readable local drafts when legacy storage is unavailable. */ }
    }
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const value = storage.getItem(key);
      const draft = value && parseMockPendingResponse(value, sessionId);
      if (draft && mockPendingStorageKey(draft) === key) drafts.push(draft);
    }
    return drafts.sort((left, right) => left.order - right.order || left.tabId.localeCompare(right.tabId));
  } catch { return undefined; }
}

export function sameMockResponse(left: MockResponse, right: MockResponse): boolean {
  return JSON.stringify(safeMockResponse(left)) === JSON.stringify(safeMockResponse(right));
}

export function shouldReplaceSavedMockResponse(current: MockResponse, saved: MockResponse): boolean {
  return !sameSavedMockResponse(current, saved);
}

export function sameSavedMockResponse(left: MockResponse, right: MockResponse): boolean {
  return JSON.stringify(safeMockResponse(left, true)) === JSON.stringify(safeMockResponse(right, true));
}

export function preserveSavedMockRecordingRefs(draft: MockResponse, saved: MockResponse): MockResponse {
  return {
    ...draft,
    SPEAKING: draft.SPEAKING.map((item) => {
      const savedItem = saved.SPEAKING.find((candidate) => candidate.exerciseId === item.exerciseId);
      return savedItem?.recordingRef && savedItem.answer === item.answer && savedItem.transcript === item.transcript
        ? { ...item, recordingRef: savedItem.recordingRef }
        : item;
    }),
  };
}

export function mockResponseToSave(current: MockResponse, saved: MockResponse, pending?: MockResponse, event: 'local-change' | 'save-ack' | 'remote-refresh' | 'pagehide' = 'local-change'): MockResponse | null {
  if (event === 'remote-refresh') return null;
  if (event === 'pagehide' && pending) return sameSavedMockResponse(current, pending) ? null : current;
  return sameSavedMockResponse(current, saved) || (pending !== undefined && sameSavedMockResponse(current, pending)) ? null : current;
}

export function mockResponseAfterAcknowledgement(current: MockResponse, submitted: MockResponse, saved: MockResponse): MockResponse | null {
  return sameSavedMockResponse(current, submitted) ? saved : null;
}

function nextMockPendingResponse(sessionId: string, response: MockResponse, baseRevision: number | undefined): { draft: MockPendingResponse; protected: boolean } {
  const tabId = currentMockTabId();
  const orderKey = `${sessionId}:${tabId}`;
  const storedOrder = (readMockPendingResponses(sessionId) ?? []).filter((item) => item.tabId === tabId).reduce((max, item) => Math.max(max, item.order), 0);
  const order = Math.max(mockDraftOrders.get(orderKey) ?? 0, storedOrder) + 1;
  const draft = { sessionId, tabId, baseRevision: baseRevision ?? null, order, response: safeMockResponse(response), protected: false };
  draft.protected = writeMockPendingResponse(draft);
  mockDraftOrders.set(orderKey, order);
  mockDraftProtection.set(orderKey, { order, protected: draft.protected });
  return { draft, protected: draft.protected };
}

function refreshMockPendingBaseRevision(draft: MockPendingResponse, baseRevision: number): MockPendingResponse {
  if (draft.baseRevision === baseRevision) return draft;
  const current = (readMockPendingResponses(draft.sessionId) ?? []).find((item) => sameMockDraft(item, draft));
  const updated = { ...(current ?? draft), baseRevision };
  if (writeMockPendingResponse(updated)) {
    if (current) removeMockPendingResponse(current);
    updated.protected = true;
  } else {
    updated.protected = false;
  }
  mockDraftProtection.set(`${draft.sessionId}:${draft.tabId}`, { order: draft.order, protected: updated.protected });
  return updated;
}

const mockDraftProtectionError = 'Bản nháp Mock mới nhất chưa được bảo vệ vì localStorage không khả dụng hoặc đã đầy.';

function mockSaveError(error: unknown, fallback: string, sessionId: string): string {
  const orderKey = `${sessionId}:${currentMockTabId()}`;
  const protection = mockDraftProtection.get(orderKey);
  const message = error instanceof ApiRequestError && error.code === 'MOCK_STALE_REVISION'
    ? 'Phiên Mock đã thay đổi ở tab khác. Đáp án đang nhập trên tab này vẫn được giữ; hãy sao chép nội dung chưa lưu, rồi tải lại đáp án đã lưu để tiếp tục.'
    : apiErrorMessage(error, fallback);
  return protection && protection.order === mockDraftOrders.get(orderKey) && !protection.protected
    ? `${message} ${mockDraftProtectionError}`
    : message;
}

function acknowledgeMockDraft(draft: MockPendingResponse, response: MockResponse): boolean {
  if (!sameMockResponse(draft.response, response)) return false;
  if (!draft.protected) return true;
  const current = readMockPendingResponses(draft.sessionId)?.find((item) => sameMockDraft(item, draft));
  return Boolean(current && sameMockResponse(current.response, response) && removeMockPendingResponse(current));
}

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
  mockPendingResponses: MockPendingResponse[];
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
  writingPending: boolean;
  dueQueue: DueQueueItem[];
  contentHealth: Record<string, unknown> | null;
  tutorJobCenter: TutorJobCenter | null;
  speakingEvidence: { recordings: SpeakingEvidenceItem[]; shadowing: SpeakingEvidenceItem[] } | null;
  loading: boolean;
  error: string | null;
  loadDashboard: () => Promise<void>;
  loadMockReadiness: (formId?: string) => Promise<void>;
  prepareMockSession: (options?: MockSessionOptions) => Promise<MockSessionSnapshot>;
  startMockSession: (sessionId: string) => Promise<MockSessionSnapshot>;
  loadMockSession: (sessionId: string, refreshRevision?: boolean) => Promise<MockSessionSnapshot>;
  saveMockResponses: (sessionId: string, response: MockResponse, keepalive?: boolean) => Promise<MockSessionSnapshot>;
  submitMockSession: (sessionId: string, response: MockResponse, keepalive?: boolean) => Promise<MockSessionSnapshot>;
  discardMockRecovery: (draft: MockPendingResponse) => boolean;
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
  saveWritingDraft: (sessionId: string, draftNumber: number, response: string) => Promise<WritingDraftSnapshot>;
  reviewWritingAssessment: (id: string, input: LocalAssessmentReviewInput) => Promise<void>;
  calibrateWritingAssessment: (id: string, input: LocalAssessmentReviewInput) => Promise<void>;
  loadPracticeExercise: (skill: Skill) => Promise<void>;
  loadPracticeExercises: (skill: Skill, exerciseIds?: string[]) => Promise<void>;
  loadPracticeLesson: (skill: Skill, exerciseId: string) => Promise<void>;
  submitPracticeAnswer: (skill: Skill, exerciseId: string, input: PracticeAnswerInput) => Promise<PracticeAttemptSnapshot>;
  startDiagnostic: () => Promise<DiagnosticStartSnapshot>;
  completeDiagnostic: (diagnosticId: string, input: DiagnosticSubmitInput) => Promise<DiagnosticResultSnapshot>;
  startDiagnosticRetest: (skill: Skill) => Promise<DiagnosticStartSnapshot>;
  completeDiagnosticRetest: (diagnosticId: string, input: DiagnosticSubmitInput) => Promise<DiagnosticResultSnapshot>;
  loadLatestDiagnostic: () => Promise<void>;
  createDiagnosticStudyPlan: (diagnosticId?: string) => Promise<StudyPlanSnapshot | null>;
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
  submitWriting: (sessionId: string, response: string, draftNumber: number, expectedRevision?: number) => Promise<PracticeResult>;
  sendTutorMessage: (skill: Skill, messages: TutorMessage[]) => Promise<TutorReply>;
};

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  return parseApiResponse<T>(await fetch(url, { headers: { 'content-type': 'application/json' }, ...init }), 'API request failed');
}

async function uploadAudio<T>(url: string, blob: Blob): Promise<T> {
  return parseApiResponse<T>(await fetch(url, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob }), 'Audio upload failed');
}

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
