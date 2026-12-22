import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { Skill, TutorCitation } from '@ielts/shared';
import { config } from './config';
import { recordMemoryRecallEvent } from './learner-memory-service';

const root = path.resolve(__dirname, '../../..');

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function normalizeConceptText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const ieltsConceptMap: ReadonlyArray<readonly [string, string]> = [
  ['lap tu', 'lexical cohesion referencing synonym'],
  ['dao ngu', 'inversion negative adverbials'],
  ['nghe ban do', 'map diagram spatial orientation'],
  ['paraphrase', 'paraphrase synonym distractor'],
  ['menh de quan he', 'relative clause participle'],
  ['tong quan task 1', 'task 1 overview grouping trends'],
  ['y kien task 2', 'task 2 thesis concession argument'],
  ['troi chay speaking', 'speaking fluency intonation chunking'],
  ['not given', 'true false not given yes no qualifier'],
  ['ynng', 'true false not given yes no qualifier'],
  ['tfng', 'true false not given yes no qualifier'],
  ['phan biet', 'distractor contrast trap'],
  ['bay', 'distractor contrast trap'],
  ['noi am', 'connected speech linking pronunciation'],
  ['mao tu', 'article determiner generic'],
  ['cau dieu kien', 'conditional mixed inversion'],
];

/** Expand Vietnamese and bilingual IELTS terms into deterministic English retrieval concepts. */
export function expandIeltsConcepts(query: string): string[] {
  const normalized = normalizeConceptText(query);
  if (!normalized) return [];
  const padded = ` ${normalized} `;
  const expanded = new Set<string>();
  for (const [trigger, concepts] of ieltsConceptMap) {
    if (padded.includes(` ${trigger} `)) {
      expanded.add(concepts);
    }
  }
  return [...expanded];
}

function matchQuery(query: string): string {
  return normalizeConceptText(query)
    .split(/\s+/)
    .filter((term) => term.length > 1)
    .slice(0, 12)
    .map((term) => `${term}*`)
    .join(' OR ');
}

type FtsRow = { rowid: number; rank: number };

async function queryFtsRows(prisma: PrismaClient, match: string, skill: Skill, limit: number): Promise<FtsRow[]> {
  return prisma.$queryRaw<FtsRow[]>(
    Prisma.sql`SELECT "ContentChunkFts".rowid, bm25("ContentChunkFts") AS rank
      FROM "ContentChunkFts"
      JOIN "ContentChunk" ON "ContentChunk"."fts_rowid" = "ContentChunkFts".rowid
      WHERE "ContentChunkFts" MATCH ${match}
        AND ("ContentChunk"."skill" = ${skill} OR "ContentChunk"."skill" IS NULL)
      ORDER BY rank
      LIMIT ${limit}`,
  );
}

function fuseFtsResults(rawRows: FtsRow[], expandedRows: FtsRow[], limit: number): Array<{ rowid: number; rrfScore: number }> {
  const scores = new Map<number, number>();
  const addList = (rows: FtsRow[]) => {
    rows.forEach((row, index) => {
      const rrf = 1 / (60 + index + 1);
      scores.set(row.rowid, (scores.get(row.rowid) ?? 0) + rrf);
    });
  };
  addList(rawRows);
  addList(expandedRows);
  return [...scores.entries()]
    .map(([rowid, rrfScore]) => ({ rowid, rrfScore }))
    .sort((left, right) => right.rrfScore - left.rrfScore)
    .slice(0, limit);
}

export async function searchTutorContext(prisma: PrismaClient, query: string, skill: Skill, limit = 5): Promise<TutorCitation[]> {
  const match = matchQuery(query);
  if (!match) {
    await recordMemoryRecallEvent(prisma, { learnerId: config.learnerId, query, source: 'content-fts', candidateCount: 0, miss: true });
    return [];
  }
  const expandedConcepts = expandIeltsConcepts(query);
  const expandedMatch = expandedConcepts.length > 0 ? matchQuery(expandedConcepts.join(' ')) : '';
  const rawRows = await queryFtsRows(prisma, match, skill, limit);
  const expandedRows = expandedMatch && expandedMatch !== match
    ? await queryFtsRows(prisma, expandedMatch, skill, limit)
    : [];
  const fusedRows = fuseFtsResults(rawRows, expandedRows, limit);
  await recordMemoryRecallEvent(prisma, { learnerId: config.learnerId, query, source: 'content-fts', candidateCount: fusedRows.length, miss: fusedRows.length === 0 });
  const chunks = await prisma.contentChunk.findMany({ where: { ftsRowid: { in: fusedRows.map((row) => row.rowid) } }, include: { contentSource: true } });
  const byRowid = new Map(chunks.map((chunk) => [chunk.ftsRowid, chunk]));
  const citations: TutorCitation[] = [];
  for (const row of fusedRows) {
    const chunk = byRowid.get(row.rowid);
    if (!chunk) throw new Error(`Missing ContentChunk for FTS rowid ${row.rowid}`);
    if (!chunk.contentSource) throw new Error(`Missing ContentSource for chunk ${chunk.id}`);
    let sourceText = '';
    if (chunk.originKind === 'LESSON') sourceText = (await prisma.lesson.findUnique({ where: { id: chunk.originId }, select: { bodyMarkdown: true } }))?.bodyMarkdown ?? '';
    if (chunk.originKind === 'EXERCISE') sourceText = (await prisma.exercise.findUnique({ where: { id: chunk.originId }, select: { promptMarkdown: true } }))?.promptMarkdown ?? '';
    if (chunk.textPath) sourceText = await readFile(path.resolve(root, chunk.textPath), 'utf8');
    const rehydratedText = sourceText.slice(chunk.charStart, chunk.charEnd);
    if (!rehydratedText) throw new Error(`Missing citation source for chunk ${chunk.id}`);
    if (sha256(rehydratedText) !== chunk.textHash) throw new Error(`Stale citation source for chunk ${chunk.id}`);
    const quote = rehydratedText.trim().slice(0, 700);
    if (!quote) throw new Error(`Empty citation source for chunk ${chunk.id}`);
    citations.push({
      chunkId: chunk.id,
      sourceTitle: chunk.contentSource.title,
      sourcePath: chunk.contentSource.sourcePath,
      locator: chunk.locator,
      quote,
      score: row.rrfScore,
    });
  }
  return citations;
}
