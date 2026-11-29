import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  recordAgentRun: vi.fn(),
  structured: vi.fn(),
}));

vi.mock('@ielts/ai-core', () => ({
  createProvider: vi.fn(() => ({ type: 'MOCK', model: 'deferred-test', structured: mocks.structured })),
}));
vi.mock('./agent-log', () => ({ recordAgentRun: mocks.recordAgentRun }));

import { enqueueDiagnosticStudyPlan, resumeDiagnosticStudyPlanJobs } from './tutor-service';
import { resetLearningProgressData } from './repositories';

function createTempDatabase(prefix: string) {
  const tempRoot = mkdtempSync(join(tmpdir(), prefix));
  const databasePath = join(tempRoot, 'reset.db');
  const datasourceUrl = pathToFileURL(databasePath).href.replace(/^file:\/\/\/(?=[A-Za-z]:\/)/, 'file:');
  const schemaPath = join(tempRoot, 'schema.prisma');
  const projectRoot = resolve(__dirname, '../../..');
  const sourceSchema = readFileSync(join(projectRoot, 'prisma', 'schema.prisma'), 'utf8');
  const isolatedSchema = sourceSchema.replace(
    /url\s*=\s*(?:"[^"]+"|env\("DATABASE_URL"\))/,
    `url = "${datasourceUrl}"`,
  );
  if (isolatedSchema === sourceSchema) throw new Error('Could not isolate Prisma test database');
  writeFileSync(schemaPath, isolatedSchema);
  try {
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
  return { tempRoot, datasourceUrl };
}

describe('Tutor job reset SQLite integration', () => {
  it.each(['resolve', 'reject'] as const)('keeps reset progress when in-flight Tutor provider %s', async (outcome) => {
    const { tempRoot, datasourceUrl } = createTempDatabase('ieos-tutor-reset-');

    const worker = new PrismaClient({ datasourceUrl });
    const reset = new PrismaClient({ datasourceUrl });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    try {
      process.on('unhandledRejection', onUnhandled);
      await Promise.all([worker.$connect(), reset.$connect()]);
      await worker.learnerProfile.create({ data: { id: 'local-learner', displayName: 'Reset integration' } });
      const state = await worker.skillState.create({ data: { learnerId: 'local-learner', skill: 'WRITING' } });
      await worker.studySession.create({
        data: {
          id: 'diagnostic-session',
          learnerId: 'local-learner',
          skill: 'WRITING',
          mode: 'DIAGNOSTIC',
          goal: 'Synthetic reset race',
          status: 'COMPLETED',
          completedAt: new Date(),
          metadataJson: JSON.stringify({ diagnosticId: 'diagnostic-reset' }),
        },
      });

      let finishWorker!: () => void;
      const workerSettled = new Promise<void>((resolveWorker) => { finishWorker = resolveWorker; });
      const workerDb = worker.$extends({
        query: {
          studyPlan: {
            async updateMany({ args, query }) {
              const result = await query(args);
              if (args.where?.id && args.data.jobStatus === 'FAILED') finishWorker();
              return result;
            },
          },
        },
      });
      let resolveProvider!: (value: unknown) => void;
      let rejectProvider!: (error: Error) => void;
      mocks.structured.mockReset().mockReturnValue(new Promise((resolveProviderResult, rejectProviderResult) => {
        resolveProvider = resolveProviderResult;
        rejectProvider = rejectProviderResult;
      }));
      mocks.recordAgentRun.mockReset().mockResolvedValue(undefined);
      await enqueueDiagnosticStudyPlan(workerDb as never, 'diagnostic-reset');
      await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
      await expect(reset.studyPlan.findFirst({ where: { diagnosticId: 'diagnostic-reset' } })).resolves.toMatchObject({ status: 'ACTIVE', jobStatus: 'RUNNING' });

      await expect(reset.$transaction(resetLearningProgressData)).resolves.toMatchObject({ plans: 1, sessions: 1, skills: 1 });
      await reset.skillState.update({ where: { id: state.id }, data: { estimatedBand: 6.5, confidence: 0.7, evidenceCount: 1 } });
      await reset.skillAssessmentHistory.create({
        data: { learnerId: 'local-learner', skillStateId: state.id, skill: 'WRITING', band: 6.5, confidence: 0.7, evidenceCount: 1, source: 'after-reset-test' },
      });
      if (outcome === 'resolve') {
        resolveProvider({ allocations: [{ skill: 'WRITING', minutes: 50, objective: 'Practice', reason: 'Practice', lessonId: null, exerciseIds: [] }] });
      } else {
        rejectProvider(new Error('synthetic provider failure'));
      }
      await workerSettled;
      await new Promise<void>((resolveTick) => setTimeout(resolveTick, 0));

      expect(unhandled).toEqual([]);
      expect(await reset.studyPlan.count({ where: { id: 'diagnostic-reset' } })).toBe(0);
      expect(await reset.studyPlan.count({ where: { diagnosticId: 'diagnostic-reset' } })).toBe(0);
      await expect(reset.skillState.findUniqueOrThrow({ where: { id: state.id } })).resolves.toMatchObject({ estimatedBand: 6.5, confidence: 0.7, evidenceCount: 1 });
      expect(await reset.skillAssessmentHistory.count({ where: { source: 'after-reset-test' } })).toBe(1);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      await Promise.all([worker.$disconnect(), reset.$disconnect()]);
      rmSync(tempRoot, { recursive: true, force: true });
    }
  }, 30_000);

  it('recovers an interrupted job before competing enqueue and runs one worker claim and provider call', async () => {
    const { tempRoot, datasourceUrl } = createTempDatabase('ieos-tutor-recovery-');
    const recoveryClient = new PrismaClient({ datasourceUrl });
    const requestClient = new PrismaClient({ datasourceUrl });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    try {
      process.on('unhandledRejection', onUnhandled);
      await Promise.all([recoveryClient.$connect(), requestClient.$connect()]);
      const now = new Date();
      await recoveryClient.learnerProfile.create({ data: { id: 'local-learner', displayName: 'Recovery integration' } });
      await recoveryClient.skillState.create({ data: { learnerId: 'local-learner', skill: 'WRITING', estimatedBand: 5.5, targetBand: 7, confidence: 0.5 } });
      await recoveryClient.contentSource.create({
        data: { id: 'source-recovery', catalogSourceId: 'catalog-recovery', title: 'Recovery source', sourceKind: 'derived', rightsStatus: 'OPEN_LICENSE' },
      });
      await recoveryClient.exercise.createMany({
        data: ['recovery-ex-1', 'recovery-ex-2'].map((id) => ({
          id,
          skill: 'WRITING',
          exerciseType: 'TASK_2',
          title: id,
          promptMarkdown: 'Discuss.',
          source: 'USER_IMPORTED',
          contentSourceId: 'source-recovery',
          provenanceJson: '{"locators":["unit 1"]}',
        })),
      });
      await recoveryClient.studySession.create({
        data: {
          id: 'diagnostic-recovery-session',
          learnerId: 'local-learner',
          skill: 'WRITING',
          mode: 'DIAGNOSTIC',
          goal: 'Interrupted Tutor recovery',
          status: 'COMPLETED',
          completedAt: now,
          metadataJson: JSON.stringify({ diagnosticId: 'diagnostic-recovery' }),
        },
      });
      await recoveryClient.studyPlan.create({
        data: {
          id: 'interrupted-plan',
          learnerId: 'local-learner',
          status: 'ACTIVE',
          jobStatus: 'RUNNING',
          jobAttempts: 1,
          diagnosticId: 'diagnostic-recovery',
          fallbackReason: null,
          jobUpdatedAt: now,
          startDate: now,
          endDate: new Date(now.getTime() + 86_400_000),
          rationaleJson: 'Interrupted Tutor plan',
          allocationJson: '[]',
        },
      });

      let claimSuccesses = 0;
      const trackClaims = (client: PrismaClient) => client.$extends({
        query: {
          studyPlan: {
            async updateMany({ args, query }) {
              const result = await query(args);
              if (args.data.jobStatus === 'RUNNING' && result.count === 1) claimSuccesses += 1;
              return result;
            },
          },
        },
      });
      const trackedRecovery = trackClaims(recoveryClient);
      const trackedRequest = trackClaims(requestClient);

      let resolveProvider!: (value: unknown) => void;
      mocks.structured.mockReset().mockReturnValue(new Promise((resolveProviderResult) => {
        resolveProvider = resolveProviderResult;
      }));
      mocks.recordAgentRun.mockReset().mockResolvedValue(undefined);

      await resumeDiagnosticStudyPlanJobs(trackedRecovery as never);
      await expect(requestClient.studyPlan.findUniqueOrThrow({ where: { id: 'interrupted-plan' } })).resolves.toMatchObject({
        status: 'ACTIVE',
        jobStatus: 'RUNNING',
        jobAttempts: 2,
      });

      const competing = await enqueueDiagnosticStudyPlan(trackedRequest as never, 'diagnostic-recovery');
      expect(competing).toMatchObject({
        id: 'interrupted-plan',
        status: 'ACTIVE',
        jobStatus: 'RUNNING',
        jobAttempts: 2,
      });
      await vi.waitFor(() => expect(mocks.structured).toHaveBeenCalledOnce());
      expect(claimSuccesses).toBe(1);

      resolveProvider({
        allocations: [{ skill: 'WRITING', minutes: 50, objective: 'Recovered objective', reason: 'Recovered reason', lessonId: null, exerciseIds: ['recovery-ex-1', 'recovery-ex-2'] }],
      });
      await vi.waitFor(async () => {
        const persisted = await requestClient.studyPlan.findUniqueOrThrow({ where: { id: 'interrupted-plan' } });
        expect(persisted.jobStatus).toBe('TUTOR');
      });

      expect(unhandled).toEqual([]);
      expect(claimSuccesses).toBe(1);
      expect(mocks.structured).toHaveBeenCalledOnce();
      const plans = await requestClient.studyPlan.findMany({ where: { diagnosticId: 'diagnostic-recovery' } });
      expect(plans).toHaveLength(1);
      expect(plans[0]).toMatchObject({ id: 'interrupted-plan', status: 'ACTIVE', jobStatus: 'TUTOR', jobAttempts: 2 });
      expect(JSON.parse(plans[0]!.allocationJson)).toEqual([
        expect.objectContaining({ skill: 'WRITING', minutes: 50, objective: 'Recovered objective', planMode: 'TUTOR' }),
      ]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      await Promise.all([recoveryClient.$disconnect(), requestClient.$disconnect()]);
      rmSync(tempRoot, { recursive: true, force: true });
    }
  }, 30_000);
});
