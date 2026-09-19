import type { PrismaClient } from '@prisma/client';
import type { Skill } from '@ielts/shared';
import { config } from './config';

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

export async function getProgressReport(prisma: PrismaClient) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [skills, history, plans, diagnosticSessions, wrongAttempts] = await Promise.all([
    prisma.skillState.findMany({ where: { learnerId: config.learnerId }, orderBy: { skill: 'asc' } }),
    prisma.skillAssessmentHistory.findMany({ where: { learnerId: config.learnerId, createdAt: { gte: since } }, orderBy: { createdAt: 'asc' } }),
    prisma.studyPlan.findMany({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' }, take: 1 }),
    prisma.studySession.findMany({ where: { learnerId: config.learnerId, mode: 'DIAGNOSTIC', status: 'COMPLETED' }, include: { attempts: { include: { exercise: { select: { exerciseType: true } } } } }, orderBy: { completedAt: 'asc' } }),
    prisma.attempt.findMany({ where: { session: { learnerId: config.learnerId }, isCorrect: false }, include: { exercise: { select: { exerciseType: true, skill: true } } }, orderBy: { submittedAt: 'desc' }, take: 100 }),
  ]);
  const groups = new Map<string, { completedAt: Date | null; scored: number; total: number }>();
  for (const session of diagnosticSessions) {
    const id = parseJson<{ diagnosticId?: string }>(session.metadataJson, {}).diagnosticId;
    if (!id) continue;
    const group = groups.get(id) ?? { completedAt: session.completedAt, scored: 0, total: 0 };
    group.completedAt = session.completedAt ?? group.completedAt;
    group.total += session.attempts.length;
    group.scored += session.attempts.filter((attempt) => attempt.isCorrect !== null).length;
    groups.set(id, group);
  }
  const diagnostic = [...groups.entries()].map(([id, value]) => ({ diagnosticId: id, completedAt: value.completedAt?.toISOString() ?? null, scored: value.scored, total: value.total })).sort((left, right) => (left.completedAt ?? '').localeCompare(right.completedAt ?? ''));
  const wrongTypes = new Map<string, { skill: Skill; count: number }>();
  for (const attempt of wrongAttempts) {
    const key = `${attempt.exercise.skill}:${attempt.exercise.exerciseType}`;
    const item = wrongTypes.get(key) ?? { skill: attempt.exercise.skill as Skill, count: 0 };
    item.count += 1;
    wrongTypes.set(key, item);
  }
  const allocations = plans[0] ? parseJson<Array<{ minutes?: number; skill?: Skill }>>(plans[0].allocationJson, []) : [];
  return {
    diagnostic: { before: diagnostic.at(-2) ?? null, after: diagnostic.at(-1) ?? null, history: diagnostic },
    weeklySkillGaps: skills.map((skill) => ({ skill: skill.skill as Skill, estimatedBand: skill.estimatedBand, targetBand: skill.targetBand, gap: Math.max(0, Number((skill.targetBand - skill.estimatedBand).toFixed(2))), confidence: skill.confidence, evidenceCount: skill.evidenceCount, history: history.filter((item) => item.skill === skill.skill).map((item) => ({ band: item.band, createdAt: item.createdAt.toISOString() })) })),
    wrongExerciseTypes: [...wrongTypes.entries()].map(([key, value]) => ({ key, skill: value.skill, count: value.count })).sort((left, right) => right.count - left.count),
    estimatedStudyMinutes: { daily: allocations.reduce((sum, allocation) => sum + (allocation.minutes ?? 0), 0), weekly: allocations.reduce((sum, allocation) => sum + (allocation.minutes ?? 0), 0) * 7, basis: 'active-plan-allocation' },
  };
}
