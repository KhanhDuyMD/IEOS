import type { Prisma, PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import { mkdir, writeFile } from 'node:fs/promises';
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

const allSkills: PrismaSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];
const localDataInitialization = new WeakMap<PrismaClient, Promise<void>>();
const workspaceRoot = process.env.IEOS_ROOT ? path.resolve(process.env.IEOS_ROOT) : path.resolve(__dirname, '../../..');

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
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
  const session = await prisma.studySession.findFirst({
    where: { learnerId: config.learnerId, skill: 'WRITING', mode: 'PRACTICE' },
    orderBy: { createdAt: 'desc' },
    include: {
      writingSubmissions: { orderBy: { draftNumber: 'asc' } },
      assessments: { where: { assessmentType: 'WRITING' }, orderBy: { draftNumber: 'asc' } },
    },
  });
  if (!session) return null;
  const metadata = parseJson<{ exerciseId?: string }>(session.metadataJson, {});
  const exercise = metadata.exerciseId ? await prisma.exercise.findUnique({ where: { id: metadata.exerciseId } }) : null;
  const latestSubmission = session.writingSubmissions.at(-1);
  const latestAssessment = session.assessments.at(-1);
  const assessment = latestAssessment ? writingAssessmentFromRow(latestAssessment) : null;
  const assessmentReview = latestAssessment
    ? {
        id: latestAssessment.id,
        calibrationStatus: latestAssessment.calibrationStatus ?? 'UNGRADED',
        evidence: parseJson<unknown[]>(latestAssessment.evidenceJson ?? '[]', []),
      }
    : null;
  let comparison = null;
  if (session.assessments.length > 1) {
    const before = writingAssessmentFromRow(session.assessments[0]!);
    const beforeFindings = parseJson<Array<{ fingerprint?: string }>>(session.assessments[0]!.findingsJson, []).map((item) => item.fingerprint ?? '').filter(Boolean);
    const afterFindings = parseJson<Array<{ fingerprint?: string }>>(latestAssessment?.findingsJson ?? '[]', []).map((item) => item.fingerprint ?? '').filter(Boolean);
    comparison = compareWritingAssessments(before, assessment!, beforeFindings, afterFindings);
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
    assessment,
    findings: latestAssessment ? parseJson(latestAssessment.findingsJson, []) : [],
    feedback: latestAssessment?.feedbackMarkdown ?? '',
    tutorFeedback: latestAssessment?.tutorFeedbackMarkdown ?? '',
    assessmentReview,
    examinerEstimate: latestAssessment
      ? {
          status: latestAssessment.calibrationStatus ?? 'UNGRADED',
          band: latestAssessment.overallBand,
          confidence: latestAssessment.confidence,
          evidence: parseJson(latestAssessment.evidenceJson ?? '[]', []),
          provider: latestAssessment.modelProvider,
          model: latestAssessment.modelName,
          promptVersion: latestAssessment.promptVersion,
        }
      : null,
    comparison,
  };
}

