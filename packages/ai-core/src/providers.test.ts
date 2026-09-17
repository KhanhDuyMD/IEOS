import { describe, expect, it } from 'vitest';
import { speakingAssessmentSchema, tutorReplySchema, writingAssessmentSchema } from '@ielts/shared';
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

  it('returns offline tutor guidance with the selected skill', async () => {
    const result = await new MockProvider().structured({
      schemaName: 'TutorReply',
      schema: tutorReplySchema,
      messages: [
        { role: 'system', content: 'You are an IELTS Tutor. Skill: SPEAKING.' },
        { role: 'user', content: 'How can I improve fluency?' },
      ],
    });
    expect(result.reply).toContain('SPEAKING');
  });

  it('returns deterministic schema-valid Speaking assessment from transcript context', async () => {
    const input = {
      schemaName: 'SpeakingAssessment',
      schema: speakingAssessmentSchema,
      messages: [],
      context: { transcript: 'I enjoy studying because it helps me reach my goals. For example, I practise every morning.' },
    };
    const provider = new MockProvider();
    const first = await provider.structured(input);
    const second = await provider.structured(input);

    expect(first).toEqual(second);
    expect(speakingAssessmentSchema.safeParse(first).success).toBe(true);
    expect(first.evidence[0]?.excerpt).toContain('I enjoy studying');
    expect(speakingAssessmentSchema.safeParse({ ...first, overallBand: 5.25 }).success).toBe(false);
  });
});
