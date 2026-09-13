import type { PrismaClient } from '@prisma/client';
import { buildStudyAllocation, type PlannerSkillInput } from '@ielts/core';
import { config } from './config';

export async function refreshStudyPlan(prisma: PrismaClient) {
  const [skills, patterns] = await Promise.all([
    prisma.skillState.findMany({ where: { learnerId: config.learnerId } }),
    prisma.errorPattern.findMany({ where: { learnerId: config.learnerId, status: { not: 'MASTERED' } } }),
  ]);
  const errorCounts = patterns.reduce<Partial<Record<string, number>>>((counts, pattern) => {
    counts[pattern.skill] = (counts[pattern.skill] ?? 0) + pattern.occurrenceCount;
    return counts;
  }, {});
  const input: PlannerSkillInput[] = skills.map((skill) => ({
    skill: skill.skill,
    estimatedBand: skill.estimatedBand,
    targetBand: skill.targetBand,
    confidence: skill.confidence,
    activeErrorCount: errorCounts[skill.skill] ?? 0,
  }));
  const allocations = buildStudyAllocation(input);
  const plan = await prisma.$transaction(async (tx) => {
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
  return plan;
}

export async function ensureStudyPlan(prisma: PrismaClient) {
  const existing = await prisma.studyPlan.findFirst({ where: { learnerId: config.learnerId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } });
  return existing ?? refreshStudyPlan(prisma);
}
