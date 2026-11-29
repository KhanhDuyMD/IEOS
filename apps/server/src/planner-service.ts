import type { PrismaClient } from '@prisma/client';
import { buildStudyAllocation, type PlannerSkillInput } from '@ielts/core';
import { skills, type PlanAllocation, type Skill, type StudyPlanJobStatus, type StudyPlanSnapshot } from '@ielts/shared';
import { config } from './config';
import { logger } from './logger';

export type PlanResource = {
  id: string;
  title: string;
  type: string;
  lesson: {
    id: string;
    title: string;
    provenance: PlanProvenance;
  } | null;
  provenance: PlanProvenance;
};

export type PlanProvenance = {
  sourceId: string;
  sourceTitle: string;
  rights: string;
  locator: string | null;
};

export type DiagnosticPlanContext = {
  diagnosticId: string;
  skills: Array<{
    skill: Skill;
    estimatedBand: number;
    targetBand: number;
    confidence: number;
  }>;
  wrongExerciseIds: Partial<Record<Skill, string[]>>;
  activeErrorCounts: Partial<Record<Skill, number>>;
  resourcesBySkill: Partial<Record<Skill, PlanResource[]>>;
};

export function studyPlanHasUnfinishedTasks(allocationJson: string, jobStatus?: string | null): boolean {
  if (jobStatus === 'QUEUED' || jobStatus === 'RUNNING') return true;
  try {
    const tasks = JSON.parse(allocationJson) as Array<{ taskStatus?: string }>;
    if (!Array.isArray(tasks)) return true;
    if (tasks.length === 0) return jobStatus !== 'FAILED';
    return tasks.some((task) => task.taskStatus !== 'COMPLETED' && task.taskStatus !== 'SKIPPED');
  } catch {
    return true;
  }
}

function skillForAttempt(attempt: { metadataJson: string; session: { mode: string; skill: Skill }; exercise: { skill: Skill } }): Skill {
  if (attempt.session.mode !== 'MOCK') return attempt.session.skill;
  try {
    const snapshot: unknown = JSON.parse(attempt.metadataJson);
    if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)) {
      const data = snapshot as Record<string, unknown>;
      if (data.mock === true && typeof data.skill === 'string' && skills.includes(data.skill as Skill)) return data.skill as Skill;
    }
  } catch {
    // Legacy Mock attempts fall back to their exercise skill.
  }
  return attempt.exercise.skill;
}

