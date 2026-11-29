import { describe, expect, it, vi } from 'vitest';
import { getVocabularyReview, submitVocabularyReview } from './vocabulary-review';

function vocabularyRow(overrides: Partial<{
  id: string;
  lemma: string;
  definition: string;
  metadataJson: string;
  examplesJson: string;
  status: 'RECOGNISED' | 'UNDERSTOOD' | 'RETRIEVABLE' | 'USABLE' | 'MASTERED';
  masteryScore: number;
  nextReviewAt: Date | null;
  updatedAt: Date;
}> = {}) {
  return {
    id: 'vocab-1',
    learnerId: 'local-learner',
    lemma: 'sustainable',
    partOfSpeech: 'adjective',
    definition: 'able to continue without harming resources',
    metadataJson: JSON.stringify({ definitionVi: 'bền vững' }),
    examplesJson: JSON.stringify(['Sustainable transport helps cities.']),
    status: 'RECOGNISED' as const,
    masteryScore: 0.1,
    timesRecalled: 0,
    timesUsedWriting: 0,
    nextReviewAt: null,
    updatedAt: new Date('2026-09-15T00:00:00.000Z'),
    ...overrides,
  };
}

describe('vocabulary review service', () => {
  it('returns due, low-mastery items with bilingual meaning and cloze prompt', async () => {
    const findMany = vi.fn().mockResolvedValue([
      vocabularyRow({ id: 'later', lemma: 'later', masteryScore: 0, nextReviewAt: new Date('2026-09-17T00:00:00.000Z') }),
      vocabularyRow({ id: 'due', masteryScore: 0.2 }),
    ]);
    const result = await getVocabularyReview({ vocabularyItem: { findMany } } as never, 1, new Date('2026-09-16T00:00:00.000Z'));

    expect(result.dueCount).toBe(1);
    expect(result.items[0]).toMatchObject({ id: 'due', definitionVi: 'bền vững', prompt: '____ transport helps cities.' });
    expect(result.items[0]?.letterCount).toBe('sustainable'.length);
  });

  it('counts and selects due items beyond the first 100 not-due items', async () => {
    const now = new Date('2026-09-16T00:00:00.000Z');
    const rows = [
      ...Array.from({ length: 100 }, (_, index) => vocabularyRow({
        id: 'not-due-' + (index + 1),
        lemma: 'not-due-' + (index + 1),
        masteryScore: index / 1000,
        nextReviewAt: new Date('2026-09-17T00:00:00.000Z'),
      })),
      vocabularyRow({
        id: 'due-high-mastery',
        lemma: 'due',
        masteryScore: 0.99,
        nextReviewAt: new Date('2026-09-15T00:00:00.000Z'),
      }),
    ];
    const findMany = vi.fn(async ({ take }: { take?: number }) => take ? rows.slice(0, take) : rows);
    const result = await getVocabularyReview({ vocabularyItem: { findMany } } as never, 2, now);

    expect(result.dueCount).toBe(1);
    expect(result.items.map((item) => item.id)).toEqual(['due-high-mastery', 'not-due-1']);
    expect(findMany.mock.calls[0]?.[0]).not.toHaveProperty('take');
  });

  it('orders due items by due time before mastery when limiting results', async () => {
    const now = new Date('2026-09-16T00:00:00.000Z');
    const findMany = vi.fn().mockResolvedValue([
      vocabularyRow({ id: 'newer-low-mastery', lemma: 'newer', masteryScore: 0.1, nextReviewAt: new Date('2026-09-15T00:00:00.000Z') }),
      vocabularyRow({ id: 'older-high-mastery', lemma: 'older', masteryScore: 0.95, nextReviewAt: new Date('2026-09-14T00:00:00.000Z') }),
    ]);

    const result = await getVocabularyReview({ vocabularyItem: { findMany } } as never, 1, now);

    expect(result.dueCount).toBe(2);
    expect(result.items.map((item) => item.id)).toEqual(['older-high-mastery']);
  });

  it('persists correct recall using deterministic spaced-recall transition', async () => {
    const findFirst = vi.fn().mockResolvedValue(vocabularyRow({ status: 'RETRIEVABLE', masteryScore: 0.4 }));
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const result = await submitVocabularyReview(
      { vocabularyItem: { findFirst, updateMany } } as never,
      'vocab-1',
      { answer: ' Sustainable ' },
      new Date('2026-09-16T00:00:00.000Z'),
    );

    expect(result).toMatchObject({ id: 'vocab-1', correct: true, status: 'USABLE', masteryScore: 0.52 });
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'vocab-1', status: 'RETRIEVABLE', masteryScore: 0.4 }),
      data: expect.objectContaining({ status: 'USABLE', masteryScore: 0.52, timesRecalled: { increment: 1 } }),
    }));
  });

  it('returns conflict after bounded compare-and-update retries', async () => {
    const findFirst = vi.fn().mockResolvedValue(vocabularyRow());
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });

    await expect(submitVocabularyReview(
      { vocabularyItem: { findFirst, updateMany } } as never,
      'vocab-1',
      { answer: 'sustainable' },
      new Date('2026-09-16T00:00:00.000Z'),
    )).rejects.toMatchObject({ status: 409, code: 'VOCABULARY_REVIEW_CONFLICT' });

    expect(findFirst).toHaveBeenCalledTimes(3);
    expect(updateMany).toHaveBeenCalledTimes(3);
  });
});
