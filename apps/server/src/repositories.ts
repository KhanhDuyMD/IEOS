import type { Prisma, PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  DashboardSnapshot,
  ErrorPatternSnapshot,
  ProfileSnapshot,
  ProfileUpdate,
  ProviderConfigInput,
  PracticeAttemptSnapshot,
  PracticeExerciseSnapshot,
  Skill,
  SkillSnapshot,
  VocabularyInput,
  VocabularyItemSnapshot,
} from '@ielts/shared';
import { calculateOverallBand, compareWritingAssessments, updateErrorMastery, updateVocabularyProgress } from '@ielts/core';
import { config } from './config';
import { diagnosticIdFromPlan, ensureStudyPlan } from './planner-service';
import { searchTutorContext } from './retrieval-service';
import { VocabularyReviewConflictError, ErrorPatternReviewConflictError } from './vocabulary-review-conflict';

const allSkills: PrismaSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
const mockExerciseTypes = ['MOCK_LISTENING', 'MOCK_READING'];
const mockCompositeFormMarker = 'ieos-composite-';
const writingTask2ExerciseId = 'writing-task-2-environment';
const legacyWritingTask2Goal = 'Practice Task 2';
const localDataInitialization = new WeakMap<PrismaClient, Promise<void>>();
const workspaceRoot = process.env.IEOS_ROOT ? path.resolve(process.env.IEOS_ROOT) : path.resolve(__dirname, '../../..');

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function isMockFormId(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return value.toLowerCase().startsWith(mockCompositeFormMarker)
    || /(?:^|[-_])mock(?:[-_]|$)/i.test(value);
}

export function isPracticeEligible(exercise: { exerciseType: string; payloadJson: string; tagsJson?: string; provenanceJson?: string }): boolean {
  if (mockExerciseTypes.includes(exercise.exerciseType)) return false;
  const tags = parseJson<unknown[]>(exercise.tagsJson ?? '[]', []);
  if (tags.some((tag) => typeof tag === 'string' && tag.trim().toLowerCase() === 'mock')) return false;
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson ?? '{}', {});
  return ![payload.formId, payload.sourceFormId, provenance.formId].some(isMockFormId);
}

export class WritingDraftError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export class PracticeExerciseError extends Error {
  readonly status = 404;
  readonly code = 'PRACTICE_EXERCISE_NOT_FOUND';

  constructor() {
    super('Practice exercise not found.');
  }
}

function toProfileSnapshot(profile: {
  id: string;
  displayName: string;
  examType: 'ACADEMIC' | 'GENERAL_TRAINING';
  nativeLanguage: string;
  targetOverallBand: number;
  targetListeningBand: number;
  targetReadingBand: number;
  targetWritingBand: number;
  targetSpeakingBand: number;
  targetDate: Date | null;
}): ProfileSnapshot {
  return {
    id: profile.id,
    displayName: profile.displayName,
    examType: profile.examType,
    nativeLanguage: profile.nativeLanguage,
    targetOverallBand: profile.targetOverallBand,
    targetListeningBand: profile.targetListeningBand,
    targetReadingBand: profile.targetReadingBand,
    targetWritingBand: profile.targetWritingBand,
    targetSpeakingBand: profile.targetSpeakingBand,
    targetDate: profile.targetDate?.toISOString() ?? null,
  };
}

async function initializeLocalData(prisma: PrismaClient): Promise<void> {
  const learner = await prisma.learnerProfile.upsert({
    where: { id: config.learnerId },
    update: {},
    create: { id: config.learnerId, displayName: 'Learner', nativeLanguage: 'Vietnamese' },
  });
  const targets: Record<PrismaSkill, number> = {
    LISTENING: learner.targetListeningBand,
    READING: learner.targetReadingBand,
    WRITING: learner.targetWritingBand,
    SPEAKING: learner.targetSpeakingBand,
    GRAMMAR: learner.targetWritingBand,
    VOCABULARY: learner.targetWritingBand,
  };
  await Promise.all([
    ...allSkills.map((skill) => prisma.skillState.upsert({
      where: { learnerId_skill: { learnerId: learner.id, skill } },
      update: { targetBand: targets[skill] },
      create: { learnerId: learner.id, skill, targetBand: targets[skill] },
    })),
    prisma.modelProfile.upsert({
      where: { id: 'mock-profile' },
      update: {},
      create: {
        id: 'mock-profile',
        learnerId: learner.id,
        name: 'Local Mock',
        providerType: 'MOCK',
        strongModel: 'mock-ielts-examiner',
        fastModel: 'mock-ielts-tutor',
        isActive: true,
      },
    }),
  ]);
}

export function ensureLocalData(prisma: PrismaClient): Promise<void> {
  const current = localDataInitialization.get(prisma);
  if (current) return current;
  const initialization = initializeLocalData(prisma).catch((error) => {
    localDataInitialization.delete(prisma);
    throw error;
  });
  localDataInitialization.set(prisma, initialization);
  return initialization;
}

export async function getProfile(prisma: PrismaClient): Promise<{ profile: ProfileSnapshot; skills: SkillSnapshot[] }> {
  const profile = await prisma.learnerProfile.findUniqueOrThrow({
    where: { id: config.learnerId },
    include: { skills: { orderBy: { skill: 'asc' } } },
  });
  return {
    profile: toProfileSnapshot(profile),
    skills: profile.skills.map((skill) => ({
      skill: skill.skill as Skill,
      estimatedBand: skill.estimatedBand,
      targetBand: skill.targetBand,
      confidence: skill.confidence,
      evidenceCount: skill.evidenceCount,
      lastPracticedAt: skill.lastPracticedAt?.toISOString() ?? null,
    })),
  };
}