export async function refreshStudyPlan(prisma: PrismaClient) {
  const [skills, patterns, attempts] = await Promise.all([
    prisma.skillState.findMany({ where: { learnerId: config.learnerId } }),
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId, status: { not: 'MASTERED' } } }),
    prisma.attempt.findMany({
      where: { session: { learnerId: config.learnerId, status: 'COMPLETED' }, submittedAt: { not: null }, isCorrect: { not: null } },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      take: 30,
      select: { isCorrect: true, metadataJson: true, session: { select: { mode: true, skill: true } }, exercise: { select: { skill: true } } },
    }),
  ]);
  const errorCounts = patterns.reduce<Partial<Record<string, number>>>((counts, pattern) => {
    counts[pattern.skill] = (counts[pattern.skill] ?? 0) + pattern.occurrenceCount;
    return counts;
  }, {});
  const wrongCounts = attempts.reduce<Partial<Record<string, number>>>((counts, attempt) => {
    if (attempt.isCorrect === false) {
      const skill = skillForAttempt(attempt);
      counts[skill] = Math.min(5, (counts[skill] ?? 0) + 1);
    }
    return counts;
  }, {});
  const input: PlannerSkillInput[] = skills.map((skill) => ({
    skill: skill.skill,
    estimatedBand: skill.estimatedBand,
    targetBand: skill.targetBand,
    confidence: skill.confidence,
    activeErrorCount: (errorCounts[skill.skill] ?? 0) + (wrongCounts[skill.skill] ?? 0),
  }));
  const allocations = buildStudyAllocation(input).map((allocation) => ({
    ...allocation,
    reason: wrongCounts[allocation.skill] ? `${allocation.reason}; ${wrongCounts[allocation.skill]} câu sai trong các lượt gần đây (tối đa 5).` : allocation.reason,
  }));
  const plan = await prisma.$transaction(async (tx) => {
    const current = await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
    if (current && studyPlanHasUnfinishedTasks(current.allocationJson, current.jobStatus)) return current;
    const pending = await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'SUPERSEDED', jobStatus: 'QUEUED', diagnosticId: { not: null } }, orderBy: { jobUpdatedAt: 'asc' } });
    if (pending) {
      if (current) await tx.studyPlan.update({ where: { id: current.id }, data: { status: 'COMPLETED' } });
      const claimed = await tx.studyPlan.updateMany({ where: { id: pending.id, status: 'SUPERSEDED', jobStatus: 'QUEUED' }, data: { status: 'ACTIVE', rationaleJson: `Tutor đang xây dựng kế hoạch từ Diagnostic ${pending.diagnosticId}.`, jobUpdatedAt: new Date() } });
      if (claimed.count === 1) return tx.studyPlan.findUniqueOrThrow({ where: { id: pending.id } });
      return (await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } })) ?? pending;
    }
    await tx.studyPlan.updateMany({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, data: { status: 'SUPERSEDED' } });
    return tx.studyPlan.create({
      data: {
        learnerId: config.learnerId,
        status: 'ACTIVE',
        startDate: new Date(),
        endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        rationaleJson: allocations[0] ? `Ưu tiên ${allocations[0].skill}: ${allocations[0].reason}.` : 'Bắt đầu thu thập bằng chứng năng lực.',
        allocationJson: JSON.stringify(allocations),
      },
    });
  });
  if (plan.status === 'ACTIVE' && plan.jobStatus === 'QUEUED' && plan.diagnosticId) {
    const { runDiagnosticStudyPlanJob } = await import('./tutor-service');
    void runDiagnosticStudyPlanJob(prisma, plan.id, plan.diagnosticId).catch((error) => logger.warn({ err: error, planId: plan.id }, 'Could not start queued Diagnostic plan'));
  }
  return plan;
}

export async function ensureStudyPlan(prisma: PrismaClient) {
  const existing = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } });
  return existing ?? refreshStudyPlan(prisma);
}

export function buildDiagnosticAllocations(context: DiagnosticPlanContext): PlanAllocation[] {
  const plannerInput: PlannerSkillInput[] = context.skills.map((item) => ({
    ...item,
    activeErrorCount: (context.activeErrorCounts[item.skill] ?? 0) + (context.wrongExerciseIds[item.skill]?.length ?? 0),
  }));
  const base = buildStudyAllocation(plannerInput);
  return base.map((allocation) => {
    const resources = [...(context.resourcesBySkill[allocation.skill] ?? [])];
    const wrongIds = new Set(context.wrongExerciseIds[allocation.skill] ?? []);
    const exercises = resources
      .sort((left, right) => Number(wrongIds.has(right.id)) - Number(wrongIds.has(left.id)) || left.id.localeCompare(right.id))
      .slice(0, 3)
      .map((resource) => ({ id: resource.id, title: resource.title, type: resource.type, provenance: resource.provenance }));
    const lesson = resources.find((resource) => resource.lesson)?.lesson ?? null;
    const wrongCount = wrongIds.size;
    return {
      ...allocation,
      diagnosticId: context.diagnosticId,
      reason: wrongCount ? `${allocation.reason}; ${wrongCount} câu sai trong Diagnostic.` : allocation.reason,
      lesson,
      exercises,
    };
  });
}

export function diagnosticIdFromPlan(allocationJson: string): string | null {
  try {
    const allocations = JSON.parse(allocationJson) as Array<{ diagnosticId?: unknown }>;
    if (!Array.isArray(allocations)) return null;
    const diagnosticId = allocations.find((item) => typeof item?.diagnosticId === 'string')?.diagnosticId;
    return typeof diagnosticId === 'string' ? diagnosticId : null;
  } catch {
    return null;
  }
}

function planModeFromAllocations(allocationJson: string): 'TUTOR' | 'DETERMINISTIC_FALLBACK' | undefined {
  try {
    const allocations = JSON.parse(allocationJson) as Array<{ planMode?: unknown }>;
    const mode = allocations.find((item) => item.planMode)?.planMode;
    return mode === 'TUTOR' || mode === 'DETERMINISTIC_FALLBACK' ? mode : undefined;
  } catch {
    return undefined;
  }
}

