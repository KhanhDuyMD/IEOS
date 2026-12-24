import type { DashboardSnapshot, DiagnosticResultSnapshot, DiagnosticStartSnapshot, DiagnosticSubmitInput, ErrorPatternSnapshot, MockReadinessSnapshot, MockResponse, MockSessionOptions, MockSessionSnapshot, PracticeAnswerInput, PracticeAttemptSnapshot, PracticeExerciseSnapshot, ProfileUpdate, ProviderConfigInput, ShadowingAttemptSnapshot, ShadowingClipCreateInput, ShadowingClipSnapshot, Skill, StudyPlanSnapshot, TutorMessage, TutorReply, VocabularyItemSnapshot, VocabularyReviewResult, VocabularyReviewSnapshot, WritingAssessment, WritingComparison } from '@ielts/shared';
import { optionalNumber, optionalString, record } from './store-api';
import type { MockPendingResponse } from './store-mock-storage';

export type PracticeResult = {
  sessionId: string;
  wordCount: number;
  assessment: WritingAssessment;
  findings: ErrorPatternSnapshot[] | Array<Record<string, unknown>>;
  feedback: string;
  comparison: WritingComparison | null;
  planId: string;
};

export type ProgressSnapshot = {
  skills: Array<{ skill: string; band: number; target: number; confidence: number }>;
  history: Array<{ skill: string; band: number; createdAt: string }>;
  activity: Array<{ date: string; skill: string; status: string }>;
};

export type TutorPlanRunStatus = 'QUEUED' | 'RUNNING' | 'TUTOR' | 'FALLBACK' | 'FAILED';
export type PlanTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
export type PlanTaskAction = 'start' | 'complete' | 'skip';
export type DiagnosticPlanJob = { status?: unknown; fallbackReason?: unknown; plan?: unknown };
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

export type RemediationSource = 'MOCK' | 'PRACTICE' | 'RECENT';

export type RemediationRequest = {
  source?: RemediationSource;
  sessionId?: string;
  skill?: Skill;
  maxLessons?: number;
};

export type RemediationRecommendedLesson = {
  id: string;
  title: string;
  skill: Skill;
  reason: string;
  exerciseCount: number;
};

export type RemediationWeakSignal = {
  skill: Skill;
  source: 'ATTEMPT' | 'ERROR_PATTERN';
  label: string;
  keywords: string[];
  count: number;
};

export type RemediationPlanResult = {
  diagnosis: string;
  actionSteps: string[];
  recommendedLessons: RemediationRecommendedLesson[];
  weakSignals: RemediationWeakSignal[];
  provider: {
    type: string;
    model: string;
    mode: 'PROVIDER' | 'DETERMINISTIC_FALLBACK';
  };
};

export type AgentRunsSummary = {
  aggregates: AgentRunConsole['aggregates'];
  recentRuns: AgentRunConsole['runs'];
};

export type MockAnalyticsSection = 'LISTENING' | 'READING';
export type MockAnalyticsCounts = {
  correct: number;
  incorrect: number;
  unanswered: number;
  invalid: number;
  total: number;
  accuracy: number | null;
  rateLabel: string;
};
export type MockAnalyticsSummary = MockAnalyticsCounts & { byExerciseType: Array<MockAnalyticsCounts & { exerciseType: string }> };
export type MockAnalyticsHistoryItem = { sessionId: string; status: 'COMPLETED' | 'EXPIRED'; submittedAt: string | null; sections: Record<MockAnalyticsSection, MockAnalyticsSummary> };
export type MockAnalyticsChange = { correctDelta: number; incorrectDelta: number; totalDelta: number; accuracyDelta: number | null };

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

export type ProviderView = ProviderConfigInput & { apiKeyConfigured: boolean };
export type WritingExercise = { id: string; title: string; promptMarkdown: string; skill: string; exerciseType: string };
export type WritingAssessmentReview = { id: string; calibrationStatus: string; evidence: unknown[] };
export type LocalAssessmentReviewInput = {
  reviewer: string;
  note: string;
  provenance: { reference: string; locator?: string; rubricVersion?: string };
};
export type WritingSession = { id: string; status: string; goal: string; startedAt: string | null; exercise: WritingExercise | null; draftNumber: number; response: string; wordCount: number; revision: number; assessment: WritingAssessment | null; findings: Array<Record<string, unknown>>; feedback: string; comparison: WritingComparison | null; assessmentReview: WritingAssessmentReview | null };
export type WritingDraftSnapshot = { sessionId: string; draftNumber: number; revision: number; wordCount: number };
export const skillValues: Skill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
export const tutorPlanRunStatuses: TutorPlanRunStatus[] = ['QUEUED', 'RUNNING', 'TUTOR', 'FALLBACK', 'FAILED'];
export const planTaskStatuses: PlanTaskStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'];
export function isStudyPlanSnapshot(value: unknown): value is StudyPlanSnapshot {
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

export function normalizePlanTaskStatus(value: unknown): PlanTaskStatus | null {
  if (value === 'ACTIVE') return 'IN_PROGRESS';
  return planTaskStatuses.includes(value as PlanTaskStatus) ? value as PlanTaskStatus : null;
}

export function normalizePlanWorkspace(planId: string, value: unknown): PlanWorkspaceSnapshot {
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

export function normalizeProgressReport(value: unknown): ProgressReportSnapshot {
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
export type AppState = {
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
  assessMockSession: (sessionId: string) => Promise<MockSessionSnapshot>;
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
  requestRemediationPlan: (input?: RemediationRequest) => Promise<RemediationPlanResult>;
  fetchAgentRunsSummary: () => Promise<AgentRunsSummary>;
};
