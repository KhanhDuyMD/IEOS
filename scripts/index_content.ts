import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';

const { databaseUrl } = resolveSqliteTarget();
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const root = path.resolve(__dirname, '..');
const indexVersion = 'fts-v1';

type Catalog = { files: Array<Record<string, unknown>> };
type Manifest = { files: Array<{ sourceId: string; textPath: string; characters: number }> };

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function chunks(text: string, maxWords = 650, overlap = 90): Array<{ text: string; start: number; end: number; ordinal: number }> {
  const tokens = [...text.matchAll(/\S+/g)].map((match) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));
  const result = [];
  const step = Math.max(1, maxWords - overlap);
  for (let start = 0, ordinal = 0; start < tokens.length; start += step, ordinal += 1) {
    const endIndex = Math.min(tokens.length - 1, start + maxWords - 1);
    const begin = tokens[start]!.start;
    const end = tokens[endIndex]!.end;
    result.push({ text: text.slice(begin, end), start: begin, end, ordinal });
    if (endIndex === tokens.length - 1) break;
  }
  return result;
}

function pageLocator(text: string): string | undefined {
  const match = text.match(/\[PAGE\s+(\d+)\]/i);
  return match ? `page ${match[1]}` : undefined;
}

async function main(): Promise<void> {
  if (!process.argv.includes('--replace')) {
    throw new Error('Refusing destructive content index rebuild. Re-run with --replace only after backup and validation.');
  }
  const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8')) as Catalog;
  const manifest = JSON.parse(await readFile(path.join(root, 'data/content/fulltext/manifest.json'), 'utf8')) as Manifest;
  const catalogById = new Map(catalog.files.map((item) => [String(item.sourceId), item]));
  const indexed = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.$executeRawUnsafe(`CREATE VIRTUAL TABLE IF NOT EXISTS "ContentChunkFts" USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2', content = '', contentless_delete = 1)`);
    await tx.$executeRawUnsafe('DELETE FROM "ContentChunkFts"');
    await tx.contentChunk.deleteMany({});
    let ftsRowid = 1;
    let indexed = 0;

  async function addChunk(input: {
    contentSourceId: string;
    originKind: string;
    originId: string;
    skill?: string;
    title: string;
    text: string;
    textPath?: string;
    charStart?: number;
    charEnd?: number;
  }): Promise<void> {
    for (const chunk of chunks(input.text)) {
      const id = `${input.originKind.toLowerCase()}-${hash(`${input.originId}:${chunk.ordinal}:${chunk.text.slice(0, 120)}`).slice(0, 24)}`;
      const locator = pageLocator(chunk.text);
      const rowid = ftsRowid++;
      await tx.contentChunk.create({
        // The migrated legacy table uses DATETIME defaults while the client
        // models these timestamps as strings. This write needs only its ID.
        select: { id: true },
        data: {
          id,
          contentSourceId: input.contentSourceId,
          originKind: input.originKind,
          originId: input.originId,
          ftsRowid: rowid,
          skill: input.skill as never,
          ordinal: chunk.ordinal,
          title: input.title,
          locator,
          textPath: input.textPath,
          charStart: input.textPath ? chunk.start : input.charStart ?? chunk.start,
          charEnd: input.textPath ? chunk.end : input.charEnd ?? chunk.end,
          textHash: hash(chunk.text),
          wordCount: chunk.text.trim().split(/\s+/).filter(Boolean).length,
          indexVersion,
        },
      });
      await tx.$executeRaw(Prisma.sql`INSERT INTO "ContentChunkFts" (rowid, title, body) VALUES (${rowid}, ${input.title}, ${chunk.text})`);
      indexed += 1;
    }
  }

  const lessons = await tx.lesson.findMany({ include: { contentSource: true } });
  for (const lesson of lessons) {
    if (!lesson.contentSource) continue;
    await addChunk({ contentSourceId: lesson.contentSource.id, originKind: 'LESSON', originId: lesson.id, skill: lesson.skill ?? undefined, title: lesson.title, text: lesson.bodyMarkdown });
  }
  const exercises = await tx.exercise.findMany({ include: { contentSource: true } });
  for (const exercise of exercises) {
    if (!exercise.contentSource) continue;
    await addChunk({ contentSourceId: exercise.contentSource.id, originKind: 'EXERCISE', originId: exercise.id, skill: exercise.skill, title: exercise.title, text: exercise.promptMarkdown });
  }
  for (const item of manifest.files) {
    if (item.characters <= 0) continue;
    const catalogItem = catalogById.get(item.sourceId);
    if (!catalogItem || String(catalogItem.role ?? '') === 'answer-key') continue;
    const source = await tx.contentSource.findUnique({ where: { catalogSourceId: item.sourceId } });
    if (!source || source.storagePolicy !== 'FULL_TEXT_ALLOWED') continue;
    const textPath = path.resolve(root, item.textPath);
    const text = await readFile(textPath, 'utf8');
    await addChunk({ contentSourceId: source.id, originKind: 'FULLTEXT', originId: item.sourceId, title: source.title, text, textPath: item.textPath });
  }
    return indexed;
  }, { maxWait: 10_000, timeout: 300_000 });
  console.log(JSON.stringify({ indexedChunks: indexed, indexVersion }));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
