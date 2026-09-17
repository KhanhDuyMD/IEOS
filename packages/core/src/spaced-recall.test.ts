import { describe, expect, it } from 'vitest';
import { buildVocabularyCloze, normalizeVocabularyAnswer, reviewVocabularyProgress, sortVocabularyForReview } from './spaced-recall';

describe('spaced vocabulary review', () => {
  const now = new Date('2026-09-16T00:00:00.000Z');

  it('normalizes exact answers and builds a cloze', () => {
    expect(normalizeVocabularyAnswer('  Sustainable! ')).toBe('sustainable');
    expect(buildVocabularyCloze('sustainable', JSON.stringify(['A sustainable transport system helps cities.']))).toBe('A ____ transport system helps cities.');
    expect(buildVocabularyCloze('sustainable', 'bad-json')).toBeNull();
  });

  it('prioritizes due items, then lower mastery, with stable ties', () => {
    const items = [
      { id: 'later-low', masteryScore: 0, nextReviewAt: '2026-09-17T00:00:00.000Z', updatedAt: '2026-09-15T00:00:00.000Z' },
      { id: 'due-high', masteryScore: 0.8, nextReviewAt: '2026-09-15T00:00:00.000Z', updatedAt: '2026-09-15T00:00:00.000Z' },
      { id: 'due-low', masteryScore: 0.1, nextReviewAt: null, updatedAt: '2026-09-15T00:00:00.000Z' },
    ];
    expect(sortVocabularyForReview(items, now).map((item) => item.id)).toEqual(['due-low', 'due-high', 'later-low']);
  });

  it('moves recall forward and schedules the next review', () => {
    const transition = reviewVocabularyProgress('RETRIEVABLE', 0.4, true, now);
    expect(transition.status).toBe('USABLE');
    expect(transition.masteryScore).toBeCloseTo(0.52);
    expect(transition.nextReviewAt.toISOString()).toBe('2026-09-23T00:00:00.000Z');
  });
});