export async function updateProfile(prisma: PrismaClient, input: ProfileUpdate): Promise<void> {
  const data = {
    ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
    ...(input.nativeLanguage === undefined ? {} : { nativeLanguage: input.nativeLanguage }),
    ...(input.targetOverallBand === undefined ? {} : { targetOverallBand: input.targetOverallBand }),
    ...(input.targetListeningBand === undefined ? {} : { targetListeningBand: input.targetListeningBand }),
    ...(input.targetReadingBand === undefined ? {} : { targetReadingBand: input.targetReadingBand }),
    ...(input.targetWritingBand === undefined ? {} : { targetWritingBand: input.targetWritingBand }),
    ...(input.targetSpeakingBand === undefined ? {} : { targetSpeakingBand: input.targetSpeakingBand }),
    ...(input.targetDate === undefined ? {} : { targetDate: input.targetDate ? new Date(input.targetDate) : null }),
  };
  await prisma.$transaction(async (tx) => {
    await tx.learnerProfile.update({ where: { id: config.learnerId }, data });
    const targetBySkill: Partial<Record<PrismaSkill, number>> = {
      LISTENING: input.targetListeningBand,
      READING: input.targetReadingBand,
      WRITING: input.targetWritingBand,
      GRAMMAR: input.targetWritingBand,
      VOCABULARY: input.targetWritingBand,
      SPEAKING: input.targetSpeakingBand,
    };
    for (const [skill, targetBand] of Object.entries(targetBySkill)) {
      if (targetBand !== undefined) {
        await tx.skillState.update({ where: { learnerId_skill: { learnerId: config.learnerId, skill: skill as PrismaSkill } }, data: { targetBand } });
      }
    }
  });
}

export async function getProviderConfig(prisma: PrismaClient): Promise<ProviderConfigInput | null> {
  const profile = await prisma.modelProfile.findFirst({ where: { isActive: true }, orderBy: { updatedAt: 'desc' } });
  if (!profile) return null;
  return {
    name: profile.name,
    providerType: profile.providerType,
    baseUrl: profile.baseUrl,
    apiKey: profile.apiKey,
    strongModel: profile.strongModel,
    fastModel: profile.fastModel,
  };
}

export async function saveProviderConfig(prisma: PrismaClient, input: ProviderConfigInput): Promise<void> {
  await prisma.$transaction([
    prisma.modelProfile.updateMany({ where: { isActive: true }, data: { isActive: false } }),
    prisma.modelProfile.upsert({
      where: { id: 'local-provider' },
      update: { ...input, isActive: true, learnerId: config.learnerId },
      create: { id: 'local-provider', ...input, isActive: true, learnerId: config.learnerId },
    }),
  ]);
}

export async function getDashboard(prisma: PrismaClient): Promise<DashboardSnapshot> {
  const [{ profile, skills }, plan] = await Promise.all([getProfile(prisma), ensureStudyPlan(prisma)]);
  const [patterns, sessions] = await Promise.all([
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId, status: { not: 'MASTERED' } }, orderBy: [{ occurrenceCount: 'desc' }, { lastSeenAt: 'desc' }], take: 6 }),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' }, take: 6 }),
  ]);
  const activeErrors: ErrorPatternSnapshot[] = patterns.map((pattern) => {
    const evidence = parseJson<Array<{ sourceExcerpt?: string; correction?: string }>>(pattern.evidenceJson, []);
    return {
      id: pattern.id,
      skill: pattern.skill as Skill,
      category: pattern.category,
      subtype: pattern.subtype,
      occurrenceCount: pattern.occurrenceCount,
      masteryScore: pattern.masteryScore,
      status: pattern.status,
      lastSeenAt: pattern.lastSeenAt.toISOString(),
      sourceExcerpt: evidence[0]?.sourceExcerpt ?? '',
      correction: evidence[0]?.correction ?? '',
    };
  });
  return {
    profile,
    currentOverallBand: calculateOverallBand(skills.filter((item) => ['LISTENING', 'READING', 'WRITING', 'SPEAKING'].includes(item.skill)).map((item) => item.estimatedBand)),
    skills,
    plan: plan
      ? {
          id: plan.id,
          startDate: plan.startDate.toISOString(),
          endDate: plan.endDate.toISOString(),
          rationale: plan.rationaleJson,
          diagnosticId: diagnosticIdFromPlan(plan.allocationJson),
          mode: JSON.parse(plan.allocationJson).find((item: { planMode?: string }) => item.planMode)?.planMode,
          allocations: parseJson(plan.allocationJson, []),
        }
      : null,
    activeErrors,
    recentSessions: sessions.map((session) => ({
      id: session.id,
      skill: session.skill as Skill,
      mode: session.mode,
      status: session.status,
      goal: session.goal,
      completedAt: session.completedAt?.toISOString() ?? null,
    })),
  };
}

function writingAssessmentFromRow(row: { overallBand: number | null; confidence: number; subscoresJson: string }) {
  const scores = parseJson<Record<string, number>>(row.subscoresJson, {});
  return {
    overallBand: row.overallBand ?? 0,
    taskResponse: scores.taskResponse ?? 0,
    coherenceCohesion: scores.coherenceCohesion ?? 0,
    lexicalResource: scores.lexicalResource ?? 0,
    grammaticalRangeAccuracy: scores.grammaticalRangeAccuracy ?? 0,
    confidence: row.confidence,
    strengths: [],
    priorityProblems: [],
    evidence: [],
    recommendedFocus: [],
  };
}

