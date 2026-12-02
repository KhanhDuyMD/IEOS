import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { completePlanTask, getDailyPlan, rankPersonalizedExercises, selectPersonalizedExercises, skipPlanTask, startPlanTask } from './plan-execution-service';

describe('plan execution selector', () => {
  it('prioritizes Diagnostic errors, then due evidence, and skips mastered items', () => {
    const result = rankPersonalizedExercises({
      candidates: [
        { id: 'mastered', skill: 'READING', difficulty: 5, title: 'Mastered', exerciseType: 'mcq', tagsJson: '[]', promptMarkdown: '' },
        { id: 'wrong', skill: 'READING', difficulty: 6, title: 'Wrong', exerciseType: 'mcq', tagsJson: '[]', promptMarkdown: '' },
        { id: 'due', skill: 'READING', difficulty: 5.5, title: 'Due', exerciseType: 'mcq', tagsJson: '["urbanisation"]', promptMarkdown: '' },
      ],
      wrongIds: new Set(['wrong']),
      errorTerms: ['urbanisation'],
      dueVocabulary: [],
      masteredIds: new Set(['mastered']),
      estimatedBand: 5,
      targetBand: 7,
      confidence: 0.5,
      limit: 3,
    });

    expect(result.map((item) => item.candidate.id)).toEqual(['wrong', 'due']);
    expect(result[0]?.reason).toBe('diagnostic-wrong');
  });
});

