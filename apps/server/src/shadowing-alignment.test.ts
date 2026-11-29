import { describe, expect, it } from 'vitest';
import { alignShadowingTranscript } from './shadowing-alignment';

function expectAlignmentTooLarge(input: Parameters<typeof alignShadowingTranscript>[0]): void {
  let error: unknown;
  try {
    alignShadowingTranscript(input);
  } catch (caught) {
    error = caught;
  }
  expect(error).toMatchObject({ code: 'SHADOWING_ALIGNMENT_TOO_LARGE', status: 422 });
}

describe('shadowing alignment', () => {
  it('matches exact text after token normalization', () => {
    expect(alignShadowingTranscript({ targetText: 'Hello, world!', transcript: 'hello world', durationMs: 60000 })).toEqual({
      matchedWords: ['hello', 'world'],
      omissions: [],
      additions: [],
      coverage: 1,
      wpm: 2,
      pause: null,
    });
  });

  it('reports omitted target words', () => {
    expect(alignShadowingTranscript({ targetText: 'I like green tea', transcript: 'I like tea' })).toMatchObject({
      matchedWords: ['i', 'like', 'tea'],
      omissions: ['green'],
      additions: [],
      coverage: 0.75,
      wpm: null,
    });
  });

  it('reports added transcript words', () => {
    expect(alignShadowingTranscript({ targetText: 'I like tea', transcript: 'I really like tea', durationMs: 30000 })).toMatchObject({
      matchedWords: ['i', 'like', 'tea'],
      omissions: [],
      additions: ['really'],
      coverage: 1,
      wpm: 8,
    });
  });

  it('handles empty transcript without throwing', () => {
    expect(alignShadowingTranscript({ targetText: 'Keep learning', transcript: '', durationMs: 30000 })).toEqual({
      matchedWords: [],
      omissions: ['keep', 'learning'],
      additions: [],
      coverage: 0,
      wpm: 0,
      pause: null,
    });
  });

  it('keeps Unicode normalization and accepts null transcript with empty target', () => {
    expect(alignShadowingTranscript({ targetText: 'Cafe\u0301 — ＡＢＣ', transcript: 'CAFÉ abc' })).toEqual({
      matchedWords: ['café', 'abc'],
      omissions: [],
      additions: [],
      coverage: 1,
      wpm: null,
      pause: null,
    });
    expect(alignShadowingTranscript({ targetText: '', transcript: null })).toEqual({
      matchedWords: [],
      omissions: [],
      additions: [],
      coverage: 0,
      wpm: null,
      pause: null,
    });
  });

  it('rejects either raw string above 20,000 characters and accepts the limit', () => {
    expectAlignmentTooLarge({ targetText: '!'.repeat(20_001), transcript: null });
    expectAlignmentTooLarge({ targetText: 'x', transcript: '!'.repeat(20_001) });
    expect(alignShadowingTranscript({ targetText: '!'.repeat(20_000), transcript: null })).toEqual({
      matchedWords: [],
      omissions: [],
      additions: [],
      coverage: 0,
      wpm: null,
      pause: null,
    });
  });

  it('rejects more than 2,000 normalized tokens and accepts 2,000', () => {
    expect(alignShadowingTranscript({ targetText: 'word '.repeat(2_000), transcript: null }).omissions).toHaveLength(2_000);
    expectAlignmentTooLarge({ targetText: 'word '.repeat(2_001), transcript: null });
  });

  it('caps the dynamic programming matrix at 1,000,000 cells', () => {
    expect(alignShadowingTranscript({ targetText: 'word '.repeat(999), transcript: 'word '.repeat(999) }).matchedWords).toHaveLength(999);
    expectAlignmentTooLarge({ targetText: 'word '.repeat(999), transcript: 'word '.repeat(1_000) });
  });

  it('leaves pause unavailable without segment timestamps', () => {
    const result = alignShadowingTranscript({ targetText: 'We practise daily', transcript: 'we practise daily', durationMs: 60000 });

    expect(result.pause).toBeNull();
    expect(result.wpm).toBe(3);
    expect(result).not.toHaveProperty('pronunciation');
  });
});
