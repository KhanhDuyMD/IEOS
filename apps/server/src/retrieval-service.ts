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

function matchQuery(query: string): string {
  return query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((term) => term.length > 1)
    .slice(0, 12)
    .map((term) => `${term}*`)
    .join(' OR ');
}

export async function searchTutorContext(prisma: PrismaClient, query: string, skill: Skill, limit = 5): Promise<TutorCitation[]> {
  const match = matchQuery(query);
  if (!match) {
    await recordMemoryRecallEvent(prisma, { learnerId: config.learnerId, query, source: 'content-fts', candidateCount: 0, miss: true });
    return [];
  }
  const rows = await prisma.$queryRaw<Array<{ rowid: number; rank: number }>>(
    Prisma.sql`SELECT "ContentChunkFts".rowid, bm25("ContentChunkFts") AS rank
      FROM "ContentChunkFts"
      JOIN "ContentChunk" ON "ContentChunk"."fts_rowid" = "ContentChunkFts".rowid
      WHERE "ContentChunkFts" MATCH ${match}
        AND ("ContentChunk"."skill" = ${skill} OR "ContentChunk"."skill" IS NULL)
      ORDER BY rank
      LIMIT ${limit}`,
  );
  await recordMemoryRecallEvent(prisma, { learnerId: config.learnerId, query, source: 'content-fts', candidateCount: rows.length, miss: rows.length === 0 });
  const chunks = await prisma.contentChunk.findMany({ where: { ftsRowid: { in: rows.map((row) => row.rowid) } }, include: { contentSource: true } });
  const byRowid = new Map(chunks.map((chunk) => [chunk.ftsRowid, chunk]));
  const citations: TutorCitation[] = [];
  for (const row of rows) {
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
      score: 1 / (1 + Math.abs(Number(row.rank) || 0)),
    });
  }
  return citations;
}
