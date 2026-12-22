import { describe, expect, it, vi } from 'vitest';
import {
  gatherTutorToolContext,
  getDueVocabularySummary,
  lookupLearnerWeaknesses,
  searchRecommendedLessons,
} from './tutor-tools';

describe('Tutor local read-only tools', () => {
  it('lookupLearnerWeaknesses returns active error patterns and recent incorrect attempts', async () => {
    const submittedAt = new Date('2026-12-20T10:00:00.000Z');
    const prisma = {
      errorPattern: {
        findMany: vi.fn().mockResolvedValue([
          { category: 'grammar', subtype: 'inversion', occurrenceCount: 4, masteryScore: 0.25, status: 'ACTIVE' },
        ]),
      },
      attempt: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'att-1',
            exerciseId: 'ex-1',
            submittedAt,
            exercise: { title: 'Negative inversion drill', exerciseType: 'MCQ' },
          },
        ]),
      },
    };

    const result = await lookupLearnerWeaknesses(prisma as never, 'GRAMMAR', 5);
    expect(result.patterns).toEqual([
      { category: 'grammar', subtype: 'inversion', occurrenceCount: 4, masteryScore: 0.25, status: 'ACTIVE' },
    ]);
    expect(result.recentIncorrectAttempts).toEqual([
      {
        id: 'att-1',
        exerciseId: 'ex-1',
        exerciseTitle: 'Negative inversion drill',
        exerciseType: 'MCQ',
        submittedAt: submittedAt.toISOString(),
      },
    ]);
    expect(prisma.errorPattern.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ skill: 'GRAMMAR', status: { not: 'MASTERED' } }),
      take: 5,
    }));
  });

  it('searchRecommendedLessons prefers DERIVED lessons matching expanded Vietnamese concepts', async () => {
    const prisma = {
      lesson: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'roadmap-1', title: 'Inversion basics', skill: 'GRAMMAR', lessonType: 'ROADMAP', objectivesJson: '[]' },
          { id: 'derived-1', title: 'Inversion and negative adverbials', skill: 'GRAMMAR', lessonType: 'DERIVED', objectivesJson: '["Master inversion"]' },
          { id: 'unrelated-1', title: 'Article usage', skill: 'GRAMMAR', lessonType: 'DERIVED', objectivesJson: '[]' },
        ]),
      },
    };

    const lessons = await searchRecommendedLessons(prisma as never, 'Cách dùng đảo ngữ trong viết', 'GRAMMAR', 3);
    expect(lessons).toEqual([
      { id: 'derived-1', title: 'Inversion and negative adverbials', skill: 'GRAMMAR' },
      { id: 'roadmap-1', title: 'Inversion basics', skill: 'GRAMMAR' },
    ]);
  });

  it('getDueVocabularySummary returns dueCount and sample lemmas', async () => {
    const prisma = {
      vocabularyItem: {
        findMany: vi.fn().mockResolvedValue([{ lemma: 'mitigate' }, { lemma: 'resilient' }]),
        count: vi.fn().mockResolvedValue(7),
      },
    };

    const summary = await getDueVocabularySummary(prisma as never, 5);
    expect(summary).toEqual({ dueCount: 7, samples: ['mitigate', 'resilient'] });
    expect(prisma.vocabularyItem.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ nextReviewAt: { lte: expect.any(Date) } }),
    }));
  });

  it('gatherTutorToolContext aggregates all tools and records toolsUsed', async () => {
    const prisma = {
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
      lesson: { findMany: vi.fn().mockResolvedValue([{ id: 'l-1', title: 'Cohesion & synonym referencing', skill: 'WRITING', lessonType: 'DERIVED', objectivesJson: '[]' }]) },
      vocabularyItem: {
        findMany: vi.fn().mockResolvedValue([{ lemma: 'coherent' }]),
        count: vi.fn().mockResolvedValue(1),
      },
    };

    const ctx = await gatherTutorToolContext(prisma as never, 'Lỗi lặp từ Writing', 'WRITING');
    expect(ctx.recommendedLessons).toEqual([{ id: 'l-1', title: 'Cohesion & synonym referencing', skill: 'WRITING' }]);
    expect(ctx.dueVocabulary).toEqual({ dueCount: 1, samples: ['coherent'] });
    expect(ctx.toolsUsed).toEqual(['lookupLearnerWeaknesses', 'searchRecommendedLessons', 'getDueVocabularySummary']);
  });
});
