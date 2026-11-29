import { describe, expect, it } from 'vitest';
import { optionValues, promptText } from './import_cambridge_11_test3_mock';

describe('Cambridge 11 Test 3 Mock prompt mapping', () => {
  it('uses scorer-compatible option values for displayed multiple-choice labels', () => {
    expect(optionValues([
      'A. It will move to a new location.',
      'B. It will have extended hours.',
      'TRUE',
      'NOT GIVEN',
    ])).toEqual(['A', 'B', 'TRUE', 'NOT GIVEN']);
  });

  it('includes shared instructions and choices once in the displayed prompt', () => {
    expect(promptText({
      instructions: 'Choose one answer.',
      promptMarkdown: 'Why did the town change the bus routes?',
      options: ['A. To add more routes.', 'B. To reduce delays.'],
    })).toBe('Choose one answer.\n\nWhy did the town change the bus routes?\n\nA. To add more routes.\nB. To reduce delays.');
    expect(promptText({
      instructions: 'Choose one answer.',
      promptMarkdown: 'Choose one answer.\n\nA. First choice\nB. Second choice',
      options: ['A. First choice', 'B. Second choice'],
    })).toBe('Choose one answer.\n\nA. First choice\nB. Second choice');
  });
});