export async function getLatestWritingSession(prisma: PrismaClient) {
  const sessions = await prisma.studySession.findMany({
    where: {
      learnerId: config.learnerId,
      skill: 'WRITING',
      mode: 'PRACTICE',
      studyPlanId: null,
      OR: [
        { metadataJson: { contains: writingTask2ExerciseId } },
        { goal: legacyWritingTask2Goal },
      ],
    },
    orderBy: { createdAt: 'desc' },
    include: {
      writingSubmissions: { orderBy: { draftNumber: 'asc' } },
      assessments: { where: { assessmentType: 'WRITING' }, orderBy: { draftNumber: 'asc' } },
    },
  });
  const session = sessions.find((candidate) => {
    const metadata = parseJson<{ exerciseId?: string }>(candidate.metadataJson, {});
    return metadata.exerciseId === writingTask2ExerciseId
      || (candidate.goal === legacyWritingTask2Goal && metadata.exerciseId === undefined);
  });
  if (!session) return null;
  const metadata = parseJson<{ exerciseId?: string }>(session.metadataJson, {});
  const exercise = metadata.exerciseId ? await prisma.exercise.findUnique({ where: { id: metadata.exerciseId } }) : null;
  const latestSubmission = session.writingSubmissions.at(-1);
  const draftNumber = latestSubmission?.draftNumber ?? 1;
  const latestAssessment = session.assessments.find((a) => (a.draftNumber ?? 1) === draftNumber);

  const draft1Assessment = session.assessments.find((a) => (a.draftNumber ?? 1) === 1);
  const draft2Assessment = session.assessments.find((a) => a.draftNumber === 2);

  const isDraft2Unassessed = draftNumber === 2 && !draft2Assessment;
  const assessment = isDraft2Unassessed ? null : (latestAssessment ? writingAssessmentFromRow(latestAssessment) : null);
  const assessmentReview = isDraft2Unassessed ? null : (latestAssessment
    ? {
        id: latestAssessment.id,
        calibrationStatus: latestAssessment.calibrationStatus ?? 'UNGRADED',
        evidence: parseJson<unknown[]>(latestAssessment.evidenceJson ?? '[]', []),
      }
    : null);
  let comparison = null;
  if (draft1Assessment && draft2Assessment && draftNumber === 2) {
    const before = writingAssessmentFromRow(draft1Assessment);
    const after = writingAssessmentFromRow(draft2Assessment);
    const beforeFindings = parseJson<Array<{ fingerprint?: string }>>(draft1Assessment.findingsJson, []).map((item) => item.fingerprint ?? '').filter(Boolean);
    const afterFindings = parseJson<Array<{ fingerprint?: string }>>(draft2Assessment.findingsJson, []).map((item) => item.fingerprint ?? '').filter(Boolean);
    comparison = compareWritingAssessments(before, after, beforeFindings, afterFindings);
  }
  return {
    id: session.id,
    status: session.status,
    goal: session.goal,
    startedAt: session.startedAt?.toISOString() ?? null,
    exercise: exercise ? { id: exercise.id, title: exercise.title, promptMarkdown: exercise.promptMarkdown, skill: exercise.skill, exerciseType: exercise.exerciseType } : null,
    draftNumber: latestSubmission?.draftNumber ?? 1,
    response: latestSubmission?.response ?? '',
    wordCount: latestSubmission?.wordCount ?? 0,
    revision: latestSubmission?.revision ?? 0,
    assessment,
    findings: isDraft2Unassessed ? [] : (latestAssessment ? parseJson(latestAssessment.findingsJson, []) : []),
    feedback: isDraft2Unassessed ? '' : (latestAssessment?.feedbackMarkdown ?? ''),
    tutorFeedback: isDraft2Unassessed ? '' : (latestAssessment?.tutorFeedbackMarkdown ?? ''),
    assessmentReview,
    examinerEstimate: isDraft2Unassessed ? null : (latestAssessment
      ? {
          status: latestAssessment.calibrationStatus ?? 'UNGRADED',
          band: latestAssessment.overallBand,
          confidence: latestAssessment.confidence,
          evidence: parseJson(latestAssessment.evidenceJson ?? '[]', []),
          provider: latestAssessment.modelProvider,
          model: latestAssessment.modelName,
          promptVersion: latestAssessment.promptVersion,
        }
      : null),
    comparison,
  };
}

