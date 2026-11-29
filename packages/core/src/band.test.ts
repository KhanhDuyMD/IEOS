import { describe, expect, it } from 'vitest';
import { calculateOverallBand } from './band';

describe('calculateOverallBand', () => {
  it('averages four criterion bands and rounds to an IELTS half band', () => {
    expect(calculateOverallBand([6, 6, 6.5, 6.5])).toBe(6.5);
  });
});
