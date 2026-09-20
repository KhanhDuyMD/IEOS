import { createHash, randomUUID } from 'node:crypto';
import { Prisma, type MemoryItem, type PrismaClient } from '@prisma/client';
import { z } from 'zod';

const learnerIdSchema = z.string().trim().min(1).max(120);
const memoryIdSchema = z.string().trim().min(1).max(120);
const memoryKindSchema = z.enum([
  'LEARNER_FACT',
  'LEARNING_PREFERENCE',
  'SESSION_SUMMARY',
  'STRATEGY',
  'LINGUISTIC_PATTERN',
  'LONG_TERM_OBSERVATION',
]);
const contentSchema = z.string().trim().min(1).max(10_000);
const metadataSchema = z.record(z.unknown()).refine((value) => {
  try {
    JSON.stringify(value);
    return true;
  } catch {
    return false;
  }
}, 'Metadata must be JSON serializable.');
const metadataJsonSchema = z.string().trim().min(2).max(50_000).superRefine((value, context) => {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Metadata JSON must be an object.' });
  } catch {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Metadata JSON must be valid JSON.' });
  }
});

const metadataFields = {
  metadata: metadataSchema.optional(),
  metadataJson: metadataJsonSchema.optional(),
};

function validateMetadata(value: { metadata?: Record<string, unknown>; metadataJson?: string }, context: z.RefinementCtx): void {
  if (value.metadata !== undefined && value.metadataJson !== undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ['metadata'], message: 'Use metadata or metadataJson, not both.' });
}

export const createMemoryItemInputSchema = z.object({
  learnerId: learnerIdSchema,
  kind: memoryKindSchema,
  content: contentSchema,
  active: z.boolean().default(true),
  ...metadataFields,
}).strict().superRefine(validateMetadata);

export const updateMemoryItemInputSchema = z.object({
  learnerId: learnerIdSchema,
  id: memoryIdSchema,
  kind: memoryKindSchema.optional(),
  content: contentSchema.optional(),
  active: z.boolean().optional(),
  ...metadataFields,
}).strict().superRefine((value, context) => {
  validateMetadata(value, context);
  if (value.kind === undefined && value.content === undefined && value.active === undefined && value.metadata === undefined && value.metadataJson === undefined) context.addIssue({ code: z.ZodIssueCode.custom, message: 'At least one memory field is required.' });
});

const memoryListInputSchema = z.object({
  learnerId: learnerIdSchema,
  kind: memoryKindSchema.optional(),
  active: z.boolean().default(true),
  limit: z.number().int().min(1).max(100).default(50),
}).strict();

export const searchMemoryItemsInputSchema = memoryListInputSchema.extend({
  query: z.string().trim().min(1).max(200).refine((value) => /[\p{L}\p{N}]/u.test(value), 'Search query must contain a letter or number.'),
}).strict();

export const memoryLookupInputSchema = z.object({ learnerId: learnerIdSchema, id: memoryIdSchema }).strict();

export type CreateMemoryItemInput = z.infer<typeof createMemoryItemInputSchema>;
export type UpdateMemoryItemInput = z.infer<typeof updateMemoryItemInputSchema>;
export type ListMemoryItemsInput = z.input<typeof memoryListInputSchema>;
export type SearchMemoryItemsInput = z.input<typeof searchMemoryItemsInputSchema>;
export type MemoryLookupInput = z.infer<typeof memoryLookupInputSchema>;

function metadataJson(input: { metadata?: Record<string, unknown>; metadataJson?: string }): string {
  return input.metadataJson ?? JSON.stringify(input.metadata ?? {});
}

function memoryWhere(input: { learnerId: string; kind?: CreateMemoryItemInput['kind']; active?: boolean }) {
  return {
    learnerId: input.learnerId,
    ...(input.kind === undefined ? {} : { kind: input.kind }),
    ...(input.active === undefined ? {} : { active: input.active }),
  };
}

function lexicalTerms(query: string): string[] {
  return query.normalize('NFKC').trim().split(/\s+/).filter(Boolean).slice(0, 12);
}

function queryHash(query: string): string {
  return createHash('sha256').update(query.normalize('NFKC').trim().toLowerCase()).digest('hex');
}

export async function recordMemoryRecallEvent(
  prisma: PrismaClient,
  input: { learnerId: string; query: string; source: string; candidateCount: number; miss: boolean },
): Promise<void> {
  try {
    await prisma.$executeRaw(
      Prisma.sql`INSERT INTO "MemoryRecallEvent" ("id", "learnerId", "queryHash", "source", "candidateCount", "miss")
        VALUES (${randomUUID()}, ${input.learnerId}, ${queryHash(input.query)}, ${input.source}, ${input.candidateCount}, ${input.miss})`,
    );
  } catch {
    // Telemetry stays best-effort while its table may be absent.
  }
}

export async function createMemoryItem(prisma: PrismaClient, input: unknown): Promise<MemoryItem> {
  const parsed = createMemoryItemInputSchema.parse(input);
  return prisma.memoryItem.create({
    data: {
      learnerId: parsed.learnerId,
      kind: parsed.kind,
      content: parsed.content,
      metadataJson: metadataJson(parsed),
      active: parsed.active,
    },
  });
}

export async function getMemoryItem(prisma: PrismaClient, input: unknown): Promise<MemoryItem> {
  const parsed = memoryLookupInputSchema.parse(input);
  const item = await prisma.memoryItem.findFirst({ where: parsed });
  if (!item) throw new Error('Memory item not found');
  return item;
}

export async function listMemoryItems(prisma: PrismaClient, input: unknown): Promise<MemoryItem[]> {
  const parsed = memoryListInputSchema.parse(input);
  return prisma.memoryItem.findMany({
    where: memoryWhere(parsed),
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: parsed.limit,
  });
}

export async function searchMemoryItems(prisma: PrismaClient, input: unknown): Promise<MemoryItem[]> {
  const parsed = searchMemoryItemsInputSchema.parse(input);
  const terms = lexicalTerms(parsed.query);
  const items = await prisma.memoryItem.findMany({
    where: {
      ...memoryWhere(parsed),
      OR: terms.map((term) => ({ content: { contains: term } })),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: parsed.limit,
  });
  await recordMemoryRecallEvent(prisma, { learnerId: parsed.learnerId, query: parsed.query, source: 'learner-memory-lexical', candidateCount: items.length, miss: items.length === 0 });
  return items;
}

export async function updateMemoryItem(prisma: PrismaClient, input: unknown): Promise<MemoryItem> {
  const parsed = updateMemoryItemInputSchema.parse(input);
  const current = await prisma.memoryItem.findFirst({ where: { id: parsed.id, learnerId: parsed.learnerId } });
  if (!current) throw new Error('Memory item not found');
  return prisma.memoryItem.update({
    where: { id: current.id },
    data: {
      ...(parsed.kind === undefined ? {} : { kind: parsed.kind }),
      ...(parsed.content === undefined ? {} : { content: parsed.content }),
      ...(parsed.active === undefined ? {} : { active: parsed.active }),
      ...(parsed.metadata === undefined && parsed.metadataJson === undefined ? {} : { metadataJson: metadataJson(parsed) }),
    },
  });
}

export async function deleteMemoryItem(prisma: PrismaClient, input: unknown): Promise<MemoryItem> {
  const parsed = memoryLookupInputSchema.parse(input);
  const current = await prisma.memoryItem.findFirst({ where: parsed });
  if (!current) throw new Error('Memory item not found');
  return prisma.memoryItem.delete({ where: { id: current.id } });
}