export async function saveWritingDraft(
  prisma: PrismaClient,
  input: { sessionId: string; draftNumber: number; response: string; expectedRevision: number },
) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.studySession.findFirst({
      where: { id: input.sessionId, learnerId: config.learnerId, skill: 'WRITING', mode: 'PRACTICE' },
      select: { id: true, goal: true, metadataJson: true, status: true },
    });
    if (!session) throw new WritingDraftError(404, 'WRITING_SESSION_NOT_FOUND', 'Writing session not found.');
    const where = { sessionId_draftNumber: { sessionId: input.sessionId, draftNumber: input.draftNumber } };
    const [current, assessment] = await Promise.all([
      tx.writingSubmission.findUnique({ where }),
      tx.assessment.findUnique({ where, select: { id: true } }),
    ]);
    if (assessment) throw new WritingDraftError(409, 'WRITING_DRAFT_ALREADY_ASSESSED', 'Writing draft has already been assessed.');
    if (!['CREATED', 'ACTIVE', 'WAITING_FOR_USER', 'FAILED'].includes(session.status)) {
      if (session.status !== 'COMPLETED' || input.draftNumber !== 2) {
        throw new WritingDraftError(409, 'WRITING_DRAFT_SESSION_CLOSED', 'Writing draft can no longer be changed.');
      }
      const firstAssessment = await tx.assessment.findFirst({ where: { sessionId: input.sessionId, assessmentType: 'WRITING', draftNumber: 1 }, select: { id: true } });
      if (!firstAssessment) throw new WritingDraftError(409, 'WRITING_DRAFT_PREREQUISITE_REQUIRED', 'Draft 1 must be assessed before Draft 2.');
    }
    if (current && current.revision !== input.expectedRevision || !current && input.expectedRevision !== 0) {
      throw new WritingDraftError(409, 'WRITING_DRAFT_STALE_REVISION', 'Writing draft changed in another tab. Copy your unsaved text, then reload the saved draft before continuing.');
    }
    if (session.status === 'FAILED') {
      if (!current || current.response !== input.response) {
        throw new WritingDraftError(409, 'WRITING_DRAFT_FAILED_RETRY_MISMATCH', 'Failed Writing submissions can only retry the saved response.');
      }
      return { sessionId: input.sessionId, draftNumber: input.draftNumber, revision: current.revision, wordCount: current.wordCount };
    }

    const metadata = parseJson<{ exerciseId?: string }>(session.metadataJson, {});
    const exercise = metadata.exerciseId
      ? await tx.exercise.findUnique({ where: { id: metadata.exerciseId }, select: { exerciseType: true, promptMarkdown: true } })
      : null;
    const wordCount = input.response.trim().split(/\s+/).filter(Boolean).length;
    const revision = input.expectedRevision + 1;
    if (current) {
      const updated = await tx.writingSubmission.updateMany({
        where: { sessionId: input.sessionId, draftNumber: input.draftNumber, revision: input.expectedRevision },
        data: { response: input.response, wordCount, revision },
      });
      if (updated.count !== 1) throw new WritingDraftError(409, 'WRITING_DRAFT_STALE_REVISION', 'Writing draft changed in another tab. Copy your unsaved text, then reload the saved draft before continuing.');
    } else {
      try {
        await tx.writingSubmission.create({
          data: {
            sessionId: input.sessionId,
            taskType: exercise?.exerciseType ?? 'TASK_2',
            prompt: exercise?.promptMarkdown ?? session.goal,
            response: input.response,
            wordCount,
            draftNumber: input.draftNumber,
            revision,
          },
        });
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'P2002') {
          throw new WritingDraftError(409, 'WRITING_DRAFT_STALE_REVISION', 'Writing draft changed in another tab. Copy your unsaved text, then reload the saved draft before continuing.');
        }
        throw error;
      }
    }
    return { sessionId: input.sessionId, draftNumber: input.draftNumber, revision, wordCount };
  });
}

export async function recoverExpiredWritingAssessments(prisma: PrismaClient, now = new Date()): Promise<number> {
  const sessions = await prisma.studySession.findMany({
    where: { learnerId: config.learnerId, skill: 'WRITING', mode: 'PRACTICE', status: 'ASSESSING' },
    select: { id: true, metadataJson: true },
  });
  let recovered = 0;
  for (const session of sessions) {
    const metadata = parseJson<Record<string, unknown>>(session.metadataJson, {});
    const lease = metadata.writingAssessmentLease;
    if (!lease || typeof lease !== 'object' || Array.isArray(lease)) continue;
    const { token, expiresAt } = lease as { token?: unknown; expiresAt?: unknown };
    const expiry = typeof expiresAt === 'string' ? Date.parse(expiresAt) : Number.NaN;
    if (typeof token !== 'string' || !token || !Number.isFinite(expiry) || expiry > now.getTime()) continue;
    const recoveredMetadata = { ...metadata };
    delete recoveredMetadata.writingAssessmentLease;
    const result = await prisma.studySession.updateMany({
      where: { id: session.id, status: 'ASSESSING', metadataJson: session.metadataJson },
      data: { status: 'FAILED', summary: 'Writing assessment interrupted; saved response is ready to retry.', metadataJson: JSON.stringify(recoveredMetadata) },
    });
    recovered += result.count;
  }
  return recovered;
}

export async function getWritingExercise(prisma: PrismaClient) {
  return prisma.exercise.upsert({
    where: { id: writingTask2ExerciseId },
    update: {},
    create: {
      id: writingTask2ExerciseId,
      skill: 'WRITING',
      exerciseType: 'TASK_2',
      title: 'Environment and individual responsibility',
      promptMarkdown: 'Some people believe that individuals cannot do much to improve the environment. Others argue that individual action is essential. Discuss both views and give your own opinion.',
      difficulty: 6.5,
      source: 'SYSTEM',
      tagsJson: '["task-2","opinion","environment"]',
    },
  });
}

function practicePlaceholder(exerciseType: string, hasOptions: boolean): string {
  if (hasOptions) return 'Chọn một đáp án…';
  if (exerciseType === 'speaking-prompt') return 'Nhập câu trả lời 15–25 giây bằng English…';
  return 'Nhập đáp án…';
}

function exerciseMedia(value: unknown): PracticeExerciseSnapshot['media'] {
  if (!value || typeof value !== 'object') return undefined;
  const media = value as Record<string, unknown>;
  if (!['audio', 'audio-script', 'passage'].includes(String(media.kind)) || typeof media.transcript !== 'string') return undefined;
  return {
    kind: media.kind as 'audio' | 'audio-script' | 'passage',
    url: typeof media.url === 'string' ? media.url : null,
    transcript: media.transcript,
    ...(typeof media.startMs === 'number' ? { startMs: media.startMs } : {}),
    ...(typeof media.endMs === 'number' ? { endMs: media.endMs } : {}),
  };
}

function practiceExerciseSnapshot(exercise: {
  id: string;
  title: string;
  skill: PrismaSkill;
  exerciseType: string;
  promptMarkdown: string;
  payloadJson: string;
  lesson: { title: string; bodyMarkdown: string; objectivesJson: string } | null;
}): PracticeExerciseSnapshot {
  const payload = parseJson<{ options?: unknown; explanation?: string; metadata?: { media?: unknown } }>(exercise.payloadJson, {});
  const options = Array.isArray(payload.options) ? payload.options.filter((item): item is string => typeof item === 'string') : [];
  return {
    id: exercise.id,
    title: exercise.title,
    skill: exercise.skill as Skill,
    exerciseType: exercise.exerciseType,
    promptMarkdown: exercise.promptMarkdown,
    options,
    explanation: payload.explanation ?? '',
    placeholder: practicePlaceholder(exercise.exerciseType, options.length > 0),
    media: exerciseMedia(payload.metadata?.media),
    lesson: exercise.lesson
      ? {
          title: exercise.lesson.title,
          bodyMarkdown: exercise.lesson.bodyMarkdown,
          objectives: parseJson<string[]>(exercise.lesson.objectivesJson, []),
        }
      : null,
  };
}

