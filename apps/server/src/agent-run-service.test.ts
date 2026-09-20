import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { getAgentRunAggregates, getAgentRunDetail, listAgentRuns } from './agent-run-service';

function prismaFixture(agentRun: Record<string, ReturnType<typeof vi.fn>>): PrismaClient {
  return { agentRun } as unknown as PrismaClient;
}

const baseRun = {
  id: 'run-row-1',
  runId: 'run-1',
  sessionId: 'session-1',
  agentRole: 'Tutor',
  provider: 'MOCK',
  model: 'mock-tutor',
  promptVersion: 'tutor-v1',
  status: 'FAILED' as const,
  inputSummary: 'Tutor chat, 2 messages',
  outputSummary: '',
  inputTokens: null,
  outputTokens: null,
  latencyMs: 42,
  errorMessage: 'provider unavailable',
  traceJson: '{}',
  createdAt: new Date('2026-09-19T00:00:00.000Z'),
};

describe('agent run read service', () => {
  it('lists failed runs with exact filters, pagination, and safe summaries', async () => {
    const findMany = vi.fn().mockResolvedValue([{
      ...baseRun,
      inputSummary: 'Learner transcript: keep this private',
      outputSummary: 'apiKey=sk-secret-value',
      errorMessage: 'Bearer sk-secret-value',
    }]);
    const count = vi.fn().mockResolvedValue(1);
    const prisma = prismaFixture({ findMany, count });

    const result = await listAgentRuns(prisma, 'learner-1', {
      page: 2,
      pageSize: 5,
      agentRole: 'Tutor',
      status: 'FAILED',
      provider: 'MOCK',
      model: 'mock-tutor',
      sessionId: 'session-1',
    });

    expect(result).toMatchObject({ page: 2, pageSize: 5, total: 1, totalPages: 1 });
    expect(result.items[0]).toMatchObject({
      id: 'run-row-1',
      status: 'FAILED',
      inputSummary: '[redacted transcript]',
      outputSummary: '[redacted output summary]',
      errorMessage: 'Bearer [redacted]',
    });
    expect(JSON.stringify(result)).not.toContain('keep this private');
    expect(JSON.stringify(result)).not.toContain('sk-secret-value');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'learner-1', agentRole: 'Tutor', status: 'FAILED', provider: 'MOCK', model: 'mock-tutor', sessionId: 'session-1' },
      skip: 5,
      take: 5,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }));
  });

  it('returns detail flags without exposing raw trace data', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      ...baseRun,
      status: 'FALLBACK',
      inputSummary: 'Speaking transcript, 4 words',
      outputSummary: 'Deterministic fallback plan',
      traceJson: JSON.stringify({ attempt: 2, fallback: true, schemaFailure: true, transcript: 'private' }),
      errorMessage: 'schema validation failed: apiKey=sk-secret-value',
    });
    const prisma = prismaFixture({ findFirst });

    const result = await getAgentRunDetail(prisma, 'learner-1', 'run-row-1');

    expect(result).toMatchObject({
      status: 'FALLBACK',
      inputSummary: 'Speaking transcript, 4 words',
      outputSummary: 'Deterministic fallback plan',
      errorMessage: 'schema validation failed: apiKey=[redacted]',
      flags: { attempt: 2, retried: true, fallback: true, schemaFailure: true },
    });
    expect(JSON.stringify(result)).not.toContain('private');
    expect(JSON.stringify(result)).not.toContain('sk-secret-value');
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'run-row-1', learnerId: 'learner-1' } }));
  });

  it('aggregates latency, retry, fallback, and schema-failure signals', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { status: 'SUCCESS', latencyMs: 10, errorMessage: null, traceJson: '{}' },
      { status: 'RETRIED', latencyMs: 20, errorMessage: null, traceJson: '{"attempt":2}' },
      { status: 'FALLBACK', latencyMs: 30, errorMessage: null, traceJson: '{"fallback":true}' },
      { status: 'FAILED', latencyMs: 40, errorMessage: null, traceJson: '{"schemaValidated":false}' },
    ]);
    const prisma = prismaFixture({ findMany });

    await expect(getAgentRunAggregates(prisma, 'learner-1', { provider: 'MOCK' })).resolves.toEqual({
      total: 4,
      byStatus: { SUCCESS: 1, FAILED: 1, RETRIED: 1, FALLBACK: 1 },
      latency: { count: 4, minMs: 10, averageMs: 25, p50Ms: 20, p95Ms: 40, maxMs: 40 },
      retries: { count: 1, rate: 0.25 },
      fallbacks: { count: 1, rate: 0.25 },
      schemaFailures: { count: 1, rate: 0.25 },
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { learnerId: 'learner-1', provider: 'MOCK' },
      select: { status: true, latencyMs: true, errorMessage: true, traceJson: true },
    }));
  });

  it('does not expose unknown errors that may contain raw transcript text', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      ...baseRun,
      errorMessage: 'provider failed with learner answer: this private transcript must not escape',
    });
    const prisma = prismaFixture({ findFirst });

    const result = await getAgentRunDetail(prisma, 'learner-1', 'run-row-1');

    expect(result?.errorMessage).toBe('[redacted error]');
    expect(JSON.stringify(result)).not.toContain('this private transcript must not escape');
  });
});