export function studyPlanSnapshotFromRow(plan: {
  id: string;
  status: string;
  jobStatus?: string | null;
  jobAttempts?: number;
  fallbackReason?: string | null;
  jobUpdatedAt?: Date | null;
  diagnosticId?: string | null;
  startDate: Date;
  endDate: Date;
  rationaleJson: string;
  allocationJson: string;
}): StudyPlanSnapshot {
  return {
    id: plan.id,
    status: plan.status as StudyPlanSnapshot['status'],
    startDate: plan.startDate.toISOString(),
    endDate: plan.endDate.toISOString(),
    rationale: plan.rationaleJson,
    diagnosticId: plan.diagnosticId ?? diagnosticIdFromPlan(plan.allocationJson),
    mode: planModeFromAllocations(plan.allocationJson),
    jobStatus: (plan.jobStatus as StudyPlanSnapshot['jobStatus']) ?? null,
    jobAttempts: plan.jobAttempts ?? 0,
    fallbackReason: plan.fallbackReason ?? null,
    jobUpdatedAt: plan.jobUpdatedAt?.toISOString() ?? null,
    allocations: JSON.parse(plan.allocationJson) as PlanAllocation[],
  };
}

export async function getDiagnosticStudyPlan(prisma: PrismaClient, diagnosticId: string): Promise<StudyPlanSnapshot | null> {
  const plans = await prisma.studyPlan.findMany({ where: { learnerId: config.learnerId }, orderBy: { createdAt: 'desc' } });
  const existing = plans.find((plan) => plan.diagnosticId === diagnosticId || diagnosticIdFromPlan(plan.allocationJson) === diagnosticId);
  if (existing && (existing.jobStatus === 'QUEUED' || existing.jobStatus === 'RUNNING' || existing.jobStatus === 'FAILED') && existing.allocationJson === '[]') return null;
  return existing ? studyPlanSnapshotFromRow(existing) : null;
}

export async function createDiagnosticPlanJob(prisma: PrismaClient, diagnosticId: string) {
  const completedDiagnostic = await prisma.studySession.findFirst({
    where: {
      learnerId: config.learnerId,
      mode: 'DIAGNOSTIC',
      status: 'COMPLETED',
      metadataJson: { contains: `"diagnosticId":"${diagnosticId}"` },
    },
    select: { id: true },
  });
  if (!completedDiagnostic) throw new Error('Completed Diagnostic not found');
  const existing = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, diagnosticId }, orderBy: { createdAt: 'desc' } });
  if (existing) return existing;
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const duplicate = await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, diagnosticId }, orderBy: { createdAt: 'desc' } });
    if (duplicate) return duplicate;
    const current = await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
    const waitingForCurrentPlan = Boolean(current && studyPlanHasUnfinishedTasks(current.allocationJson, current.jobStatus));
    if (!waitingForCurrentPlan) await tx.studyPlan.updateMany({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, data: { status: 'SUPERSEDED' } });
    return tx.studyPlan.create({
      data: {
        learnerId: config.learnerId,
        status: waitingForCurrentPlan ? 'SUPERSEDED' : 'ACTIVE',
        jobStatus: 'QUEUED',
        jobAttempts: 0,
        diagnosticId,
        jobUpdatedAt: now,
        fallbackReason: waitingForCurrentPlan ? 'Đang chờ hoàn tất các nhiệm vụ của kế hoạch hiện tại.' : null,
        startDate: now,
        endDate: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        rationaleJson: waitingForCurrentPlan
          ? `Đang chờ hoàn tất kế hoạch hiện tại trước khi dùng Diagnostic ${diagnosticId}.`
          : `Đang chờ Tutor xây dựng kế hoạch từ Diagnostic ${diagnosticId}.`,
        allocationJson: '[]',
      },
    });
  });
}