export async function getPracticeExercises(prisma: PrismaClient, skill: PrismaSkill): Promise<PracticeExerciseSnapshot[]> {
  const exercises = await prisma.exercise.findMany({
    where: {
      skill,
      source: 'USER_IMPORTED',
      exerciseType: { notIn: mockExerciseTypes },
      NOT: { payloadJson: { contains: mockCompositeFormMarker } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { lesson: true },
  });
  const preferredTypes = skill === 'SPEAKING'
    ? ['speaking-prompt', 'mcq', 'short-answer']
    : ['mcq', 'short-answer', 'error-correction', 'speaking-prompt'];
  return exercises
    .filter(isPracticeEligible)
    .sort((left, right) => {
      const leftRank = preferredTypes.indexOf(left.exerciseType);
      const rightRank = preferredTypes.indexOf(right.exerciseType);
      return (leftRank < 0 ? preferredTypes.length : leftRank) - (rightRank < 0 ? preferredTypes.length : rightRank);
    })
    .map(practiceExerciseSnapshot);
}

export async function getPracticeExercise(prisma: PrismaClient, skill: PrismaSkill): Promise<PracticeExerciseSnapshot> {
  const exercises = await getPracticeExercises(prisma, skill);
  const exercise = exercises[0];
  if (!exercise) throw new PracticeExerciseError();
  return exercise;
}

export async function getPracticeExerciseLesson(prisma: PrismaClient, skill: PrismaSkill, exerciseId: string): Promise<PracticeExerciseSnapshot['lesson']> {
  const exercise = await prisma.exercise.findFirst({
    where: {
      id: exerciseId,
      skill,
      source: 'USER_IMPORTED',
      exerciseType: { notIn: mockExerciseTypes },
      NOT: { payloadJson: { contains: mockCompositeFormMarker } },
    },
    include: { lesson: true },
  });
  if (!exercise || !isPracticeEligible(exercise)) throw new PracticeExerciseError();
  if (exercise.lesson) {
    return {
      title: exercise.lesson.title,
      bodyMarkdown: exercise.lesson.bodyMarkdown,
      objectives: parseJson<string[]>(exercise.lesson.objectivesJson, []),
    };
  }

  const citations = await searchTutorContext(prisma, `${exercise.title}\n${exercise.promptMarkdown}`, skill, 3);
  if (!citations.length) return null;
  const bodyMarkdown = [
    '## Kiến thức tham khảo từ kho tài liệu local',
    'Bài này chưa có lesson gắn trực tiếp. Đọc các đoạn nguồn đã xác minh trước khi làm bài.',
    ...citations.map((citation) => [
      `### ${citation.sourceTitle}`,
      citation.locator ? `Vị trí: ${citation.locator}` : '',
      `> ${citation.quote.replaceAll('\n', ' ')}`,
    ].filter(Boolean).join('\n')),
  ].join('\n\n');
  const first = citations[0]!;
  return {
    title: `Học trước: ${exercise.title}`,
    bodyMarkdown,
    objectives: ['Nắm ý chính từ nguồn local trước khi trả lời.', 'Đối chiếu câu hỏi với nguồn tham khảo.'],
    sourceTitle: first.sourceTitle,
    sourcePath: first.sourcePath,
    locator: first.locator,
    referenceOnly: true,
  };
}

export async function submitPracticeAttempt(
  prisma: PrismaClient,
  skill: PrismaSkill,
  exerciseId: string,
  answer: string,
  sessionId?: string,
): Promise<PracticeAttemptSnapshot> {
  const exercise = await prisma.exercise.findFirst({
    where: { id: exerciseId, skill, source: 'USER_IMPORTED' },
  });
  if (!exercise || !isPracticeEligible(exercise)) throw new PracticeExerciseError();
  const answerKey = parseJson<{ answer?: unknown; acceptedAnswers?: unknown }>(exercise.answerKeyJson, {});
  const payload = parseJson<{ options?: unknown; explanation?: string; metadata?: unknown }>(exercise.payloadJson, {});
  const contentMetadata = payload.metadata && typeof payload.metadata === 'object' && !Array.isArray(payload.metadata)
    ? payload.metadata as Record<string, unknown>
    : {};
  const answerMetadata = contentMetadata.answerKey && typeof contentMetadata.answerKey === 'object' && !Array.isArray(contentMetadata.answerKey)
    ? contentMetadata.answerKey as Record<string, unknown>
    : {};
  const answerKind = answerMetadata.kind;
  const options = Array.isArray(payload.options) ? payload.options.filter((option): option is string => typeof option === 'string') : [];
  const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const mapMcqOption = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const normalizedValue = normalize(value);
    const label = normalizedValue.match(/^([a-z])\.?$/)?.[1];
    if (label) {
      const labeledOptions = options.filter((option) => option.trim().match(/^([a-z])[.)]\s*/i)?.[1]?.toLowerCase() === label);
      return labeledOptions.length === 1 ? normalize(labeledOptions[0]!) : null;
    }
    const exactOptions = options.filter((option) => normalize(option) === normalizedValue);
    return exactOptions.length === 1 ? normalize(exactOptions[0]!) : null;
  };
  const type = exercise.exerciseType.toLowerCase();
  const isOpenResponse = ['speaking-prompt', 'writing-prompt'].includes(type)
    || (['WRITING', 'SPEAKING'].includes(exercise.skill) && !['mcq', 'short-answer'].includes(type));
  const isUnsupportedResponse = type.includes('matching') || type.includes('rubric');
  const acceptedAnswers = [
    ...(typeof answerKey.answer === 'string' ? [answerKey.answer] : []),
    ...(Array.isArray(answerKey.acceptedAnswers)
      ? answerKey.acceptedAnswers.filter((item): item is string => typeof item === 'string')
      : []),
  ];
  const isCorrect = isOpenResponse || isUnsupportedResponse
    ? null
    : type === 'mcq'
      ? (() => {
          const expected = mapMcqOption(answerKey.answer);
          const submitted = mapMcqOption(answer);
          return expected === null || submitted === null ? null : expected === submitted;
        })()
      : type === 'short-answer'
        ? Array.isArray(answerKey.answer)
          ? answerKey.answer.length === 0 || answerKey.answer.some((item) => typeof item !== 'string')
            ? null
            : answerKind === 'accepted'
              ? answerKey.answer.some((item) => normalize(item as string) === normalize(answer))
              : answerKind === 'exact'
                ? (() => {
                    // shortcut: literal semicolons cannot appear within a part, add escaping if such keys are introduced.
                    const parts = answer.split(';');
                    return parts.length === answerKey.answer.length
                      && answerKey.answer.every((item, index) => normalize(parts[index]!) === normalize(item as string));
                  })()
                : null
          : acceptedAnswers.length ? acceptedAnswers.some((item) => normalize(item) === normalize(answer)) : null
        : typeof answerKey.answer === 'string' ? normalize(answer) === normalize(answerKey.answer) : null;
  const feedback = isCorrect === null
    ? 'Đã lưu câu trả lời. Gửi câu trả lời cho tutor để nhận feedback chi tiết.'
    : isCorrect
      ? `Chính xác. ${parseJson<{ explanation?: string }>(exercise.payloadJson, {}).explanation ?? ''}`
      : `Chưa đúng. ${parseJson<{ explanation?: string }>(exercise.payloadJson, {}).explanation ?? 'Xem lại câu hỏi và thử lại.'}`;
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    let session: { id: string };
    let draftNumber = 1;
    if (sessionId !== undefined) {
      const linkedSession = await tx.studySession.findFirst({
        where: { id: sessionId, learnerId: config.learnerId, status: 'ACTIVE' },
        select: { id: true, skill: true, mode: true, studyPlanId: true, metadataJson: true },
      });
      if (!linkedSession?.studyPlanId || linkedSession.skill !== skill) throw new PracticeExerciseError();
      const sessionMetadata = parseJson<{ planTaskId?: unknown; exerciseIds?: unknown }>(linkedSession.metadataJson, {});
      const plan = await tx.studyPlan.findFirst({
        where: { id: linkedSession.studyPlanId, learnerId: config.learnerId, status: 'ACTIVE' },
      });
      const allocations = plan ? parseJson<Array<{
        taskId?: unknown;
        taskStatus?: unknown;
        skill?: unknown;
        lesson?: unknown;
        exercises?: unknown;
      }>>(plan.allocationJson, []) : [];
      const task = allocations.find((allocation) => allocation.taskId === sessionMetadata.planTaskId);
      const mode = task?.lesson ? 'LEARN' : 'PRACTICE';
      const taskContainsExercise = Array.isArray(task?.exercises)
        && task.exercises.some((item) => Boolean(item) && typeof item === 'object' && 'id' in item && item.id === exercise.id);
      if (!plan || !task || task.taskStatus !== 'ACTIVE' || task.skill !== skill || linkedSession.mode !== mode
        || !Array.isArray(sessionMetadata.exerciseIds) || !sessionMetadata.exerciseIds.includes(exercise.id) || !taskContainsExercise) {
        throw new PracticeExerciseError();
      }
      const claim = await tx.studySession.updateMany({
        where: {
          id: linkedSession.id,
          learnerId: config.learnerId,
          studyPlanId: linkedSession.studyPlanId,
          skill,
          mode,
          status: 'ACTIVE',
          metadataJson: linkedSession.metadataJson,
        },
        data: { status: 'ACTIVE' },
      });
      if (claim.count !== 1) throw new PracticeExerciseError();
      const planClaim = await tx.studyPlan.updateMany({
        where: { id: plan.id, learnerId: config.learnerId, status: 'ACTIVE', allocationJson: plan.allocationJson },
        data: { allocationJson: plan.allocationJson },
      });
      if (planClaim.count !== 1) throw new PracticeExerciseError();
      session = linkedSession;
      const latestAttempt = await tx.attempt.findFirst({ where: { sessionId: session.id }, orderBy: { draftNumber: 'desc' }, select: { draftNumber: true } });
      draftNumber = (latestAttempt?.draftNumber ?? 0) + 1;
    } else {
      session = await tx.studySession.create({
        data: {
          learnerId: config.learnerId,
          skill,
          mode: 'PRACTICE',
          goal: exercise.title,
          status: 'COMPLETED',
          startedAt: now,
          completedAt: now,
          durationSeconds: 0,
          summary: feedback,
          metadataJson: JSON.stringify({ exerciseId: exercise.id, imported: true }),
        },
      });
    }
    const attempt = await tx.attempt.create({
      data: {
        sessionId: session.id,
        exerciseId: exercise.id,
        answerText: answer,
        answerJson: JSON.stringify({ answer }),
        isCorrect,
        submittedAt: now,
        startedAt: now,
        draftNumber,
      },
    });
    return { attemptId: attempt.id, sessionId: session.id, isCorrect, feedback };
  });
}

