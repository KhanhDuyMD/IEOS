import { describe, expect, it } from 'vitest';
import type { Skill } from '@ielts/shared';
import { buildDiagnosticAllocations, createDiagnosticPlanJob, studyPlanSnapshotFromRow, type DiagnosticPlanContext } from './planner-service';

const skills: Skill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];

describe('Diagnostic Tutor planner', () => {
  it('prioritizes wrong exercises and keeps verified resources bounded', () => {
    const context: DiagnosticPlanContext = {
      diagnosticId: 'diagnostic-1',
      skills: skills.map((skill) => ({ skill, estimatedBand: 5, targetBand: 6.5, confidence: 0.3 })),
      wrongExerciseIds: { SPEAKING: ['wrong-speaking'] },
      activeErrorCounts: {},
      resourcesBySkill: {
        SPEAKING: [
          { id: 'normal-speaking', title: 'Normal', type: 'speaking-prompt', provenance: { sourceId: 'source-1', sourceTitle: 'Open source', rights: 'OPEN_LICENSE', locator: 'unit 1' }, lesson: null },
          { id: 'wrong-speaking', title: 'Wrong', type: 'speaking-prompt', provenance: { sourceId: 'source-1', sourceTitle: 'Open source', rights: 'OPEN_LICENSE', locator: 'unit 2' }, lesson: null },
          { id: 'third-speaking', title: 'Third', type: 'speaking-prompt', provenance: { sourceId: 'source-1', sourceTitle: 'Open source', rights: 'OPEN_LICENSE', locator: 'unit 3' }, lesson: null },
          { id: 'fourth-speaking', title: 'Fourth', type: 'speaking-prompt', provenance: { sourceId: 'source-1', sourceTitle: 'Open source', rights: 'OPEN_LICENSE', locator: 'unit 4' }, lesson: null },
        ],
      },
    };

    const allocations = buildDiagnosticAllocations(context);
    const speaking = allocations.find((allocation) => allocation.skill === 'SPEAKING');

    expect(speaking?.diagnosticId).toBe('diagnostic-1');
    expect(speaking?.exercises).toHaveLength(3);
    expect(speaking?.exercises?.[0]?.id).toBe('wrong-speaking');
    expect(speaking?.exercises?.every((exercise) => exercise.provenance.rights === 'OPEN_LICENSE')).toBe(true);
  });

  it('persists a queued Diagnostic job and exposes status metadata', async () => {
    const created = {
      id: 'plan-job-1',
      learnerId: 'local-learner',
      status: 'ACTIVE',
      jobStatus: 'QUEUED',
      jobAttempts: 0,
      diagnosticId: 'diagnostic-1',
      fallbackReason: null,
      jobUpdatedAt: new Date('2026-09-19T00:00:00.000Z'),
      startDate: new Date('2026-09-19T00:00:00.000Z'),
      endDate: new Date('2026-09-20T00:00:00.000Z'),
      rationaleJson: 'queued',
      allocationJson: '[]',
    };
    const prisma = {
      studyPlan: { findFirst: async () => null },
      studySession: { findFirst: async () => ({ id: 'diagnostic-session-1' }) },
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
        studyPlan: {
          updateMany: async () => ({ count: 0 }),
          create: async () => created,
        },
      }),
    };

    const job = await createDiagnosticPlanJob(prisma as never, 'diagnostic-1');
    expect(job).toMatchObject({ id: 'plan-job-1', jobStatus: 'QUEUED', diagnosticId: 'diagnostic-1' });
    expect(studyPlanSnapshotFromRow(created).jobStatus).toBe('QUEUED');
  });

  it('rejects invalid Diagnostic without superseding or creating a job', async () => {
    let transactionCalled = false;
    const prisma = {
      studySession: { findFirst: async () => null },
      studyPlan: { findFirst: async () => { throw new Error('must not query plans'); } },
      $transaction: async () => { transactionCalled = true; },
    };
    await expect(createDiagnosticPlanJob(prisma as never, 'stale-diagnostic')).rejects.toThrow('Completed Diagnostic not found');
    expect(transactionCalled).toBe(false);
  });
});
