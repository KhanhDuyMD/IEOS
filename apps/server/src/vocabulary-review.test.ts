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
    lemma: 'sustainable',
    partOfSpeech: 'adjective',
    definition: 'able to continue without harming resources',
    metadataJson: JSON.stringify({ definitionVi: 'bền vững' }),
    examplesJson: JSON.stringify(['Sustainable transport helps cities.']),
    status: 'RECOGNISED' as const,
    masteryScore: 0.1,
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

  it('persists correct recall using deterministic spaced-recall transition', async () => {
    const findFirst = vi.fn().mockResolvedValue(vocabularyRow({ status: 'RETRIEVABLE', masteryScore: 0.4 }));
    const update = vi.fn().mockResolvedValue(vocabularyRow({ id: 'vocab-1', status: 'USABLE', masteryScore: 0.52, nextReviewAt: new Date('2026-09-23T00:00:00.000Z') }));
    const result = await submitVocabularyReview(
      { vocabularyItem: { findFirst, update } } as never,
      'vocab-1',
      { answer: ' Sustainable ' },
      new Date('2026-09-16T00:00:00.000Z'),
    );

    expect(result).toMatchObject({ id: 'vocab-1', correct: true, status: 'USABLE', masteryScore: 0.52 });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'vocab-1' },
      data: expect.objectContaining({ status: 'USABLE', masteryScore: 0.52, timesRecalled: { increment: 1 } }),
    }));
  });
});