export async function startWritingSession(prisma: PrismaClient) {
  const exercise = await getWritingExercise(prisma);
  return prisma.studySession.create({
    data: {
      learnerId: config.learnerId,
      skill: 'WRITING',
      mode: 'PRACTICE',
      goal: 'Develop one clear Task 2 response with supported ideas',
      status: 'WAITING_FOR_USER',
      startedAt: new Date(),
      metadataJson: JSON.stringify({ exerciseId: exercise.id }),
    },
    select: { id: true, goal: true, status: true, startedAt: true },
  });
}

export async function getErrorPatterns(prisma: PrismaClient): Promise<ErrorPatternSnapshot[]> {
  const patterns = await prisma.errorPattern.findMany({ where: { learnerId: config.learnerId }, orderBy: { lastSeenAt: 'desc' }, take: 50 });
  return patterns.map((pattern) => {
    const evidence = parseJson<Array<{ sourceExcerpt?: string; correction?: string }>>(pattern.evidenceJson, []);
    return {
      id: pattern.id,
      skill: pattern.skill as Skill,
      category: pattern.category,
      subtype: pattern.subtype,
      occurrenceCount: pattern.occurrenceCount,
      masteryScore: pattern.masteryScore,
      status: pattern.status,
      lastSeenAt: pattern.lastSeenAt.toISOString(),
      sourceExcerpt: evidence[0]?.sourceExcerpt ?? '',
      correction: evidence[0]?.correction ?? '',
    };
  });
}

