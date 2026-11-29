import { describe, expect, it } from 'vitest';
import { exerciseSourceId, exerciseSourceLocators, isPracticeOnly } from './derived-content-policy';

describe('derived lesson practice-only policy', () => {
  it('excludes only explicitly flagged lessons from Mock eligibility', () => {
    expect(isPracticeOnly({ practiceOnly: true })).toBe(true);
    expect(isPracticeOnly({})).toBe(false);
    expect(isPracticeOnly({ practiceOnly: false })).toBe(false);
  });
});

describe('derived exercise source', () => {
  it('uses exercise-level provenance and falls back to the lesson source', () => {
    expect(exerciseSourceId({ source: { sourceId: 'src-exercise' } }, 'src-lesson')).toBe('src-exercise');
    expect(exerciseSourceId({}, 'src-lesson')).toBe('src-lesson');
    expect(exerciseSourceId({ source: { sourceId: ' ' } }, 'src-lesson')).toBe('src-lesson');
  });

  it('keeps a secondary exercise locator and hash separate from the main lesson source', () => {
    const lessonLocators = [`source-sha256:${'a'.repeat(64)}`, 'main-source.pdf#p2'];
    expect(exerciseSourceLocators({ source: { sourceId: 'src-secondary', locator: 'secondary-source.txt line 17' } }, lessonLocators, 'b'.repeat(64)))
      .toEqual([`source-sha256:${'b'.repeat(64)}`, 'secondary-source.txt line 17']);
    expect(exerciseSourceLocators({}, lessonLocators)).toEqual(lessonLocators);
  });
});