export async function getWritingExercise(prisma: PrismaClient) {
  return prisma.exercise.upsert({
    where: { id: 'writing-task-2-environment' },
    update: {},
    create: {
      id: 'writing-task-2-environment',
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
    where: { skill, source: 'USER_IMPORTED' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 100,
    include: { lesson: true },
  });
  const preferredTypes = skill === 'SPEAKING'
    ? ['speaking-prompt', 'mcq', 'short-answer']
    : ['mcq', 'short-answer', 'error-correction', 'speaking-prompt'];
  return exercises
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
  if (!exercise) throw new Error(`No practice exercise found for ${skill}`);
  return exercise;
}

export async function getPracticeExerciseLesson(prisma: PrismaClient, skill: PrismaSkill, exerciseId: string): Promise<PracticeExerciseSnapshot['lesson']> {
  const exercise = await prisma.exercise.findFirst({
    where: { id: exerciseId, skill, source: 'USER_IMPORTED' },
    include: { lesson: true },
  });
  if (!exercise) throw new Error('Practice exercise not found');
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
): Promise<PracticeAttemptSnapshot> {
  const exercise = await prisma.exercise.findFirst({
    where: { id: exerciseId, skill, source: 'USER_IMPORTED' },
  });
  if (!exercise) throw new Error('Practice exercise not found');
  const answerKey = parseJson<{ answer?: unknown }>(exercise.answerKeyJson, {});
  const expected = typeof answerKey.answer === 'string' ? answerKey.answer.trim().toLowerCase() : null;
  const normalized = answer.trim().toLowerCase();
  const isOpenResponse = ['speaking-prompt', 'writing-prompt'].includes(exercise.exerciseType);
  const isCorrect = isOpenResponse || expected === null ? null : normalized === expected;
  const feedback = isCorrect === null
    ? 'Đã lưu câu trả lời. Gửi câu trả lời cho tutor để nhận feedback chi tiết.'
    : isCorrect
      ? `Chính xác. ${parseJson<{ explanation?: string }>(exercise.payloadJson, {}).explanation ?? ''}`
      : `Chưa đúng. ${parseJson<{ explanation?: string }>(exercise.payloadJson, {}).explanation ?? 'Xem lại câu hỏi và thử lại.'}`;
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const session = await tx.studySession.create({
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
    const attempt = await tx.attempt.create({
      data: {
        sessionId: session.id,
        exerciseId: exercise.id,
        answerText: answer,
        answerJson: JSON.stringify({ answer }),
        isCorrect,
        submittedAt: now,
        startedAt: now,
        draftNumber: 1,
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
  const pattern = await prisma.errorPattern.findFirst({ where: { id, learnerId: config.learnerId } });
  if (!pattern) throw new Error('Error pattern not found');
  const next = updateErrorMastery(pattern.masteryScore, pattern.status, correct);
  const days = correct ? (next.status === 'MASTERED' ? 14 : 3) : 1;
  return prisma.errorPattern.update({
    where: { id: pattern.id },
    data: {
      masteryScore: next.masteryScore,
      status: next.status,
      nextReviewAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    },
    select: { id: true, masteryScore: true, status: true, nextReviewAt: true },
  });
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
  const item = await prisma.vocabularyItem.findFirst({ where: { id, learnerId: config.learnerId } });
  if (!item) throw new Error('Vocabulary item not found');
  const next = updateVocabularyProgress(item.status, item.masteryScore, recalled, used);
  const intervalDays = next.status === 'MASTERED' ? 21 : recalled ? 3 : 1;
  const updated = await prisma.vocabularyItem.update({ where: { id }, data: { status: next.status, masteryScore: next.masteryScore, timesRecalled: recalled ? { increment: 1 } : undefined, timesUsedWriting: used ? { increment: 1 } : undefined, nextReviewAt: new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000) } });
  return vocabularySnapshot(updated);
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

export async function exportBackup(prisma: PrismaClient) {
  const [profile, skills, history, plans, sessions, attempts, recordings, errorEvents, errorPatterns, vocabulary, memories] = await Promise.all([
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
  ]);
  return { exportedAt: new Date().toISOString(), profile, skills, history, plans, sessions, attempts, recordings, errorEvents, errorPatterns, vocabulary, memories };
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
  const backup = await exportBackup(prisma);
  const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  const backupPath = path.join('data', 'backups', `learning-reset-${timestamp}.json`);
  const absoluteBackupPath = path.join(workspaceRoot, backupPath);
  await mkdir(path.dirname(absoluteBackupPath), { recursive: true });
  await writeFile(absoluteBackupPath, JSON.stringify(backup, null, 2), 'utf8');
  const deleted = await prisma.$transaction(resetLearningProgressData);
  return { resetAt: new Date().toISOString(), backupPath, deleted };
}
