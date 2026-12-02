import { bandStageFor } from '@ielts/core';
import type { PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import type { DailyStudyBrief, PlanAllocation, PlanTaskAction, Skill } from '@ielts/shared';
import { config } from './config';
import { activateNextDiagnosticPlanJob } from './planner-service';
import { runDiagnosticStudyPlanJob } from './tutor-service';
import { logger } from './logger';
import { isPracticeEligible } from './repositories';

type TaskStatus = 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'SKIPPED';

type TaskAllocation = PlanAllocation & {
  taskId: string;
  taskStatus: TaskStatus;
  taskStartedAt: string | null;
  taskCompletedAt: string | null;
  taskDurationSeconds?: number;
  taskAccuracy?: number | null;
};

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function taskAllocations(plan: { id: string; diagnosticId: string | null; allocationJson: string }): TaskAllocation[] {
  return parseJson<PlanAllocation[]>(plan.allocationJson, []).map((allocation, index) => ({
    ...allocation,
    taskId: allocation.taskId ?? `${plan.diagnosticId ?? plan.id}:${allocation.skill}:${index + 1}`,
    taskStatus: allocation.taskStatus ?? 'PENDING',
    taskStartedAt: allocation.taskStartedAt ?? null,
    taskCompletedAt: allocation.taskCompletedAt ?? null,
  }));
}

async function taskAllocationsFor(prisma: PrismaClient, plan: { id: string; diagnosticId: string | null; allocationJson: string }): Promise<TaskAllocation[]> {
  const allocations = taskAllocations(plan);
  const missing = allocations.filter((allocation) => !allocation.lesson && !allocation.exercises?.length);
  if (!missing.length) return allocations;
  if (!prisma.exercise?.findMany) return allocations;
  const skills = [...new Set(missing.map((allocation) => allocation.skill as PrismaSkill))];
  const [exercises, skillStates, completedSessions, attempts] = await Promise.all([
    prisma.exercise.findMany({
      where: { source: 'USER_IMPORTED', skill: { in: skills } },
      orderBy: [{ difficulty: 'asc' }, { id: 'asc' }],
      include: { lesson: true, contentSource: true },
    }),
    prisma.skillState?.findMany
      ? prisma.skillState.findMany({ where: { learnerId: config.learnerId, skill: { in: skills } }, select: { skill: true, estimatedBand: true } })
      : Promise.resolve([]),
    prisma.studySession?.findMany
      ? prisma.studySession.findMany({
          where: { learnerId: config.learnerId, mode: 'LEARN', status: 'COMPLETED', metadataJson: { contains: '"kind":"lesson-roadmap"' } },
          select: { metadataJson: true },
        })
      : Promise.resolve([]),
    prisma.attempt?.findMany
      ? prisma.attempt.findMany({
          where: { session: { learnerId: config.learnerId }, exercise: { skill: { in: skills } } },
          select: { exerciseId: true, isCorrect: true },
        })
      : Promise.resolve([]),
  ]);
  const bandBySkill = new Map(skillStates.map((state) => [state.skill, state.estimatedBand]));
  const completedLessonIds = new Set(
    completedSessions.flatMap((session) => {
      const meta = parseJson<{ lessonId?: unknown }>(session.metadataJson, {});
      return typeof meta.lessonId === 'string' ? [meta.lessonId] : [];
    }),
  );
  const wrongExerciseIds = new Set(attempts.filter((a) => a.isCorrect === false).map((a) => a.exerciseId));
  const correctExerciseIds = new Set(attempts.filter((a) => a.isCorrect === true).map((a) => a.exerciseId));
  const sourceIdFor = (exercise: typeof exercises[number]) => {
    const parsed = parseJson<{ sourceIds?: unknown; sourceId?: unknown } | null>(exercise.provenanceJson, null);
    return [parsed?.sourceId, ...(Array.isArray(parsed?.sourceIds) ? parsed.sourceIds : []), exercise.contentSource?.catalogSourceId]
      .find((value): value is string => typeof value === 'string' && Boolean(value.trim()))?.trim() ?? null;
  };
  const bySkill = new Map<PrismaSkill, typeof exercises>();
  for (const exercise of exercises) {
    const payload = parseJson<Record<string, unknown> | null>(exercise.payloadJson, null);
    const answerKey = parseJson<{ answer?: unknown } | null>(exercise.answerKeyJson, null);
    const metadata = payload?.metadata && typeof payload.metadata === 'object' ? payload.metadata as Record<string, unknown> : {};
    const media = metadata.media && typeof metadata.media === 'object' ? metadata.media as Record<string, unknown> : {};
    const validTranscript = exercise.skill !== 'LISTENING'
      || (['audio', 'audio-script'].includes(String(media.kind)) && typeof media.transcript === 'string' && Boolean(media.transcript.trim()));
    if (!isPracticeEligible(exercise) || payload?.practiceOnly !== true || typeof answerKey?.answer !== 'string' || !answerKey.answer.trim() || !validTranscript || !sourceIdFor(exercise)) continue;
    bySkill.set(exercise.skill, [...(bySkill.get(exercise.skill) ?? []), exercise]);
  }
  const stageTargetDifficulty = (stage: 1 | 2 | 3) => (stage === 1 ? 5.2 : stage === 2 ? 6.0 : 6.8);
  const candidateScore = (exercise: typeof exercises[number], stage: 1 | 2 | 3) => {
    const lessonId = exercise.lesson?.id ?? '';
    const uncompletedLesson = lessonId && !completedLessonIds.has(lessonId) ? 120 : 0;
    const wrongOrUnseen = wrongExerciseIds.has(exercise.id) ? 90 : !correctExerciseIds.has(exercise.id) ? 60 : 0;
    const richLesson = (exercise.lesson?.bodyMarkdown?.length ?? 0) >= 600 ? 50 : 0;
    const roadmapMeta = exercise.lesson?.provenanceJson ? parseJson<{ roadmap?: { stage?: number } }>(exercise.lesson.provenanceJson, {}).roadmap : undefined;
    const stageMatch = roadmapMeta?.stage === stage ? 40 : Math.max(0, 20 - Math.abs(exercise.difficulty - stageTargetDifficulty(stage)) * 5);
    return uncompletedLesson + wrongOrUnseen + richLesson + stageMatch;
  };
  return allocations.map((allocation) => {
    if (allocation.lesson || allocation.exercises?.length) return allocation;
    const stage = bandStageFor(bandBySkill.get(allocation.skill as PrismaSkill) ?? 5);
    const candidates = [...(bySkill.get(allocation.skill as PrismaSkill) ?? [])].sort(
      (left, right) => candidateScore(right, stage) - candidateScore(left, stage) || left.id.localeCompare(right.id),
    );
    const provenance = (exercise: typeof candidates[number]) => {
      const parsed = parseJson<{ sourceIds?: string[]; sourceId?: string; locators?: string[] }>(exercise.provenanceJson, {});
      return {
        sourceId: sourceIdFor(exercise)!,
        sourceTitle: exercise.contentSource?.title ?? 'Local derived content',
        rights: exercise.contentSource?.rightsStatus ?? 'UNKNOWN',
        locator: parsed.locators?.[0] ?? null,
      };
    };
    const first = candidates[0];
    if (!first) return allocation;
    const firstLessonId = first.lesson?.id ?? null;
    const sameLesson = firstLessonId ? candidates.filter((item) => item.lesson?.id === firstLessonId) : [];
    const otherLessons = firstLessonId ? candidates.filter((item) => item.lesson?.id !== firstLessonId) : candidates;
    const chosen = [...sameLesson, ...otherLessons].slice(0, 3);
    return {
      ...allocation,
      lesson: first.lesson ? { id: first.lesson.id, title: first.lesson.title, provenance: provenance(first) } : null,
      exercises: chosen.map((exercise) => ({ id: exercise.id, title: exercise.title, type: exercise.exerciseType, provenance: provenance(exercise) })),
    };
  });
}

function accuracyFromAttempts(attempts: Array<{ isCorrect: boolean | null }>): number | null {
  const scored = attempts.filter((attempt) => attempt.isCorrect !== null);
  return scored.length ? scored.filter((attempt) => attempt.isCorrect).length / scored.length : null;
}

function consecutiveStreak(dates: Set<string>): number {
  const cursor = new Date();
  const today = cursor.toISOString().slice(0, 10);
  if (!dates.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (dates.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

function updateTask(allocations: TaskAllocation[], taskId: string, update: Partial<TaskAllocation>): TaskAllocation[] {
  const index = allocations.findIndex((allocation) => allocation.taskId === taskId);
  if (index < 0) throw new Error('Plan task not found');
  return allocations.map((allocation, current) => current === index ? { ...allocation, ...update } : allocation);
}

async function activePlan(prisma: PrismaClient) {
  const plan = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
  if (!plan) throw new Error('Active study plan not found');
  if (plan.jobStatus === 'QUEUED' || plan.jobStatus === 'RUNNING') throw new Error('Study plan is still being prepared');
  return plan;
}

async function buildDailyBrief(prisma: PrismaClient, tasks: TaskAllocation[]): Promise<DailyStudyBrief> {
  const [skillStates, dueVocabCount, activeErrorsCount] = await Promise.all([
    typeof prisma.skillState?.findMany === 'function'
      ? prisma.skillState.findMany({ where: { learnerId: config.learnerId } })
      : Promise.resolve([]),
    typeof prisma.vocabularyItem?.count === 'function'
      ? prisma.vocabularyItem.count({ where: { learnerId: config.learnerId, nextReviewAt: { lte: new Date() } } })
      : Promise.resolve(0),
    typeof prisma.errorPattern?.count === 'function'
      ? prisma.errorPattern.count({ where: { learnerId: config.learnerId, status: { not: 'MASTERED' } } })
      : Promise.resolve(0),
  ]);

  const sortedSkills = [...skillStates].sort((left, right) => {
    if (left.estimatedBand !== right.estimatedBand) return left.estimatedBand - right.estimatedBand;
    return (right.targetBand - right.estimatedBand) - (left.targetBand - left.estimatedBand);
  });
  const topTask = tasks.find((task) => task.taskStatus === 'ACTIVE' || task.taskStatus === 'PENDING') ?? tasks[0] ?? null;
  const weakestSkill = (sortedSkills[0]?.skill as Skill | undefined) ?? topTask?.skill ?? null;
  const focusTask = (weakestSkill
    ? tasks.find((task) => task.skill === weakestSkill && (task.taskStatus === 'ACTIVE' || task.taskStatus === 'PENDING'))
    : undefined) ?? topTask;

  const actionSteps: string[] = [];
  if (focusTask) {
    actionSteps.push(`Nhiệm vụ chính (${focusTask.skill}): ${focusTask.objective}`);
  }
  if (dueVocabCount > 0) {
    actionSteps.push(`Ôn ${dueVocabCount} từ vựng đến hạn (SRS).`);
  }
  if (activeErrorsCount > 0) {
    actionSteps.push(`Xem lại ${activeErrorsCount} lỗi đang hoạt động trong Error Notebook.`);
  }
  if (actionSteps.length === 0) {
    actionSteps.push('Hoàn thành Diagnostic hoặc chọn một bài luyện tập để bắt đầu.');
  }

  const headline = focusTask
    ? `Ưu tiên ${focusTask.skill}: ${focusTask.objective}`
    : weakestSkill
      ? `Tập trung cải thiện ${weakestSkill}${dueVocabCount > 0 ? ` · ${dueVocabCount} từ cần ôn` : ''}`
      : dueVocabCount > 0
        ? `Có ${dueVocabCount} từ vựng đến hạn ôn tập hôm nay`
        : 'Chưa có kế hoạch học hôm nay';

  return {
    headline,
    weakestSkill,
    dueVocabCount,
    activeErrorsCount,
    actionSteps,
  };
}

export async function getDailyPlan(prisma: PrismaClient) {
  const plan = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
  if (!plan) return { plan: null, tasks: [], metrics: { minutes: 0, accuracy: null, completed: 0, total: 0, streak: 0 }, dailyBrief: await buildDailyBrief(prisma, []) };
  if (plan.jobStatus === 'QUEUED' || plan.jobStatus === 'RUNNING') return { plan: { id: plan.id, diagnosticId: plan.diagnosticId, jobStatus: plan.jobStatus, fallbackReason: plan.fallbackReason, jobAttempts: plan.jobAttempts }, tasks: [], metrics: { minutes: 0, accuracy: null, completed: 0, total: 0, streak: 0 }, dailyBrief: await buildDailyBrief(prisma, []) };
  const allocations = await taskAllocationsFor(prisma, plan);
  const sessions = await prisma.studySession.findMany({ where: { learnerId: config.learnerId, studyPlanId: plan.id }, include: { attempts: { select: { isCorrect: true } } }, orderBy: { createdAt: 'asc' } });
  const completed = sessions.filter((session) => session.status === 'COMPLETED');
  const minutes = Math.round(completed.reduce((sum, session) => sum + (session.durationSeconds ?? 0), 0) / 60);
  const scored = completed.flatMap((session) => session.attempts);
  const accuracy = accuracyFromAttempts(scored);
  const days = new Set(completed.map((session) => session.completedAt?.toISOString().slice(0, 10)).filter((date): date is string => Boolean(date)));
  return {
    plan: { id: plan.id, diagnosticId: plan.diagnosticId, jobStatus: plan.jobStatus, fallbackReason: plan.fallbackReason, jobAttempts: plan.jobAttempts },
    tasks: allocations,
    metrics: { minutes, accuracy, completed: completed.length, total: allocations.length, streak: consecutiveStreak(days) },
    dailyBrief: await buildDailyBrief(prisma, allocations),
  };
}

export async function startPlanTask(prisma: PrismaClient, taskId: string) {
  const plan = await activePlan(prisma);
  const allocations = await taskAllocationsFor(prisma, plan);
  const task = allocations.find((allocation) => allocation.taskId === taskId);
  if (!task) throw new Error('Plan task not found');
  if (task.taskStatus === 'COMPLETED' || task.taskStatus === 'SKIPPED') throw new Error('Plan task is already terminal');
  const existing = await prisma.studySession.findFirst({ where: { studyPlanId: plan.id, learnerId: config.learnerId, status: 'ACTIVE', metadataJson: { contains: '"planTaskId":"' + taskId + '"' } } });
  if (existing) return { task, sessionId: existing.id };
  if (task.taskStatus === 'ACTIVE') throw new Error('Active plan task session not found');
  const now = new Date();
  const next = updateTask(allocations, taskId, { taskStatus: 'ACTIVE', taskStartedAt: now.toISOString() });
  return prisma.$transaction(async (tx) => {
    const claim = await tx.studyPlan.updateMany({
      where: { id: plan.id, learnerId: config.learnerId, status: 'ACTIVE', allocationJson: plan.allocationJson },
      data: { allocationJson: JSON.stringify(next) },
    });
    if (claim.count !== 1) {
      const current = await tx.studyPlan.findUnique({ where: { id: plan.id } });
      const currentTask = current?.status === 'ACTIVE'
        ? taskAllocations(current).find((allocation) => allocation.taskId === taskId)
        : undefined;
      const currentSession = await tx.studySession.findFirst({
        where: { studyPlanId: plan.id, learnerId: config.learnerId, status: 'ACTIVE', metadataJson: { contains: '"planTaskId":"' + taskId + '"' } },
      });
      if (currentTask?.taskStatus === 'ACTIVE' && currentSession) return { task: currentTask, sessionId: currentSession.id };
      throw new Error('Plan task changed during start');
    }
    const session = await tx.studySession.create({
      data: {
        learnerId: config.learnerId,
        studyPlanId: plan.id,
        skill: task.skill as PrismaSkill,
        mode: task.lesson ? 'LEARN' : 'PRACTICE',
        goal: task.objective,
        status: 'ACTIVE',
        startedAt: now,
        metadataJson: JSON.stringify({ planTaskId: taskId, exerciseIds: task.exercises?.map((exercise) => exercise.id) ?? [] }),
      },
    });
    return { task: next.find((item) => item.taskId === taskId)!, sessionId: session.id };
  });
}

async function finishPlanTask(prisma: PrismaClient, taskId: string, action: PlanTaskAction, status: 'COMPLETED' | 'SKIPPED') {
  const plan = await activePlan(prisma);
  const allocations = await taskAllocationsFor(prisma, plan);
  const task = allocations.find((allocation) => allocation.taskId === taskId);
  if (!task) throw new Error('Plan task not found');
  if (task.taskStatus === 'COMPLETED' || task.taskStatus === 'SKIPPED') return { task, sessionId: null, durationSeconds: task.taskDurationSeconds ?? 0, accuracy: task.taskAccuracy ?? null };
  if (task.taskStatus !== 'ACTIVE') throw new Error('Plan task must be started before completion');
  const session = await prisma.studySession.findFirst({ where: { studyPlanId: plan.id, learnerId: config.learnerId, metadataJson: { contains: `"planTaskId":"${taskId}"` }, status: 'ACTIVE' } });
  if (!session) throw new Error('Active plan task session not found');
  const now = new Date();
  const durationSeconds = action.durationSeconds ?? (session.startedAt ? Math.max(0, Math.round((now.getTime() - session.startedAt.getTime()) / 1000)) : 0);
  let accuracy: number | null = null;
  let planFinished = false;
  let completed = false;
  let resultTask = task;
  let resultSessionId: string | null = session.id;
  let resultDurationSeconds = durationSeconds;
  let resultAccuracy: number | null = null;
  await prisma.$transaction(async (tx) => {
    const sessionClaim = await tx.studySession.updateMany({
      where: { id: session.id, learnerId: config.learnerId, studyPlanId: plan.id, status: 'ACTIVE', metadataJson: session.metadataJson },
      data: { status: 'ACTIVE' },
    });
    if (sessionClaim.count !== 1) {
      const current = await tx.studyPlan.findUnique({ where: { id: plan.id } });
      const currentTask = current ? taskAllocations(current).find((allocation) => allocation.taskId === taskId) : undefined;
      if (currentTask?.taskStatus === 'COMPLETED' || currentTask?.taskStatus === 'SKIPPED') {
        resultTask = currentTask;
        resultSessionId = null;
        resultDurationSeconds = currentTask.taskDurationSeconds ?? 0;
        resultAccuracy = currentTask.taskAccuracy ?? null;
        return;
      }
      throw new Error('Plan task changed during finish');
    }
    const attempts = await tx.attempt.findMany({ where: { sessionId: session.id }, select: { isCorrect: true } });
    accuracy = accuracyFromAttempts(attempts);
    const next = updateTask(allocations, taskId, { taskStatus: status, taskCompletedAt: now.toISOString(), taskDurationSeconds: durationSeconds, taskAccuracy: accuracy });
    planFinished = next.every((allocation) => allocation.taskStatus === 'COMPLETED' || allocation.taskStatus === 'SKIPPED');
    resultTask = next.find((item) => item.taskId === taskId)!;
    resultAccuracy = accuracy;
    const claim = await tx.studyPlan.updateMany({
      where: { id: plan.id, learnerId: config.learnerId, status: 'ACTIVE', allocationJson: plan.allocationJson },
      data: { allocationJson: JSON.stringify(next), ...(planFinished ? { status: 'COMPLETED' } : {}) },
    });
    if (claim.count !== 1) {
      const current = await tx.studyPlan.findUnique({ where: { id: plan.id } });
      const currentTask = current ? taskAllocations(current).find((allocation) => allocation.taskId === taskId) : undefined;
      if (currentTask?.taskStatus === 'COMPLETED' || currentTask?.taskStatus === 'SKIPPED') {
        resultTask = currentTask;
        resultSessionId = null;
        resultDurationSeconds = currentTask.taskDurationSeconds ?? 0;
        resultAccuracy = currentTask.taskAccuracy ?? null;
        return;
      }
      throw new Error('Plan task changed during finish');
    }
    completed = true;
    if (session) {
      await tx.studySession.update({ where: { id: session.id }, data: { status: status === 'COMPLETED' ? 'COMPLETED' : 'ABANDONED', completedAt: now, durationSeconds, summary: status === 'COMPLETED' ? `Task completed; accuracy ${accuracy === null ? 'ungraded' : Math.round(accuracy * 100) + '%'}.` : 'Task skipped.' } });
    }
  });
  if (planFinished && completed) {
    const nextPlanId = await activateNextDiagnosticPlanJob(prisma);
    if (nextPlanId) {
      const nextPlan = await prisma.studyPlan.findUnique({ where: { id: nextPlanId }, select: { diagnosticId: true } });
      if (nextPlan?.diagnosticId) void runDiagnosticStudyPlanJob(prisma, nextPlanId, nextPlan.diagnosticId).catch((error) => logger.warn({ err: error, planId: nextPlanId }, 'Could not start queued Diagnostic plan'));
    }
  }
  return { task: resultTask, sessionId: resultSessionId, durationSeconds: resultDurationSeconds, accuracy: resultAccuracy };
}

export function completePlanTask(prisma: PrismaClient, taskId: string, input: PlanTaskAction) {
  return finishPlanTask(prisma, taskId, input, 'COMPLETED');
}

export function skipPlanTask(prisma: PrismaClient, taskId: string, input: PlanTaskAction = {}) {
  return finishPlanTask(prisma, taskId, input, 'SKIPPED');
}

type SelectorCandidate = { id: string; skill: Skill; difficulty: number; title: string; exerciseType: string; tagsJson: string; promptMarkdown: string };

export function rankPersonalizedExercises(input: {
  candidates: SelectorCandidate[];
  wrongIds: Set<string>;
  errorTerms: string[];
  dueVocabulary: string[];
  masteredIds: Set<string>;
  estimatedBand: number;
  targetBand: number;
  confidence: number;
  limit?: number;
}) {
  const targetDifficulty = Math.max(1, Math.min(9, input.estimatedBand + (input.targetBand - input.estimatedBand) * input.confidence));
  const terms = [...input.errorTerms, ...input.dueVocabulary].map((term) => term.toLowerCase());
  return input.candidates
    .filter((candidate) => !input.masteredIds.has(candidate.id))
    .map((candidate) => {
      const text = `${candidate.title} ${candidate.exerciseType} ${candidate.tagsJson} ${candidate.promptMarkdown}`.toLowerCase();
      const wrong = input.wrongIds.has(candidate.id);
      const matched = terms.some((term) => term && text.includes(term));
      return { candidate, score: (wrong ? 100 : 0) + (matched ? 40 : 0) - Math.abs(candidate.difficulty - targetDifficulty), reason: wrong ? 'diagnostic-wrong' : matched ? 'error-or-vocabulary-due' : 'difficulty-fit' };
    })
    .sort((left, right) => right.score - left.score || left.candidate.id.localeCompare(right.candidate.id))
    .slice(0, input.limit ?? 3);
}

export async function selectPersonalizedExercises(prisma: PrismaClient, skill: PrismaSkill, limit = 3) {
  const [candidates, states, wrongAttempts, patterns, vocabulary, attempts] = await Promise.all([
    prisma.exercise.findMany({ where: { skill, source: 'USER_IMPORTED' }, orderBy: [{ difficulty: 'asc' }, { id: 'asc' }] }),
    prisma.skillState.findUnique({ where: { learnerId_skill: { learnerId: config.learnerId, skill } } }),
    prisma.attempt.findMany({ where: { session: { learnerId: config.learnerId, mode: 'DIAGNOSTIC' }, isCorrect: false }, select: { exerciseId: true } }),
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId, skill, status: { not: 'MASTERED' } }, select: { category: true, subtype: true } }),
    prisma.vocabularyItem.findMany({ where: { learnerId: config.learnerId, nextReviewAt: { lte: new Date() } }, select: { lemma: true } }),
    prisma.attempt.findMany({ where: { session: { learnerId: config.learnerId }, exercise: { skill } }, select: { exerciseId: true, isCorrect: true } }),
  ]);
  const grouped = new Map<string, Array<boolean | null>>();
  for (const attempt of attempts) grouped.set(attempt.exerciseId, [...(grouped.get(attempt.exerciseId) ?? []), attempt.isCorrect]);
  const masteredIds = new Set([...grouped].filter(([, results]) => results.filter(Boolean).length >= 2 && results.every((result) => result === true)).map(([id]) => id));
  return rankPersonalizedExercises({
    candidates: candidates.map((candidate) => ({ id: candidate.id, skill: candidate.skill as Skill, difficulty: candidate.difficulty, title: candidate.title, exerciseType: candidate.exerciseType, tagsJson: candidate.tagsJson, promptMarkdown: candidate.promptMarkdown })),
    wrongIds: new Set(wrongAttempts.map((attempt) => attempt.exerciseId)),
    errorTerms: patterns.flatMap((pattern) => [pattern.category, pattern.subtype]),
    dueVocabulary: vocabulary.map((item) => item.lemma),
    masteredIds,
    estimatedBand: states?.estimatedBand ?? 5,
    targetBand: states?.targetBand ?? 7,
    confidence: states?.confidence ?? 0.2,
    limit,
  });
}
