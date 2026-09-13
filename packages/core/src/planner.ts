import type { PlanAllocation, Skill } from '@ielts/shared';

export type PlannerSkillInput = {
  skill: Skill;
  estimatedBand: number;
  targetBand: number;
  confidence: number;
  activeErrorCount: number;
};

const objectiveBySkill: Partial<Record<Skill, string>> = {
  WRITING: 'Develop one clear Task 2 body paragraph',
  LISTENING: 'Track signpost words before answering',
  READING: 'Distinguish FALSE from NOT GIVEN',
  SPEAKING: 'Answer Part 1 questions without long pauses',
  GRAMMAR: 'Reduce recurring sentence-level errors',
  VOCABULARY: 'Retrieve and use target vocabulary in context',
};

export function rankPlanSkills(input: readonly PlannerSkillInput[]): Array<PlannerSkillInput & { priority: number }> {
  return [...input]
    .map((item) => ({
      ...item,
      priority: Math.min(1, Math.max(0, Math.max(0, item.targetBand - item.estimatedBand) / 4 * 0.6 + (1 - item.confidence) * 0.25 + Math.min(1, item.activeErrorCount / 10) * 0.15)),
    }))
    .sort((a, b) => b.priority - a.priority);
}

export function buildStudyAllocation(input: readonly PlannerSkillInput[], dailyMinutes = 50): PlanAllocation[] {
  if (input.length === 0) return [];
  const ranked = rankPlanSkills(input).slice(0, Math.min(3, input.length, Math.max(1, Math.floor(dailyMinutes / 10))));
  const totalPriority = ranked.reduce((sum, item) => sum + item.priority, 0) || ranked.length;
  let remaining = dailyMinutes;

  return ranked.map((item, index) => {
    const slotsLeft = ranked.length - index;
    const maximum = remaining - 10 * (slotsLeft - 1);
    const minutes = slotsLeft === 1 ? remaining : Math.max(10, Math.min(maximum, Math.round((dailyMinutes * (item.priority || 1)) / totalPriority / 5) * 5));
    remaining -= minutes;
    return {
      skill: item.skill,
      minutes,
      priority: Number(item.priority.toFixed(3)),
      objective: objectiveBySkill[item.skill] ?? 'Review one targeted IELTS objective',
      reason: `${item.skill} gap ${Math.max(0, item.targetBand - item.estimatedBand).toFixed(1)}; confidence ${(item.confidence * 100).toFixed(0)}%`,
    };
  });
}
