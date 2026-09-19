import { describe, expect, it } from 'vitest';
import { getDueQueue } from './learning-features-service';

describe('learning feature queue', () => {
  it('merges plan, error, and due vocabulary deterministically', async () => {
    const prisma = {
      studyPlan: { findFirst: async () => ({ allocationJson: JSON.stringify([{ taskId: 'plan-1', skill: 'READING', objective: 'Read', reason: 'Gap', minutes: 20 }]) }) },
      errorPattern: { findMany: async () => [{ id: 'error-1', skill: 'WRITING', category: 'grammar', subtype: 'agreement', evidenceJson: JSON.stringify([{ correction: 'Check subject agreement' }]) }] },
      vocabularyItem: { findMany: async () => [{ id: 'word-1', lemma: 'retrieval', definition: 'recall' }] },
    };
    const result = await getDueQueue(prisma as never);
    expect(result.items.map((item) => item.id)).toEqual(['plan-1', 'error-1', 'word-1']);
  });
});