export async function activateNextDiagnosticPlanJob(prisma: PrismaClient): Promise<string | null> {
  const activated = await prisma.$transaction(async (tx) => {
    const current = await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' } });
    if (current && studyPlanHasUnfinishedTasks(current.allocationJson, current.jobStatus)) return null;
    if (current) await tx.studyPlan.update({ where: { id: current.id }, data: { status: 'COMPLETED' } });
    const pending = await tx.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'SUPERSEDED', jobStatus: 'QUEUED', diagnosticId: { not: null } }, orderBy: { jobUpdatedAt: 'asc' } });
    if (!pending) return null;
    const claimed = await tx.studyPlan.updateMany({ where: { id: pending.id, status: 'SUPERSEDED', jobStatus: 'QUEUED' }, data: { status: 'ACTIVE', rationaleJson: `Tutor đang xây dựng kế hoạch từ Diagnostic ${pending.diagnosticId}.`, jobUpdatedAt: new Date() } });
    return claimed.count === 1 ? pending.id : null;
  });
  return activated;
}

export async function getDiagnosticPlanJob(prisma: PrismaClient, diagnosticId: string) {
  return prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, diagnosticId }, orderBy: { createdAt: 'desc' } });
}

export async function claimDiagnosticPlanJobRerun(prisma: PrismaClient, planId: string) {
  return prisma.studyPlan.updateMany({
    where: { id: planId, learnerId: config.learnerId, status: 'ACTIVE', jobStatus: 'FAILED', allocationJson: '[]' },
    data: { jobStatus: 'QUEUED', fallbackReason: null, jobUpdatedAt: new Date() },
  });
}

export async function updateDiagnosticPlanJob(
  prisma: PrismaClient,
  planId: string,
  data: {
    jobStatus: StudyPlanJobStatus;
    jobAttempts?: number;
    fallbackReason?: string | null;
    allocationJson?: string;
    rationaleJson?: string;
  },
) {
  return prisma.studyPlan.updateMany({
    where: { id: planId, learnerId: config.learnerId, status: 'ACTIVE' },
    data: { ...data, jobUpdatedAt: new Date() },
  });
}

export async function persistDiagnosticStudyPlan(
  prisma: PrismaClient,
  diagnosticId: string,
  allocations: PlanAllocation[],
  rationale: string,
  mode: 'TUTOR' | 'DETERMINISTIC_FALLBACK' = 'DETERMINISTIC_FALLBACK',
  options: { planId?: string; fallbackReason?: string | null } = {},
): Promise<StudyPlanSnapshot> {
  if (!allocations.length) throw new Error('Diagnostic produced no study allocation');
  const existing = await getDiagnosticStudyPlan(prisma, diagnosticId);
  if (existing) return existing;

  const now = new Date();
  const persistedAllocations = allocations.map((allocation, index) => ({
    ...allocation,
    planMode: mode,
    taskId: allocation.taskId ?? `${diagnosticId}:${allocation.skill}:${index + 1}`,
    taskStatus: allocation.taskStatus ?? 'PENDING',
    taskStartedAt: allocation.taskStartedAt ?? null,
    taskCompletedAt: allocation.taskCompletedAt ?? null,
  }));
  const plan = await prisma.$transaction(async (tx) => {
    if (options.planId) {
      return tx.studyPlan.update({
        where: { id: options.planId },
        data: {
          jobStatus: mode === 'TUTOR' ? 'TUTOR' : 'FALLBACK',
          fallbackReason: options.fallbackReason ?? null,
          diagnosticId,
          jobUpdatedAt: now,
          rationaleJson: rationale,
          allocationJson: JSON.stringify(persistedAllocations),
          endDate: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
      });
    }
    await tx.studyPlan.updateMany({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, data: { status: 'SUPERSEDED' } });
    return tx.studyPlan.create({
      data: {
        learnerId: config.learnerId,
        status: 'ACTIVE',
        jobStatus: mode === 'TUTOR' ? 'TUTOR' : 'FALLBACK',
        diagnosticId,
        jobUpdatedAt: now,
        fallbackReason: options.fallbackReason ?? null,
        startDate: now,
        endDate: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        rationaleJson: rationale,
        allocationJson: JSON.stringify(persistedAllocations),
      },
    });
  });
  return studyPlanSnapshotFromRow(plan);
}
