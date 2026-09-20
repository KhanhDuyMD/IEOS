import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';

const agentRunStatuses = ['SUCCESS', 'FAILED', 'RETRIED', 'FALLBACK'] as const;

export const agentRunStatusSchema = z.enum(agentRunStatuses);
export type AgentRunStatus = z.infer<typeof agentRunStatusSchema>;

const learnerIdSchema = z.string().trim().min(1).max(120);
const filterTextSchema = z.string().trim().min(1).max(200);

export const agentRunFilterSchema = z.object({
  agentRole: filterTextSchema.optional(),
  status: agentRunStatusSchema.optional(),
  provider: filterTextSchema.optional(),
  model: filterTextSchema.optional(),
  sessionId: filterTextSchema.optional(),
}).strict();

export const agentRunListQuerySchema = agentRunFilterSchema.extend({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type AgentRunFilters = z.input<typeof agentRunFilterSchema>;
export type AgentRunListQuery = z.input<typeof agentRunListQuerySchema>;

const agentRunSelect = {
  id: true,
  runId: true,
  sessionId: true,
  agentRole: true,
  provider: true,
  model: true,
  promptVersion: true,
  status: true,
  inputSummary: true,
  outputSummary: true,
  inputTokens: true,
  outputTokens: true,
  latencyMs: true,
  errorMessage: true,
  traceJson: true,
  createdAt: true,
} as const;

type AgentRunRow = Prisma.AgentRunGetPayload<{ select: typeof agentRunSelect }>;

export type AgentRunFlags = {
  attempt: number | null;
  retried: boolean;
  fallback: boolean;
  schemaValidated: boolean | null;
  schemaFailure: boolean;
};

export type AgentRunSummary = {
  id: string;
  runId: string;
  sessionId: string | null;
  agentRole: string;
  provider: string;
  model: string;
  promptVersion: string;
  status: AgentRunStatus;
  inputSummary: string;
  outputSummary: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  errorMessage: string | null;
  flags: AgentRunFlags;
  createdAt: string;
};

export type AgentRunPage = {
  items: AgentRunSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type AgentRunMetric = {
  count: number;
  rate: number;
};

export type AgentRunAggregates = {
  total: number;
  byStatus: Record<AgentRunStatus, number>;
  latency: {
    count: number;
    minMs: number | null;
    averageMs: number | null;
    p50Ms: number | null;
    p95Ms: number | null;
    maxMs: number | null;
  };
  retries: AgentRunMetric;
  fallbacks: AgentRunMetric;
  schemaFailures: AgentRunMetric;
};

function buildWhere(learnerId: string, filters: z.output<typeof agentRunFilterSchema>): Prisma.AgentRunWhereInput {
  return {
    learnerId,
    ...(filters.agentRole ? { agentRole: filters.agentRole } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.provider ? { provider: filters.provider } : {}),
    ...(filters.model ? { model: filters.model } : {}),
    ...(filters.sessionId ? { sessionId: filters.sessionId } : {}),
  };
}

function parseTrace(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function isTrue(trace: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.some((key) => trace[key] === true);
}

function runFlags(row: Pick<AgentRunRow, 'status' | 'errorMessage' | 'traceJson'>): AgentRunFlags {
  const trace = parseTrace(row.traceJson);
  const attempt = typeof trace.attempt === 'number' && Number.isInteger(trace.attempt) && trace.attempt > 0
    ? trace.attempt
    : null;
  const schemaFailure = isTrue(trace, 'schemaFailure', 'schemaValidationFailed')
    || trace.schemaValidated === false
    || trace.failureKind === 'schema'
    || /schema\s+validation|invalid\s+json|structured\s+output|zod(?:error)?/i.test(row.errorMessage ?? '');
  return {
    attempt,
    retried: row.status === 'RETRIED' || isTrue(trace, 'retry', 'retried') || (attempt !== null && attempt > 1),
    fallback: row.status === 'FALLBACK'
      || isTrue(trace, 'fallback', 'fallbackUsed')
      || trace.mode === 'FALLBACK'
      || trace.planMode === 'DETERMINISTIC_FALLBACK',
    schemaValidated: typeof trace.schemaValidated === 'boolean' ? trace.schemaValidated : null,
    schemaFailure,
  };
}

function redactSecrets(value: string): string {
  return value
    .replace(/((?:["']?(?:api[_-]?key|authorization|bearer|token|secret|password)["']?)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^,\s}]+)/gi, '$1[redacted]')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk|rk|pk|xai)-[A-Za-z0-9_-]{8,}\b|\bgsk_[A-Za-z0-9_-]{8,}\b|\bAIza[A-Za-z0-9_-]{20,}\b/gi, '[redacted-key]');
}

const safeSummaryPatterns = [
  /^Task 2 response, \d+ words$/i,
  /^Speaking transcript, \d+ words$/i,
  /^[A-Za-z][\w -]* tutor chat, \d+ messages$/i,
  /^Tutor reply \d+ chars$/i,
  /^Diagnostic [A-Za-z0-9._-]+$/i,
  /^\d+ daily allocations$/i,
  /^Deterministic fallback plan$/i,
  /^\d+ findings retained$/i,
  /^Band \d+(?:\.\d+)?; confidence (?:0|1|0?\.\d+)$/i,
  /^Generated targeted rewrite feedback$/i,
  /^Assessment and canonical errors$/i,
  /^Validated examiner result and error findings$/i,
];

const safeErrorPatterns = [
  /^Bearer \[redacted\]$/i,
  /^(?:provider unavailable|provider failed|writing assessment failed)$/i,
  /^speaking assessment (?:provider failed|schema validation failed)$/i,
  /^unknown (?:provider|retrieval) error$/i,
  /^schema validation failed(?::\s*(?:api[_-]?key|authorization|bearer|token|secret|password)\s*=\s*\[redacted\])?$/i,
];

function safeSummary(value: string, kind: 'input' | 'output'): string {
  const text = value.trim();
  if (!text) return '';
  if (/^\s*(?:["']?(?:learner\s+)?transcript["']?)\s*:/i.test(text)) return '[redacted transcript]';
  if (/(?:["']?(?:prompt|response|message(?:s)?|content)["']?)\s*:/i.test(text)) return '[redacted content]';
  const redacted = redactSecrets(text);
  if (safeSummaryPatterns.some((pattern) => pattern.test(redacted))) return redacted;
  return '[redacted ' + kind + ' summary]';
}

function safeError(value: string | null): string | null {
  if (!value) return null;
  const redacted = redactSecrets(value.trim());
  if (/(?:["']?(?:learner\s+)?(?:transcript|prompt|response|message(?:s)?|content)["']?)\s*:/i.test(redacted)) return '[redacted error context]';
  return safeErrorPatterns.some((pattern) => pattern.test(redacted)) ? redacted.slice(0, 300) : '[redacted error]';
}

function toSummary(row: AgentRunRow): AgentRunSummary {
  return {
    id: row.id,
    runId: row.runId,
    sessionId: row.sessionId,
    agentRole: row.agentRole,
    provider: row.provider,
    model: row.model,
    promptVersion: row.promptVersion,
    status: row.status,
    inputSummary: safeSummary(row.inputSummary, 'input'),
    outputSummary: safeSummary(row.outputSummary, 'output'),
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    latencyMs: row.latencyMs,
    errorMessage: safeError(row.errorMessage),
    flags: runFlags(row),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAgentRuns(prisma: PrismaClient, learnerId: string, input: AgentRunListQuery = {}): Promise<AgentRunPage> {
  const scopedLearnerId = learnerIdSchema.parse(learnerId);
  const query = agentRunListQuerySchema.parse(input);
  const where = buildWhere(scopedLearnerId, query);
  const [rows, total] = await Promise.all([
    prisma.agentRun.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: agentRunSelect,
    }),
    prisma.agentRun.count({ where }),
  ]);
  return {
    items: rows.map(toSummary),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.ceil(total / query.pageSize),
  };
}

export async function getAgentRunDetail(prisma: PrismaClient, learnerId: string, id: string): Promise<AgentRunSummary | null> {
  const scopedLearnerId = learnerIdSchema.parse(learnerId);
  const runId = z.string().trim().min(1).max(200).parse(id);
  const row = await prisma.agentRun.findFirst({ where: { id: runId, learnerId: scopedLearnerId }, select: agentRunSelect });
  return row ? toSummary(row) : null;
}

function percentile(sorted: number[], rank: number): number | null {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * rank) - 1))] ?? null;
}

function metric(count: number, total: number): AgentRunMetric {
  return { count, rate: total ? count / total : 0 };
}

export async function getAgentRunAggregates(
  prisma: PrismaClient,
  learnerId: string,
  input: AgentRunFilters = {},
): Promise<AgentRunAggregates> {
  const scopedLearnerId = learnerIdSchema.parse(learnerId);
  const filters = agentRunFilterSchema.parse(input);
  const rows = await prisma.agentRun.findMany({
    where: buildWhere(scopedLearnerId, filters),
    select: { status: true, latencyMs: true, errorMessage: true, traceJson: true },
  });
  const byStatus: Record<AgentRunStatus, number> = {
    SUCCESS: 0,
    FAILED: 0,
    RETRIED: 0,
    FALLBACK: 0,
  };
  const latencies = rows.map((row) => Math.max(0, row.latencyMs)).sort((left, right) => left - right);
  let retryCount = 0;
  let fallbackCount = 0;
  let schemaFailureCount = 0;
  for (const row of rows) {
    byStatus[row.status] += 1;
    const flags = runFlags(row);
    if (flags.retried) retryCount += 1;
    if (flags.fallback) fallbackCount += 1;
    if (flags.schemaFailure) schemaFailureCount += 1;
  }
  const total = rows.length;
  const latencyTotal = latencies.reduce((sum, value) => sum + value, 0);
  return {
    total,
    byStatus,
    latency: {
      count: latencies.length,
      minMs: latencies[0] ?? null,
      averageMs: latencies.length ? Math.round(latencyTotal / latencies.length) : null,
      p50Ms: percentile(latencies, 0.5),
      p95Ms: percentile(latencies, 0.95),
      maxMs: latencies.at(-1) ?? null,
    },
    retries: metric(retryCount, total),
    fallbacks: metric(fallbackCount, total),
    schemaFailures: metric(schemaFailureCount, total),
  };
}