describe('plan task state machine', () => {
  const plan = {
    id: 'plan-1', status: 'ACTIVE', jobStatus: 'TUTOR', allocationJson: JSON.stringify([
      { taskId: 'task-1', skill: 'READING', objective: 'Read', taskStatus: 'PENDING' },
    ]),
  };

  it('rejects completion before task start', async () => {
    const prisma = {
      studyPlan: { findFirst: async () => plan },
    };
    await expect(completePlanTask(prisma as never, 'task-1', {})).rejects.toThrow('must be started');
  });

  it('rejects starting terminal task', async () => {
    const terminalPlan = { ...plan, allocationJson: JSON.stringify([{ taskId: 'task-1', skill: 'READING', taskStatus: 'COMPLETED' }]) };
    const prisma = { studyPlan: { findFirst: async () => terminalPlan } };
    await expect(startPlanTask(prisma as never, 'task-1')).rejects.toThrow('already terminal');
  });

  it('keeps repeated terminal action harmless', async () => {
    const terminalPlan = { ...plan, allocationJson: JSON.stringify([{ taskId: 'task-1', skill: 'READING', taskStatus: 'SKIPPED', taskDurationSeconds: 4 }]) };
    const prisma = { studyPlan: { findFirst: async () => terminalPlan } };
    await expect(skipPlanTask(prisma as never, 'task-1')).resolves.toMatchObject({ task: { taskStatus: 'SKIPPED' }, durationSeconds: 4 });
  });

  it('uses allocation compare-and-set when finishing a task and updating its session', async () => {
    const activePlan = {
      ...plan,
      allocationJson: JSON.stringify([{
        taskId: 'task-1',
        skill: 'READING',
        objective: 'Read',
        taskStatus: 'ACTIVE',
        taskStartedAt: '2026-09-16T00:00:00.000Z',
        lesson: { id: 'lesson-1', title: 'Reading', provenance: { sourceId: 'source', sourceTitle: 'Source', rights: 'USER_OWNED', locator: null } },
      }, {
        taskId: 'task-2',
        skill: 'LISTENING',
        objective: 'Listen',
        taskStatus: 'PENDING',
        lesson: { id: 'lesson-2', title: 'Listening', provenance: { sourceId: 'source', sourceTitle: 'Source', rights: 'USER_OWNED', locator: null } },
      }]),
    };
    const session = { id: 'session-1', startedAt: new Date('2026-09-16T00:00:00.000Z'), attempts: [] };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const claimSession = vi.fn().mockResolvedValue({ count: 1 });
    const updateSession = vi.fn();
    const findAttempts = vi.fn().mockResolvedValue([{ isCorrect: true }, { isCorrect: false }, { isCorrect: null }]);
    const prisma = {
      studyPlan: { findFirst: async () => activePlan },
      studySession: { findFirst: async () => session },
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
        studyPlan: { updateMany },
        studySession: { updateMany: claimSession, update: updateSession },
        attempt: { findMany: findAttempts },
      }),
    };

    const result = await completePlanTask(prisma as never, 'task-1', { durationSeconds: 30, accuracy: 1 });

    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'plan-1', learnerId: 'local-learner', status: 'ACTIVE', allocationJson: activePlan.allocationJson },
      data: expect.objectContaining({ allocationJson: expect.any(String) }),
    }));
    expect(updateMany.mock.calls[0]?.[0].data).not.toHaveProperty('status');
    expect(JSON.parse(updateMany.mock.calls[0]?.[0].data.allocationJson).find((item: { taskId: string }) => item.taskId === 'task-1').taskAccuracy).toBe(0.5);
    expect(result.accuracy).toBe(0.5);
    expect(findAttempts).toHaveBeenCalledOnce();
    expect(updateSession).toHaveBeenCalledOnce();
  });

  it('returns null accuracy when task has no scored attempts', async () => {
    const activePlan = {
      ...plan,
      allocationJson: JSON.stringify([{
        taskId: 'task-1', skill: 'READING', objective: 'Read', taskStatus: 'ACTIVE',
        lesson: { id: 'lesson-1', title: 'Reading', provenance: { sourceId: 'source', sourceTitle: 'Source', rights: 'USER_OWNED', locator: null } },
      }, {
        taskId: 'task-2', skill: 'LISTENING', objective: 'Listen', taskStatus: 'PENDING',
        lesson: { id: 'lesson-2', title: 'Listening', provenance: { sourceId: 'source', sourceTitle: 'Source', rights: 'USER_OWNED', locator: null } },
      }]),
    };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      studyPlan: { findFirst: async () => activePlan },
      studySession: { findFirst: async () => ({ id: 'session-1', startedAt: new Date(), attempts: [] }) },
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
        studyPlan: { updateMany },
        studySession: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), update: vi.fn() },
        attempt: { findMany: async () => [{ isCorrect: null }] },
      }),
    };

    const result = await completePlanTask(prisma as never, 'task-1', { durationSeconds: 30 });

    expect(result.accuracy).toBeNull();
    expect(JSON.parse(updateMany.mock.calls[0]?.[0].data.allocationJson)[0].taskAccuracy).toBeNull();
  });

  it('returns one active session when two Prisma clients start the same task concurrently', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'ieos-plan-start-cas-'));
    const databasePath = join(tempRoot, 'plan.db');
    const datasourceUrl = pathToFileURL(databasePath).href.replace(/^file:\/\/\/(?=[A-Za-z]:\/)/, 'file:');
    try {
      const schemaPath = join(tempRoot, 'schema.prisma');
      const projectRoot = resolve(__dirname, '../../..');
      const sourceSchema = readFileSync(join(projectRoot, 'prisma', 'schema.prisma'), 'utf8');
      const isolatedSchema = sourceSchema.replace(
        /url\s*=\s*(?:"[^"]+"|env\("DATABASE_URL"\))/,
        `url = "${datasourceUrl}"`,
      );
      if (isolatedSchema === sourceSchema) throw new Error('Could not isolate Prisma test database');
      writeFileSync(schemaPath, isolatedSchema);
      // shortcut: skips migration-only FTS tables, add them if this test covers content search.
      const schemaSql = execFileSync(process.execPath, [
        require.resolve('prisma/build/index.js'),
        'migrate',
        'diff',
        '--from-empty',
        '--to-schema-datamodel',
        schemaPath,
        '--script',
      ], { cwd: projectRoot, encoding: 'utf8' });
      const database = new DatabaseSync(databasePath);
      try {
        database.exec(schemaSql);
      } finally {
        database.close();
      }
    } catch (error) {
      rmSync(tempRoot, { recursive: true, force: true });
      throw error;
    }

    const first = new PrismaClient({ datasourceUrl });
    const second = new PrismaClient({ datasourceUrl });
    try {
      await Promise.all([first.$connect(), second.$connect()]);
      await first.learnerProfile.create({ data: { id: 'local-learner', displayName: 'CAS test' } });
      const allocationJson = JSON.stringify([{
        taskId: 'task-1',
        skill: 'READING',
        objective: 'Read',
        minutes: 20,
        priority: 1,
        reason: 'test',
        lesson: { id: 'lesson-1', title: 'Reading', provenance: { sourceId: 'source', sourceTitle: 'Source', rights: 'USER_OWNED', locator: null } },
      }]);
      await first.studyPlan.create({
        data: {
          id: 'plan-1',
          learnerId: 'local-learner',
          startDate: new Date('2026-09-16T00:00:00.000Z'),
          endDate: new Date('2026-09-17T00:00:00.000Z'),
          rationaleJson: 'CAS test',
          allocationJson,
        },
      });

      let arrivals = 0;
      let release!: () => void;
      const bothReadNoSession = new Promise<void>((resolveBarrier) => { release = resolveBarrier; });
      const caller = (client: PrismaClient) => client.$extends({
        query: {
          studySession: {
            async findFirst({ args, query }) {
              const result = await query(args);
              if (args.where?.status === 'ACTIVE' && args.where.metadataJson) {
                arrivals += 1;
                if (arrivals === 2) release();
                await bothReadNoSession;
              }
              return result;
            },
          },
        },
      });

      const results = await Promise.all([
        startPlanTask(caller(first) as never, 'task-1'),
        startPlanTask(caller(second) as never, 'task-1'),
      ]);
      const activeSessions = await first.studySession.findMany({ where: { studyPlanId: 'plan-1', status: 'ACTIVE' } });

      expect(new Set(results.map((result) => result.sessionId)).size).toBe(1);
      expect(activeSessions).toHaveLength(1);
    } finally {
      await Promise.all([first.$disconnect(), second.$disconnect()]);
      rmSync(tempRoot, { recursive: true, force: true });
    }
  }, 30_000);

  it('scopes due vocabulary to the configured learner', async () => {
    let vocabularyWhere: unknown;
    const prisma = {
      exercise: { findMany: async () => [] },
      skillState: { findUnique: async () => null },
      attempt: { findMany: async () => [] },
      errorPattern: { findMany: async () => [] },
      vocabularyItem: { findMany: async ({ where }: { where: unknown }) => { vocabularyWhere = where; return []; } },
    };

    await selectPersonalizedExercises(prisma as never, 'READING');

    expect(vocabularyWhere).toMatchObject({
      learnerId: 'local-learner',
      nextReviewAt: { lte: expect.any(Date) },
    });
  });

  it('considers high-priority exercises beyond the previous 100-candidate cap', async () => {
    const candidates = Array.from({ length: 118 }, (_, index) => ({
      id: `exercise-${index + 1}`,
      skill: 'VOCABULARY',
      difficulty: 5,
      title: `Exercise ${index + 1}`,
      exerciseType: 'mcq',
      tagsJson: '[]',
      promptMarkdown: '',
    }));
    const prisma = {
      exercise: { findMany: async ({ take }: { take?: number }) => take ? candidates.slice(0, take) : candidates },
      skillState: { findUnique: async () => null },
      attempt: { findMany: async ({ where }: { where?: { session?: { mode?: string } } }) => where?.session?.mode === 'DIAGNOSTIC' ? [{ exerciseId: 'exercise-118', isCorrect: false }] : [] },
      errorPattern: { findMany: async () => [] },
      vocabularyItem: { findMany: async () => [] },
    };

    const result = await selectPersonalizedExercises(prisma as never, 'VOCABULARY', 1);

    expect(result[0]?.candidate.id).toBe('exercise-118');
  });

  it('filters fallback candidates before selecting three, including eligible items after 100', async () => {
    const candidate = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      skill: 'LISTENING',
      difficulty: 5,
      title: id,
      exerciseType: 'mcq',
      tagsJson: '[]',
      payloadJson: '{"practiceOnly":true,"metadata":{"media":{"kind":"audio-script","transcript":"valid transcript"}}}',
      answerKeyJson: '{"answer":"yes"}',
      provenanceJson: JSON.stringify({ sourceId: `catalog-${id}` }),
      lesson: null,
      contentSource: { catalogSourceId: `catalog-${id}`, title: `Source ${id}`, rightsStatus: 'LICENSED' },
      ...overrides,
    });
    const candidates = [
      candidate('exercise-001', { payloadJson: '{}' }),
      candidate('exercise-002', { answerKeyJson: '{' }),
      candidate('exercise-003', { answerKeyJson: '{"answer":" "}' }),
      candidate('exercise-004', { provenanceJson: '{}', contentSource: null }),
      candidate('exercise-005', { payloadJson: '{"practiceOnly":true,"metadata":{"media":{"kind":"audio-script","transcript":" "}}}' }),
      candidate('mock-type-reading', { exerciseType: 'MOCK_READING' }),
      candidate('mock-type-listening', { exerciseType: 'MOCK_LISTENING' }),
      candidate('mock-tag', { tagsJson: '["mock"]' }),
      candidate('mock-form', { payloadJson: '{"formId":"ieos-composite-mock-2","practiceOnly":true,"metadata":{"media":{"kind":"audio-script","transcript":"valid transcript"}}}' }),
      ...Array.from({ length: 95 }, (_, index) => candidate(`exercise-${String(index + 6).padStart(3, '0')}`, { payloadJson: '{}' })),
      candidate('exercise-101', { provenanceJson: '{}', contentSource: { catalogSourceId: 'catalog-101', title: 'Unknown source', rightsStatus: 'UNKNOWN' } }),
      candidate('exercise-102', { contentSource: { catalogSourceId: 'catalog-102', title: 'Restricted source', rightsStatus: 'RESTRICTED' } }),
      candidate('exercise-103', { provenanceJson: '{"sourceIds":["catalog-103"]}', contentSource: null }),
    ];
    const fallbackPlan = {
      ...plan,
      diagnosticId: null,
      jobStatus: 'FALLBACK',
      fallbackReason: null,
      jobAttempts: 0,
      allocationJson: JSON.stringify([{ skill: 'LISTENING', minutes: 20, priority: 1, objective: 'Practice', reason: 'fallback' }]),
    };
    let requestedTake: number | undefined;
    const prisma = {
      studyPlan: { findFirst: async () => fallbackPlan },
      studySession: { findMany: async () => [] },
      exercise: { findMany: async ({ take }: { take?: number }) => { requestedTake = take; return candidates.slice(0, take); } },
    };

    const result = await getDailyPlan(prisma as never);

    expect(requestedTake).toBeUndefined();
    expect(result.tasks[0]?.exercises?.map((exercise) => exercise.id)).toEqual(['exercise-101', 'exercise-102', 'exercise-103']);
  });

  it('leaves fallback task resources empty when every candidate is Practice-ineligible', async () => {
    const fallbackPlan = {
      ...plan,
      diagnosticId: null,
      jobStatus: 'FALLBACK',
      allocationJson: JSON.stringify([{ skill: 'LISTENING', minutes: 20, priority: 1, objective: 'Practice', reason: 'fallback' }]),
    };
    const prisma = {
      studyPlan: { findFirst: async () => fallbackPlan },
      studySession: { findMany: async () => [] },
      exercise: { findMany: async () => [{
        id: 'mock-listening', skill: 'LISTENING', difficulty: 5, title: 'Mock section', exerciseType: 'MOCK_LISTENING',
        tagsJson: '[]', payloadJson: '{"practiceOnly":true,"metadata":{"media":{"kind":"audio-script","transcript":"valid transcript"}}}',
        answerKeyJson: '{"answer":"yes"}', provenanceJson: '{"sourceId":"catalog-mock"}', lesson: null,
        contentSource: { catalogSourceId: 'catalog-mock', title: 'Mock source', rightsStatus: 'OPEN_LICENSE' },
      }] },
    };

    const result = await getDailyPlan(prisma as never);

    expect(result.tasks[0]?.exercises).toBeUndefined();
    expect(result.tasks[0]?.lesson).toBeUndefined();
  });

  it('prefers rich uncompleted band-matched lessons over thin completed stubs', async () => {
    const richBody = 'A'.repeat(700);
    const makeExercise = (id: string, lessonId: string, bodyMarkdown: string, difficulty: number, stage?: number) => ({
      id,
      skill: 'READING',
      difficulty,
      title: `Exercise ${id}`,
      exerciseType: 'mcq',
      tagsJson: '[]',
      payloadJson: '{"practiceOnly":true}',
      answerKeyJson: '{"answer":"A"}',
      provenanceJson: JSON.stringify({ sourceId: `src-${lessonId}` }),
      lesson: {
        id: lessonId,
        title: `Lesson ${lessonId}`,
        bodyMarkdown,
        provenanceJson: stage ? JSON.stringify({ roadmap: { stage } }) : '{}',
      },
      contentSource: { catalogSourceId: `src-${lessonId}`, title: `Source ${lessonId}`, rightsStatus: 'LICENSED' },
    });
    const prisma = {
      studyPlan: {
        findFirst: async () => ({
          ...plan,
          diagnosticId: null,
          jobStatus: null,
          allocationJson: JSON.stringify([{ skill: 'READING', minutes: 20, priority: 1, objective: 'Read', reason: 'gap' }]),
        }),
      },
      skillState: { findMany: async () => [{ skill: 'READING', estimatedBand: 6.0 }] },
      studySession: {
        findMany: async ({ where }: { where?: { mode?: string } }) =>
          where?.mode === 'LEARN' ? [{ metadataJson: JSON.stringify({ kind: 'lesson-roadmap', lessonId: 'aaa-thin-done' }) }] : [],
      },
      attempt: { findMany: async () => [] },
      exercise: {
        findMany: async () => [
          makeExercise('ex-1', 'aaa-thin-done', 'Short body', 5, 1),
          makeExercise('ex-2', 'bbb-rich-s2', richBody, 6, 2),
          makeExercise('ex-3', 'bbb-rich-s2', richBody, 6, 2),
        ],
      },
    };

    const result = await getDailyPlan(prisma as never);
    expect(result.tasks[0]?.lesson?.id).toBe('bbb-rich-s2');
    expect(result.tasks[0]?.exercises?.map((e) => e.id)).toEqual(['ex-2', 'ex-3', 'ex-1']);
  });

  it('computes deterministic dailyBrief with weakestSkill, dueVocabCount, and activeErrorsCount', async () => {
    const prisma = {
      studyPlan: {
        findFirst: async () => ({
          ...plan,
          diagnosticId: null,
          jobStatus: null,
          allocationJson: JSON.stringify([
            { taskId: 'task-1', skill: 'READING', minutes: 20, priority: 1, objective: 'Skimming', reason: 'gap', taskStatus: 'PENDING' },
          ]),
        }),
      },
      skillState: {
        findMany: async () => [
          { skill: 'READING', estimatedBand: 6.0, targetBand: 7.0 },
          { skill: 'SPEAKING', estimatedBand: 5.0, targetBand: 7.0 },
        ],
      },
      vocabularyItem: { count: async () => 4 },
      errorPattern: { count: async () => 2 },
      studySession: { findMany: async () => [] },
    };

    const result = await getDailyPlan(prisma as never);
    expect(result.dailyBrief).toEqual({
      headline: 'Ưu tiên READING: Skimming',
      weakestSkill: 'SPEAKING',
      dueVocabCount: 4,
      activeErrorsCount: 2,
      actionSteps: [
        'Nhiệm vụ chính (READING): Skimming',
        'Ôn 4 từ vựng đến hạn (SRS).',
        'Xem lại 2 lỗi đang hoạt động trong Error Notebook.',
      ],
    });
  });
});
