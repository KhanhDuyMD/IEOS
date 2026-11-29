import { describe, expect, it } from 'vitest';
import { getDueQueue, getTutorJobCenter } from './learning-features-service';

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

  it('uses execution task IDs for due allocations without stored IDs', async () => {
    const prisma = {
      studyPlan: {
        findFirst: async () => ({
          id: 'plan-1',
          diagnosticId: 'diagnostic-1',
          allocationJson: JSON.stringify([
            { skill: 'READING', taskStatus: 'COMPLETED' },
            { skill: 'LISTENING', taskStatus: 'PENDING', objective: 'Listen' },
          ]),
        }),
      },
      errorPattern: { findMany: async () => [] },
      vocabularyItem: { findMany: async () => [] },
    };

    const result = await getDueQueue(prisma as never);

    expect(result.items.map((item) => item.id)).toEqual(['diagnostic-1:LISTENING:2']);
  });

  it.each([
    ['ACTIVE', 'FAILED', '[]', true],
    ['COMPLETED', 'FAILED', '[]', false],
    ['ACTIVE', 'QUEUED', '[]', false],
    ['ACTIVE', 'FAILED', '[{"taskStatus":"ACTIVE"}]', false],
  ])('reports rerun eligibility for plan status %s, job status %s, allocations %s', async (status, jobStatus, allocationJson, canRerun) => {
    const prisma = {
      studyPlan: { findFirst: async () => ({ id: 'plan-1', status, jobStatus, allocationJson, jobAttempts: 2 }) },
      agentRun: { findFirst: async () => null },
    };

    const result = await getTutorJobCenter(prisma as never, 'diagnostic-1');

    expect(result?.canRerun).toBe(canRerun);
  });
});
