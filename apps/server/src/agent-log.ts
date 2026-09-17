import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { logger } from './logger';

type AgentRunInput = {
  runId: string;
  learnerId: string;
  sessionId?: string;
  agentRole: string;
  provider: string;
  model: string;
  promptVersion: string;
  status: 'SUCCESS' | 'FAILED' | 'RETRIED' | 'FALLBACK';
  inputSummary: string;
  outputSummary: string;
  latencyMs: number;
  errorMessage?: string;
  trace?: Record<string, unknown>;
};

export async function recordAgentRun(prisma: PrismaClient, input: AgentRunInput): Promise<void> {
  const traceJson = JSON.stringify(input.trace ?? {});
  await prisma.agentRun.create({
    data: {
      runId: input.runId,
      learnerId: input.learnerId,
      sessionId: input.sessionId,
      agentRole: input.agentRole,
      provider: input.provider,
      model: input.model,
      promptVersion: input.promptVersion,
      status: input.status,
      inputSummary: input.inputSummary.slice(0, 500),
      outputSummary: input.outputSummary.slice(0, 1000),
      latencyMs: input.latencyMs,
      errorMessage: input.errorMessage?.slice(0, 500),
      traceJson,
    },
  });
  try {
    const logPath = path.resolve(__dirname, '../../../logs/agent-runs.jsonl');
    await mkdir(path.dirname(logPath), { recursive: true });
    await appendFile(logPath, `${JSON.stringify({ ...input, trace: input.trace ?? {} })}\n`, 'utf8');
  } catch (error) {
    logger.warn({ err: error }, 'Could not append agent JSONL log');
  }
}
