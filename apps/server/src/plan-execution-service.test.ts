import { describe, expect, it } from 'vitest';
import { completePlanTask, rankPersonalizedExercises, selectPersonalizedExercises, skipPlanTask, startPlanTask } from './plan-execution-service';

describe('plan execution selector', () => {
  it('prioritizes Diagnostic errors, then due evidence, and skips mastered items', () => {
    const result = rankPersonalizedExercises({
      candidates: [
        { id: 'mastered', skill: 'READING', difficulty: 5, title: 'Mastered', exerciseType: 'mcq', tagsJson: '[]', promptMarkdown: '' },
        { id: 'wrong', skill: 'READING', difficulty: 6, title: 'Wrong', exerciseType: 'mcq', tagsJson: '[]', promptMarkdown: '' },
        { id: 'due', skill: 'READING', difficulty: 5.5, title: 'Due', exerciseType: 'mcq', tagsJson: '["urbanisation"]', promptMarkdown: '' },
      ],
      wrongIds: new Set(['wrong']),
      errorTerms: ['urbanisation'],
      dueVocabulary: [],
      masteredIds: new Set(['mastered']),
      estimatedBand: 5,
      targetBand: 7,
      confidence: 0.5,
      limit: 3,
    });

    expect(result.map((item) => item.candidate.id)).toEqual(['wrong', 'due']);
    expect(result[0]?.reason).toBe('diagnostic-wrong');
  });
});

describe('plan task state machine', () => {
  const plan = {
    id: 'plan-1', status: 'ACTIVE', jobStatus: 'TUTOR', allocationJson: JSON.stringify([
      { taskId: 'task-1', skill: 'READING', objective: 'Read', taskStatus: 'PENDING' },
    ]),
  };

  it('rejects completion before task start', async () => {
    const prisma = {
      studyPlan: { findFirst: async () => plan },
    };
    await expect(completePlanTask(prisma as never, 'task-1', {})).rejects.toThrow('must be started');
  });

  it('rejects starting terminal task', async () => {
    const terminalPlan = { ...plan, allocationJson: JSON.stringify([{ taskId: 'task-1', skill: 'READING', taskStatus: 'COMPLETED' }]) };
    const prisma = { studyPlan: { findFirst: async () => terminalPlan } };
    await expect(startPlanTask(prisma as never, 'task-1')).rejects.toThrow('already terminal');
  });

  it('keeps repeated terminal action harmless', async () => {
    const terminalPlan = { ...plan, allocationJson: JSON.stringify([{ taskId: 'task-1', skill: 'READING', taskStatus: 'SKIPPED', taskDurationSeconds: 4 }]) };
    const prisma = { studyPlan: { findFirst: async () => terminalPlan } };
    await expect(skipPlanTask(prisma as never, 'task-1')).resolves.toMatchObject({ task: { taskStatus: 'SKIPPED' }, durationSeconds: 4 });
  });

  it('scopes due vocabulary to the configured learner', async () => {
    let vocabularyWhere: unknown;
    const prisma = {
      exercise: { findMany: async () => [] },
      skillState: { findUnique: async () => null },
      attempt: { findMany: async () => [] },
      errorPattern: { findMany: async () => [] },
      vocabularyItem: { findMany: async ({ where }: { where: unknown }) => { vocabularyWhere = where; return []; } },
    };

    await selectPersonalizedExercises(prisma as never, 'READING');

    expect(vocabularyWhere).toMatchObject({
      learnerId: 'local-learner',
      nextReviewAt: { lte: expect.any(Date) },
    });
  });
});