export async function reviewErrorPattern(prisma: PrismaClient, id: string, correct: boolean) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const pattern = await prisma.errorPattern.findFirst({ where: { id, learnerId: config.learnerId } });
    if (!pattern) throw new Error('Error pattern not found');
    const next = updateErrorMastery(pattern.masteryScore, pattern.status, correct);
    const days = correct ? (next.status === 'MASTERED' ? 14 : 3) : 1;
    const nextReviewAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const update = await prisma.errorPattern.updateMany({
      where: {
        id: pattern.id,
        learnerId: config.learnerId,
        masteryScore: pattern.masteryScore,
        status: pattern.status,
        nextReviewAt: pattern.nextReviewAt,
        updatedAt: pattern.updatedAt,
      },
      data: { masteryScore: next.masteryScore, status: next.status, nextReviewAt },
    });
    if (update.count === 1) {
      return { id: pattern.id, masteryScore: next.masteryScore, status: next.status, nextReviewAt };
    }
  }
  throw new ErrorPatternReviewConflictError();
}

function vocabularySnapshot(item: { id: string; lemma: string; definition: string; partOfSpeech: string | null; status: 'RECOGNISED' | 'UNDERSTOOD' | 'RETRIEVABLE' | 'USABLE' | 'MASTERED'; masteryScore: number; timesSeen: number; timesRecalled: number; nextReviewAt: Date | null }): VocabularyItemSnapshot {
  return { id: item.id, lemma: item.lemma, definition: item.definition, partOfSpeech: item.partOfSpeech, status: item.status, masteryScore: item.masteryScore, timesSeen: item.timesSeen, timesRecalled: item.timesRecalled, nextReviewAt: item.nextReviewAt?.toISOString() ?? null };
}

export async function getVocabulary(prisma: PrismaClient): Promise<VocabularyItemSnapshot[]> {
  const items = await prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId }, orderBy: [{ nextReviewAt: 'asc' }, { updatedAt: 'desc' }], take: 100 });
  return items.map(vocabularySnapshot);
}

export async function addVocabulary(prisma: PrismaClient, input: VocabularyInput, source = 'manual'): Promise<VocabularyItemSnapshot> {
  const lemma = input.lemma.toLowerCase();
  const item = await prisma.vocabularyItem.upsert({
    where: { learnerId_lemma: { learnerId: config.learnerId, lemma } },
    update: { timesSeen: { increment: 1 }, lastSeenAt: new Date(), metadataJson: JSON.stringify({ source }) },
    create: { learnerId: config.learnerId, lemma, definition: input.definition, partOfSpeech: input.partOfSpeech, timesSeen: 1, lastSeenAt: new Date(), metadataJson: JSON.stringify({ source }) },
  });
  return vocabularySnapshot(item);
}

const commonWords = new Set('about after again against almost among because before being between could every from have into might other should their there these those through under which while without'.split(' '));

export async function extractVocabulary(prisma: PrismaClient, text: string): Promise<VocabularyItemSnapshot[]> {
  const words = [...new Set((text.toLowerCase().match(/[a-z]{7,}/g) ?? []).filter((word) => !commonWords.has(word)))].slice(0, 8);
  const items: VocabularyItemSnapshot[] = [];
  for (const lemma of words) items.push(await addVocabulary(prisma, { lemma, definition: 'Review meaning in the source context.' }, 'text-extraction'));
  return items;
}

export async function reviewVocabulary(prisma: PrismaClient, id: string, recalled: boolean, used: boolean): Promise<VocabularyItemSnapshot> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const item = await prisma.vocabularyItem.findFirst({ where: { id, learnerId: config.learnerId } });
    if (!item) throw new Error('Vocabulary item not found');
    const next = updateVocabularyProgress(item.status, item.masteryScore, recalled, used);
    const intervalDays = next.status === 'MASTERED' ? 21 : recalled ? 3 : 1;
    const nextReviewAt = new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000);
    const update = await prisma.vocabularyItem.updateMany({
      where: {
        id: item.id,
        learnerId: config.learnerId,
        status: item.status,
        masteryScore: item.masteryScore,
        timesRecalled: item.timesRecalled,
        timesUsedWriting: item.timesUsedWriting,
        nextReviewAt: item.nextReviewAt,
        updatedAt: item.updatedAt,
      },
      data: { status: next.status, masteryScore: next.masteryScore, timesRecalled: recalled ? { increment: 1 } : undefined, timesUsedWriting: used ? { increment: 1 } : undefined, nextReviewAt },
    });
    if (update.count === 1) {
      return vocabularySnapshot({
        ...item,
        status: next.status,
        masteryScore: next.masteryScore,
        timesRecalled: item.timesRecalled + (recalled ? 1 : 0),
        nextReviewAt,
      });
    }
  }
  throw new VocabularyReviewConflictError();
}

