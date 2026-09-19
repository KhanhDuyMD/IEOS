import type { PrismaClient, Skill as PrismaSkill } from '@prisma/client';
import type { PlanAllocation, PlanTaskAction, Skill } from '@ielts/shared';
import { config } from './config';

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
  const exercises = await prisma.exercise.findMany({
    where: { source: 'USER_IMPORTED', skill: { in: skills } },
    orderBy: [{ difficulty: 'asc' }, { id: 'asc' }],
    take: 100,
    include: { lesson: true, contentSource: true },
  });
  const bySkill = new Map<PrismaSkill, typeof exercises>();
  for (const exercise of exercises) bySkill.set(exercise.skill, [...(bySkill.get(exercise.skill) ?? []), exercise]);
  return allocations.map((allocation) => {
    if (allocation.lesson || allocation.exercises?.length) return allocation;
    const candidates = bySkill.get(allocation.skill as PrismaSkill) ?? [];
    const provenance = (exercise: typeof candidates[number]) => {
      const parsed = parseJson<{ sourceIds?: string[]; sourceId?: string; locators?: string[] }>(exercise.provenanceJson, {});
      return {
        sourceId: parsed.sourceId ?? parsed.sourceIds?.[0] ?? exercise.contentSource?.catalogSourceId ?? 'local',
        sourceTitle: exercise.contentSource?.title ?? 'Local derived content',
        rights: exercise.contentSource?.rightsStatus ?? 'UNKNOWN',
        locator: parsed.locators?.[0] ?? null,
      };
    };
    const first = candidates[0];
    if (!first) return allocation;
    return {
      ...allocation,
      lesson: first.lesson ? { id: first.lesson.id, title: first.lesson.title, provenance: provenance(first) } : null,
      exercises: candidates.slice(0, 3).map((exercise) => ({ id: exercise.id, title: exercise.title, type: exercise.exerciseType, provenance: provenance(exercise) })),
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

export async function getDailyPlan(prisma: PrismaClient) {
  const plan = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
  if (!plan) return { plan: null, tasks: [], metrics: { minutes: 0, accuracy: null, completed: 0, total: 0, streak: 0 } };
  if (plan.jobStatus === 'QUEUED' || plan.jobStatus === 'RUNNING') return { plan: { id: plan.id, diagnosticId: plan.diagnosticId, jobStatus: plan.jobStatus, fallbackReason: plan.fallbackReason, jobAttempts: plan.jobAttempts }, tasks: [], metrics: { minutes: 0, accuracy: null, completed: 0, total: 0, streak: 0 } };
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
  };
}

export async function startPlanTask(prisma: PrismaClient, taskId: string) {
  const plan = await activePlan(prisma);
  const allocations = await taskAllocationsFor(prisma, plan);
  const task = allocations.find((allocation) => allocation.taskId === taskId);
  if (!task) throw new Error('Plan task not found');
  if (task.taskStatus === 'COMPLETED' || task.taskStatus === 'SKIPPED') throw new Error('Plan task is already terminal');
  const existing = await prisma.studySession.findFirst({ where: { studyPlanId: plan.id, learnerId: config.learnerId, status: 'ACTIVE', metadataJson: { contains: `"planTaskId":"${taskId}"` } } });
  if (existing) return { task, sessionId: existing.id };
  if (task.taskStatus === 'ACTIVE') throw new Error('Active plan task session not found');
  const now = new Date();
  const next = updateTask(allocations, taskId, { taskStatus: 'ACTIVE', taskStartedAt: now.toISOString() });
  const session = await prisma.$transaction(async (tx) => {
    await tx.studyPlan.update({ where: { id: plan.id }, data: { allocationJson: JSON.stringify(next) } });
    return tx.studySession.create({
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
  });
  return { task: next.find((item) => item.taskId === taskId)!, sessionId: session.id };
}

async function finishPlanTask(prisma: PrismaClient, taskId: string, action: PlanTaskAction, status: 'COMPLETED' | 'SKIPPED') {
  const plan = await activePlan(prisma);
  const allocations = await taskAllocationsFor(prisma, plan);
  const task = allocations.find((allocation) => allocation.taskId === taskId);
  if (!task) throw new Error('Plan task not found');
  if (task.taskStatus === 'COMPLETED' || task.taskStatus === 'SKIPPED') return { task, sessionId: null, durationSeconds: task.taskDurationSeconds ?? 0, accuracy: task.taskAccuracy ?? null };
  if (task.taskStatus !== 'ACTIVE') throw new Error('Plan task must be started before completion');
  const session = await prisma.studySession.findFirst({ where: { studyPlanId: plan.id, learnerId: config.learnerId, metadataJson: { contains: `"planTaskId":"${taskId}"` }, status: 'ACTIVE' }, include: { attempts: { select: { isCorrect: true } } } });
  if (!session) throw new Error('Active plan task session not found');
  const now = new Date();
  const durationSeconds = action.durationSeconds ?? (session?.startedAt ? Math.max(0, Math.round((now.getTime() - session.startedAt.getTime()) / 1000)) : 0);
  const accuracy = action.accuracy === undefined ? accuracyFromAttempts(session?.attempts ?? []) : action.accuracy;
  const next = updateTask(allocations, taskId, { taskStatus: status, taskCompletedAt: now.toISOString(), taskDurationSeconds: durationSeconds, taskAccuracy: accuracy });
  await prisma.$transaction(async (tx) => {
    await tx.studyPlan.update({ where: { id: plan.id }, data: { allocationJson: JSON.stringify(next) } });
    if (session) {
      await tx.studySession.update({ where: { id: session.id }, data: { status: status === 'COMPLETED' ? 'COMPLETED' : 'ABANDONED', completedAt: now, durationSeconds, summary: status === 'COMPLETED' ? `Task completed; accuracy ${accuracy === null ? 'ungraded' : Math.round(accuracy * 100) + '%'}.` : 'Task skipped.' } });
    }
  });
  return { task: next.find((item) => item.taskId === taskId)!, sessionId: session?.id ?? null, durationSeconds, accuracy };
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
    prisma.exercise.findMany({ where: { skill, source: 'USER_IMPORTED' }, orderBy: [{ difficulty: 'asc' }, { id: 'asc' }], take: 100 }),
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
