import { describe, expect, it, vi } from 'vitest';
import type { Skill } from '@ielts/shared';
import { activateNextDiagnosticPlanJob, buildDiagnosticAllocations, claimDiagnosticPlanJobRerun, createDiagnosticPlanJob, refreshStudyPlan, studyPlanSnapshotFromRow, updateDiagnosticPlanJob, type DiagnosticPlanContext } from './planner-service';

const skills: Skill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'];

describe('Diagnostic Tutor planner', () => {
  it('preserves an active plan and unfinished task when refreshing after new evidence', async () => {
    const plan = { id: 'plan', jobStatus: null, allocationJson: JSON.stringify([{ skill: 'WRITING', taskStatus: 'ACTIVE', taskId: 'task' }]) };
    const updateMany = vi.fn();
    const create = vi.fn();
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst: vi.fn().mockResolvedValueOnce(plan).mockResolvedValueOnce(null), findUniqueOrThrow: vi.fn(), update: vi.fn(), updateMany, create } }),
    };
    await expect(refreshStudyPlan(prisma as never)).resolves.toEqual(plan);
    expect(updateMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a new plan after all tasks are finished', async () => {
    const plan = { id: 'old', jobStatus: null, allocationJson: JSON.stringify([{ skill: 'WRITING', taskStatus: 'COMPLETED' }]) };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const create = vi.fn().mockResolvedValue({ id: 'new' });
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.5 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst: vi.fn().mockResolvedValueOnce(plan).mockResolvedValueOnce(null), findUniqueOrThrow: vi.fn(), update: vi.fn(), updateMany, create } }),
    };
    await expect(refreshStudyPlan(prisma as never)).resolves.toEqual({ id: 'new' });
    expect(updateMany).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]![0].data.allocationJson).toContain('WRITING');
  });

  it('replaces a failed empty plan instead of treating it as unfinished work', async () => {
    const failedPlan = { id: 'failed-diagnostic', jobStatus: 'FAILED', allocationJson: '[]' };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const create = vi.fn().mockResolvedValue({ id: 'next-plan' });
    const findFirst = vi.fn().mockResolvedValueOnce(failedPlan).mockResolvedValueOnce(null);
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([{ skill: 'WRITING', estimatedBand: 5, targetBand: 7, confidence: 0.5 }]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst, updateMany, create } }),
    };
    await expect(refreshStudyPlan(prisma as never)).resolves.toEqual({ id: 'next-plan' });
    expect(updateMany).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
  });

  it('activates a queued Diagnostic plan before creating a generic refresh', async () => {
    const pending = { id: 'diagnostic-plan', status: 'SUPERSEDED', jobStatus: 'QUEUED', diagnosticId: 'diagnostic-1', allocationJson: '[]' };
    const active = { ...pending, status: 'ACTIVE' };
    const create = vi.fn();
    const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(pending);
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([]) },
      studyPlan: { updateMany: vi.fn().mockResolvedValue({ count: 0 }), findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: {
        findFirst,
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn(),
        findUniqueOrThrow: vi.fn().mockResolvedValue(active),
        create,
      } }),
    };
    await expect(refreshStudyPlan(prisma as never)).resolves.toMatchObject({ id: 'diagnostic-plan', status: 'ACTIVE' });
    expect(create).not.toHaveBeenCalled();
  });

  it('uses recent objective errors to prioritize the next plan', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'new' });
    const state = (skill: string) => ({ skill, estimatedBand: 5, targetBand: 7, confidence: 0.5 });
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([state('WRITING'), state('READING')]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([{ isCorrect: false, session: { skill: 'READING' } }]) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn(), create } }),
    };
    await refreshStudyPlan(prisma as never);
    const allocations = JSON.parse(create.mock.calls[0]![0].data.allocationJson) as Array<{ skill: string; reason: string }>;
    expect(allocations[0]?.skill).toBe('READING');
    expect(allocations[0]?.reason).toContain('1 câu sai');
  });

  it('uses the validated Mock attempt skill snapshot when session and exercise skills differ', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'new' });
    const state = (skill: string) => ({ skill, estimatedBand: 5, targetBand: 7, confidence: 0.5 });
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([state('LISTENING'), state('READING')]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([{
        isCorrect: false,
        metadataJson: '{"mock":true,"skill":"READING"}',
        session: { mode: 'MOCK', skill: 'LISTENING' },
        exercise: { skill: 'LISTENING' },
      }]) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn(), create } }),
    };

    await refreshStudyPlan(prisma as never);

    const allocations = JSON.parse(create.mock.calls[0]![0].data.allocationJson) as Array<{ skill: string; reason: string }>;
    expect(allocations.find((allocation) => allocation.skill === 'READING')?.reason).toContain('1 câu sai');
    expect(allocations.find((allocation) => allocation.skill === 'LISTENING')?.reason).not.toContain('1 câu sai');
  });

  it('uses exercise skill when a legacy Mock attempt has no valid skill snapshot', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'new' });
    const state = (skill: string) => ({ skill, estimatedBand: 5, targetBand: 7, confidence: 0.5 });
    const prisma = {
      skillState: { findMany: vi.fn().mockResolvedValue([state('LISTENING'), state('READING')]) },
      errorPattern: { findMany: vi.fn().mockResolvedValue([]) },
      attempt: { findMany: vi.fn().mockResolvedValue([{
        isCorrect: false,
        metadataJson: '{"mock":false,"skill":"LISTENING"}',
        session: { mode: 'MOCK', skill: 'LISTENING' },
        exercise: { skill: 'READING' },
      }]) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn(), create } }),
    };

    await refreshStudyPlan(prisma as never);

    const allocations = JSON.parse(create.mock.calls[0]![0].data.allocationJson) as Array<{ skill: string; reason: string }>;
    expect(allocations.find((allocation) => allocation.skill === 'READING')?.reason).toContain('1 câu sai');
    expect(allocations.find((allocation) => allocation.skill === 'LISTENING')?.reason).not.toContain('1 câu sai');
  });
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
          findFirst: async () => null,
          updateMany: async () => ({ count: 0 }),
          create: async () => created,
        },
      }),
    };

    const job = await createDiagnosticPlanJob(prisma as never, 'diagnostic-1');
    expect(job).toMatchObject({ id: 'plan-job-1', jobStatus: 'QUEUED', diagnosticId: 'diagnostic-1' });
    expect(studyPlanSnapshotFromRow(created).jobStatus).toBe('QUEUED');
  });

  it('queues a Diagnostic plan without superseding unfinished work', async () => {
    const current = { id: 'active-plan', allocationJson: JSON.stringify([{ taskId: 'writing', taskStatus: 'ACTIVE' }]), jobStatus: null };
    const create = vi.fn().mockResolvedValue({ status: 'SUPERSEDED', jobStatus: 'QUEUED', allocationJson: '[]' });
    const updateMany = vi.fn();
    const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(current);
    const prisma = {
      studyPlan: { findFirst: vi.fn().mockResolvedValue(null) },
      studySession: { findFirst: vi.fn().mockResolvedValue({ id: 'diagnostic-session' }) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst, updateMany, create } }),
    };
    const job = await createDiagnosticPlanJob(prisma as never, 'diagnostic-queued');
    expect(job).toMatchObject({ status: 'SUPERSEDED', jobStatus: 'QUEUED' });
    expect(updateMany).not.toHaveBeenCalled();
    expect(create.mock.calls[0]![0].data.fallbackReason).toContain('kế hoạch hiện tại');
  });

  it('atomically activates the next queued Diagnostic plan after active work ends', async () => {
    const pending = { id: 'queued-plan', diagnosticId: 'diagnostic-2' };
    const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(pending);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = { $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ studyPlan: { findFirst, update: vi.fn(), updateMany } }) };
    await expect(activateNextDiagnosticPlanJob(prisma as never)).resolves.toBe('queued-plan');
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'queued-plan', status: 'SUPERSEDED', jobStatus: 'QUEUED' }, data: expect.objectContaining({ status: 'ACTIVE' }) }));
  });

  it('does not update a reset or superseded Diagnostic plan job', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });

    await expect(updateDiagnosticPlanJob({ studyPlan: { updateMany } } as never, 'reset-plan', { jobStatus: 'FAILED' })).resolves.toEqual({ count: 0 });

    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'reset-plan', learnerId: 'local-learner', status: 'ACTIVE' },
      data: expect.objectContaining({ jobStatus: 'FAILED' }),
    }));
  });

  it('atomically claims only one failed empty Diagnostic job rerun', async () => {
    const state: Record<string, unknown> = {
      id: 'failed-plan', learnerId: 'local-learner', status: 'ACTIVE', jobStatus: 'FAILED', allocationJson: '[]',
      jobAttempts: 1, fallbackReason: 'provider failed',
    };
    const updateMany = vi.fn(async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (!Object.entries(args.where).every(([key, value]) => state[key] === value)) return { count: 0 };
      Object.assign(state, args.data);
      return { count: 1 };
    });

    const [first, second] = await Promise.all([
      claimDiagnosticPlanJobRerun({ studyPlan: { updateMany } } as never, 'failed-plan'),
      claimDiagnosticPlanJobRerun({ studyPlan: { updateMany } } as never, 'failed-plan'),
    ]);

    expect([first.count, second.count].sort()).toEqual([0, 1]);
    expect(state).toMatchObject({ jobStatus: 'QUEUED', jobAttempts: 1, fallbackReason: null, allocationJson: '[]' });
    expect(updateMany.mock.calls[0]![0].data).not.toHaveProperty('jobAttempts');
    expect(updateMany.mock.calls[0]![0].where).toEqual({
      id: 'failed-plan', learnerId: 'local-learner', status: 'ACTIVE', jobStatus: 'FAILED', allocationJson: '[]',
    });
    expect(updateMany.mock.calls[0]![0].data).not.toHaveProperty('allocationJson');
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