export async function getProgress(prisma: PrismaClient) {
  const [skills, historyRows, sessions] = await Promise.all([
    prisma.skillState.findMany({ where: { learnerId: config.learnerId }, orderBy: { skill: 'asc' } }),
    prisma.skillAssessmentHistory.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);
  const history = historyRows.reverse();
  return {
    skills: skills.map((skill) => ({ skill: skill.skill as Skill, band: skill.estimatedBand, target: skill.targetBand, confidence: skill.confidence })),
    history: history.map((item) => ({ skill: item.skill as Skill, band: item.band, createdAt: item.createdAt.toISOString() })),
    activity: sessions.map((session) => ({ date: session.createdAt.toISOString(), skill: session.skill as Skill, status: session.status })),
  };
}

export async function exportBackup(prisma: PrismaClient | Prisma.TransactionClient) {
  // ModelProfile stays out because it can hold provider API keys and private base URLs.
  const [profile, skills, history, plans, sessions, attempts, recordings, errorEvents, errorPatterns, vocabulary, memories, shadowingClips, agentRuns, mockSectionTimings] = await Promise.all([
    prisma.learnerProfile.findUniqueOrThrow({ where: { id: config.learnerId }, select: { id: true, displayName: true, examType: true, nativeLanguage: true, targetOverallBand: true, targetListeningBand: true, targetReadingBand: true, targetWritingBand: true, targetSpeakingBand: true, targetDate: true } }),
    prisma.skillState.findMany({ where: { learnerId: config.learnerId } }),
    prisma.skillAssessmentHistory.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.studyPlan.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId }, include: { writingSubmissions: true, assessments: true, attempts: true, recordings: true }, orderBy: { createdAt: 'asc' } }),
    prisma.attempt.findMany({ where: { session: { learnerId: config.learnerId } }, orderBy: { submittedAt: 'asc' } }),
    prisma.speakingRecording.findMany({ where: { session: { learnerId: config.learnerId } }, orderBy: { createdAt: 'asc' } }),
    prisma.errorEvent.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.memoryItem.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.shadowingClip.findMany({ where: { learnerId: config.learnerId }, include: { attempts: true }, orderBy: { createdAt: 'asc' } }),
    prisma.agentRun.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'asc' } }),
    prisma.mockSectionTiming.findMany({
      where: { session: { learnerId: config.learnerId } },
      orderBy: [{ enteredAt: 'asc' }, { id: 'asc' }],
    }),
  ]);
  return { exportedAt: new Date().toISOString(), profile, skills, history, plans, sessions, attempts, recordings, errorEvents, errorPatterns, vocabulary, memories, shadowingClips, agentRuns, mockSectionTimings };
}

export async function resetLearningProgressData(tx: Prisma.TransactionClient) {
  const plans = await tx.studyPlan.deleteMany({ where: { learnerId: config.learnerId } });
  const sessions = await tx.studySession.deleteMany({ where: { learnerId: config.learnerId } });
  const [histories, errorPatterns, vocabulary, memories] = await Promise.all([
    tx.skillAssessmentHistory.deleteMany({ where: { learnerId: config.learnerId } }),
    tx.errorPattern.deleteMany({ where: { learnerId: config.learnerId } }),
    tx.vocabularyItem.deleteMany({ where: { learnerId: config.learnerId } }),
    tx.memoryItem.deleteMany({ where: { learnerId: config.learnerId } }),
  ]);
  const skills = await tx.skillState.updateMany({
    where: { learnerId: config.learnerId },
    data: { estimatedBand: 5, confidence: 0.2, evidenceCount: 0, lastPracticedAt: null, lastAssessedAt: null },
  });
  return { plans: plans.count, sessions: sessions.count, histories: histories.count, errorPatterns: errorPatterns.count, vocabulary: vocabulary.count, memories: memories.count, skills: skills.count };
}

export async function resetLearningProgress(prisma: PrismaClient) {
  const { backupPath, deleted } = await prisma.$transaction(async (tx) => {
    // The no-op write takes SQLite's write lock before any backup reads.
    await tx.$executeRaw`UPDATE "LearnerProfile" SET "id" = "id" WHERE "id" = ${config.learnerId}`;
    const backup = await exportBackup(tx);
    const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
    const backupPath = path.join('data', 'backups', `learning-reset-${timestamp}-${randomUUID()}.json`);
    const absoluteBackupPath = path.join(workspaceRoot, backupPath);
    const stagedBackupPath = `${absoluteBackupPath}.tmp`;
    await mkdir(path.dirname(absoluteBackupPath), { recursive: true });
    try {
      await writeFile(stagedBackupPath, JSON.stringify(backup, null, 2), { encoding: 'utf8', flag: 'wx', flush: true });
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
        await unlink(stagedBackupPath).catch(() => undefined);
      }
      throw error;
    }
    try {
      await rename(stagedBackupPath, absoluteBackupPath);
    } catch (error) {
      await unlink(stagedBackupPath).catch(() => undefined);
      throw error;
    }
    const deleted = await resetLearningProgressData(tx);
    return { backupPath, deleted };
  }, { timeout: 30_000 });
  return { resetAt: new Date().toISOString(), backupPath, deleted };
}
