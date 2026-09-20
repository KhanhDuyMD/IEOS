import { describe, expect, it } from 'vitest';
import { alignShadowingTranscript } from './shadowing-alignment';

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

  it('leaves pause unavailable without segment timestamps', () => {
    const result = alignShadowingTranscript({ targetText: 'We practise daily', transcript: 'we practise daily', durationMs: 60000 });

    expect(result.pause).toBeNull();
    expect(result.wpm).toBe(3);
    expect(result).not.toHaveProperty('pronunciation');
  });
});
