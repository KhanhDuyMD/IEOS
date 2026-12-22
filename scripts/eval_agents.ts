import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { analyzeSpeakingFluency } from '@ielts/core';
import { tutorReplySchema } from '@ielts/shared';
import { buildRemediationPlan } from '../apps/server/src/remediation-agent-service';
import { expandIeltsConcepts } from '../apps/server/src/retrieval-service';
import { answerTutorChat } from '../apps/server/src/tutor-service';

type EvalCheckResult = {
  name: string;
  passed: boolean;
  details: Record<string, unknown>;
  error?: string;
};

async function runCheck(
  name: string,
  fn: () => Promise<Record<string, unknown>> | Record<string, unknown>,
): Promise<EvalCheckResult> {
  try {
    const details = await fn();
    return { name, passed: true, details };
  } catch (error) {
    return {
      name,
      passed: false,
      details: {},
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main() {
  const isLive = process.argv.includes('--live');
  const rootDir = path.resolve(__dirname, '..');
  const sourceDbPath = path.join(rootDir, 'data', 'ielts.db');
  if (!fs.existsSync(sourceDbPath)) {
    throw new Error(`Source SQLite database not found at ${sourceDbPath}`);
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ieos-eval-'));
  const tempDbPath = path.join(tempDir, 'ielts.eval.db');
  fs.copyFileSync(sourceDbPath, tempDbPath);

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: `file:${tempDbPath.replace(/\\/g, '/')}`,
      },
    },
  });

  const results: EvalCheckResult[] = [];

  try {
    results.push(
      await runCheck('analyzeSpeakingFluency', () => {
        const transcript =
          'Well um I think that uh public transport is like very important because you know it reduces traffic and um helps the environment.';
        const segments = [
          { start: 0.0, end: 2.0, text: 'Well um I think that' },
          { start: 3.5, end: 6.0, text: 'uh public transport is like' },
          { start: 7.4, end: 10.0, text: 'very important because you know' },
          { start: 11.5, end: 15.0, text: 'it reduces traffic and um helps the environment.' },
        ];
        const metrics = analyzeSpeakingFluency(transcript, segments);
        assert.ok(metrics.wordsPerMinute > 0, `Expected WPM > 0, got ${metrics.wordsPerMinute}`);
        assert.ok(metrics.pauseCount >= 3, `Expected pauseCount >= 3, got ${metrics.pauseCount}`);
        assert.ok(metrics.longestPauseSeconds >= 1.2, `Expected longestPauseSeconds >= 1.2, got ${metrics.longestPauseSeconds}`);
        assert.ok(metrics.fillerCount >= 4, `Expected fillerCount >= 4, got ${metrics.fillerCount}`);
        assert.ok(metrics.fluencySignals.length > 0, 'Expected non-empty fluencySignals');
        return {
          wordCount: metrics.wordCount,
          wordsPerMinute: metrics.wordsPerMinute,
          pauseCount: metrics.pauseCount,
          longestPauseSeconds: metrics.longestPauseSeconds,
          fillerCount: metrics.fillerCount,
          fluencySignalsCount: metrics.fluencySignals.length,
        };
      }),
    );

    results.push(
      await runCheck('expandIeltsConcepts', () => {
        const q1 = expandIeltsConcepts('lỗi lặp từ và đảo ngữ trong writing');
        const q2 = expandIeltsConcepts('nghe bản đồ hay bị bẫy');
        const combined1 = q1.join(' ').toLowerCase();
        const combined2 = q2.join(' ').toLowerCase();
        assert.ok(combined1.includes('lexical cohesion'), `Expected lexical cohesion in "${combined1}"`);
        assert.ok(combined1.includes('inversion'), `Expected inversion in "${combined1}"`);
        assert.ok(combined2.includes('map diagram'), `Expected map diagram in "${combined2}"`);
        assert.ok(combined2.includes('distractor'), `Expected distractor in "${combined2}"`);
        return {
          query1Concepts: q1,
          query2Concepts: q2,
        };
      }),
    );

    results.push(
      await runCheck('buildRemediationPlan', async () => {
        if (!isLive) {
          await prisma.modelProfile.updateMany({
            where: { isActive: true },
            data: { isActive: false },
          });
        }
        const plan = await buildRemediationPlan(prisma, {
          source: 'RECENT',
          maxLessons: 3,
        });
        assert.ok(typeof plan.diagnosis === 'string' && plan.diagnosis.trim().length > 0, 'Expected non-empty diagnosis');
        assert.ok(Array.isArray(plan.actionSteps) && plan.actionSteps.length >= 2, 'Expected >= 2 actionSteps');
        assert.ok(Array.isArray(plan.recommendedLessons) && plan.recommendedLessons.length >= 1, 'Expected >= 1 recommendedLesson');
        const loggedRun = await prisma.agentRun.findFirst({
          where: { agentRole: 'RemediationCoach' },
          orderBy: { createdAt: 'desc' },
        });
        assert.ok(loggedRun, 'Expected AgentRun row for RemediationCoach on temp DB');
        return {
          mode: plan.provider.mode,
          recommendedLessonCount: plan.recommendedLessons.length,
          actionStepCount: plan.actionSteps.length,
          agentRunStatus: loggedRun.status,
        };
      }),
    );

    results.push(
      await runCheck('answerTutorChat', async () => {
        if (!isLive) {
          await prisma.modelProfile.updateMany({
            where: { isActive: true },
            data: { isActive: false },
          });
        }
        const reply = await answerTutorChat(prisma, {
          skill: 'WRITING',
          messages: [
            {
              role: 'user',
              content: 'Làm sao tránh lặp từ và dùng đảo ngữ trong Writing Task 2?',
            },
          ],
        });
        const validated = tutorReplySchema.parse(reply);
        assert.ok(validated.reply.trim().length > 0, 'Expected non-empty tutor reply');
        return {
          live: isLive,
          grounded: validated.grounded,
          citationCount: validated.citations.length,
          replyLength: validated.reply.length,
        };
      }),
    );
  } finally {
    await prisma.$disconnect();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  const allPassed = results.every((result) => result.passed);
  const report = {
    mode: isLive ? 'LIVE' : 'MOCK',
    passed: allPassed,
    total: results.length,
    passedCount: results.filter((result) => result.passed).length,
    checks: results,
  };

  console.log(JSON.stringify(report, null, 2));
  if (!allPassed) {
    process.exitCode = 1;
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
