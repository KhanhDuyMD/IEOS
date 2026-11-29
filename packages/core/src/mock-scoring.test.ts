import { describe, expect, it } from 'vitest';
import {
  isPairInEitherOrderMode,
  parsePairInEitherOrderKey,
  scorePairInEitherOrder,
  scorePairInEitherOrderEntries,
} from './mock-scoring';

describe('PAIR_IN_EITHER_ORDER mock scoring', () => {
  it('awards 2 points for exact match in same order and reversed order', () => {
    expect(scorePairInEitherOrder(['B', 'D'], ['B', 'D'])).toEqual([true, true]);
    expect(scorePairInEitherOrder(['D', 'B'], ['B', 'D'])).toEqual([true, true]);
    expect(scorePairInEitherOrder([' d ', 'b'], ['B', 'D'])).toEqual([true, true]);
  });

  it('prevents double-counting duplicate identical answers', () => {
    expect(scorePairInEitherOrder(['B', 'B'], ['B', 'D'])).toEqual([true, false]);
    expect(scorePairInEitherOrder(['D', 'D'], ['B', 'D'])).toEqual([true, false]);
    expect(scorePairInEitherOrder(['A', 'A'], ['B', 'D'])).toEqual([false, false]);
  });

  it('scores partial matches as 1 point and 0 points', () => {
    expect(scorePairInEitherOrder(['B', 'A'], ['B', 'D'])).toEqual([true, false]);
    expect(scorePairInEitherOrder(['A', 'D'], ['B', 'D'])).toEqual([false, true]);
    expect(scorePairInEitherOrder(['A', 'C'], ['B', 'D'])).toEqual([false, false]);
  });

  it('handles blank or invalid answers and invalid expected pairs safely', () => {
    expect(scorePairInEitherOrder(['', 'D'], ['B', 'D'])).toEqual([null, true]);
    expect(scorePairInEitherOrder(['B', '   '], ['B', 'D'])).toEqual([true, null]);
    expect(scorePairInEitherOrder([null, undefined], ['B', 'D'])).toEqual([null, null]);
    expect(scorePairInEitherOrder(['B', 'D'], ['B', 'B'])).toEqual([null, null]);
    expect(scorePairInEitherOrder(['B', 'D'], ['', 'D'])).toEqual([null, null]);
  });

  it('parses canonical and Cambridge-style PAIR_IN_EITHER_ORDER answer keys', () => {
    expect(isPairInEitherOrderMode({ kind: 'PAIR_IN_EITHER_ORDER' })).toBe(true);
    expect(parsePairInEitherOrderKey({ kind: 'PAIR_IN_EITHER_ORDER', answers: ['B', 'D'], pairId: 'L14-15' })).toEqual({
      pairKey: 'L14-15',
      expectedPair: ['B', 'D'],
    });
    expect(
      parsePairInEitherOrderKey({
        answer: null,
        answerMode: 'PAIR_IN_EITHER_ORDER',
        answerCandidates: ['A', 'D'],
        answerConstraint: { questions: ['L16', 'L15'], answers: ['A', 'D'] },
      }),
    ).toEqual({
      pairKey: 'L15|L16',
      expectedPair: ['A', 'D'],
    });
    expect(parsePairInEitherOrderKey({ kind: 'PAIR_IN_EITHER_ORDER', answers: ['B', 'B'], pairId: 'L14-15' })).toBeNull();
    expect(parsePairInEitherOrderKey({ kind: 'PAIR_IN_EITHER_ORDER', answers: ['B', 'D'] })).toBeNull();
  });

  it('scores grouped pair entries and rejects incomplete or mismatched pairs', () => {
    const valid = scorePairInEitherOrderEntries(
      [
        { id: 'q14', pairKey: 'L14|L15', expectedPair: ['B', 'D'] },
        { id: 'q15', pairKey: 'L14|L15', expectedPair: ['B', 'D'] },
      ],
      [
        { exerciseId: 'q14', answer: 'D' },
        { exerciseId: 'q15', answer: 'D' },
      ],
    );
    expect(valid.get('q14')).toBe(true);
    expect(valid.get('q15')).toBe(false);

    const incomplete = scorePairInEitherOrderEntries(
      [{ id: 'q14', pairKey: 'L14|L15', expectedPair: ['B', 'D'] }],
      [{ exerciseId: 'q14', answer: 'B' }],
    );
    expect(incomplete.get('q14')).toBeNull();

    const mismatched = scorePairInEitherOrderEntries(
      [
        { id: 'q14', pairKey: 'L14|L15', expectedPair: ['B', 'D'] },
        { id: 'q15', pairKey: 'L14|L15', expectedPair: ['B', 'E'] },
      ],
      [
        { exerciseId: 'q14', answer: 'B' },
        { exerciseId: 'q15', answer: 'D' },
      ],
    );
    expect(mismatched.get('q14')).toBeNull();
    expect(mismatched.get('q15')).toBeNull();
  });
});
