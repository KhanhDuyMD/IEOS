import { describe, expect, it } from 'vitest';
import { writingAssessmentSchema } from '@ielts/shared';
import { MockProvider } from './providers';

describe('MockProvider', () => {
  it('returns schema-valid Writing assessment without network', async () => {
    const result = await new MockProvider().structured({
      schemaName: 'WritingAssessment',
      schema: writingAssessmentSchema,
      messages: [],
      context: { response: 'This is a short response that states an opinion but needs more development.' },
    });
    expect(result.overallBand).toBeGreaterThan(0);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.overallBand).toBeLessThanOrEqual(7);
    expect(result.overallBand).toBeGreaterThanOrEqual(4);
  });
});
