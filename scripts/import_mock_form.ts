import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';
import { z } from 'zod';
import { backupSqliteDatabase } from './import_verified_mock';

const root = path.resolve(__dirname, '..');
const sourceRoot = path.resolve('D:/IELTS');
const { databaseFilePath: databasePath, databaseUrl } = resolveSqliteTarget();
const manifestPath = path.join(root, 'content', 'forms', 'cambridge-11-test-1.json');
const catalogPath = path.join(root, 'content', 'source_catalog.json');
const rightsPath = path.join(root, 'content', 'rights_override.json');
const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const fileSchema = z.object({
  sourceId: z.string().min(1),
  relativePath: z.string().min(1),
  absolutePath: z.string().min(1),
  exists: z.literal(true),
  bytes: z.number().int().positive(),
  sha256: hashSchema,
  expectedSha256: hashSchema,
  catalogSourceId: z.string().min(1),
  catalogSha256: hashSchema.nullable(),
  hashMatchesExpected: z.literal(true),
});
const answerKeySchema = z.object({
  sourceId: z.string().min(1),
  sourcePath: z.string().min(1),
  pdfPage: z.number().int().positive(),
  printedPage: z.number().int().positive(),
  question: z.number().int().min(1).max(40),
  locator: z.string().min(1),
});
const provenanceSchema = z.object({
  sourceId: z.string().min(1),
  sourcePath: z.string().min(1),
  sourceSha256: hashSchema,
  skill: z.enum(['LISTENING', 'READING']),
  section: z.number().int().min(1).max(4),
  question: z.number().int().min(1).max(40),
  pdfPage: z.number().int().positive(),
  printedPage: z.number().int().positive(),
  locator: z.string().min(1),
});
const itemSchema = z.object({
  id: z.string().min(1),
  skill: z.enum(['LISTENING', 'READING']),
  questionNumber: z.number().int().min(1).max(40),
  section: z.number().int().min(1).max(4).optional(),
  questionGroup: z.tuple([z.number().int(), z.number().int()]),
  answer: z.string().trim().min(1),
  answerKeyText: z.string().trim().min(1),
  answerKey: answerKeySchema,
  provenance: provenanceSchema,
  audioRef: z.string().min(1).optional(),
  audioSourceId: z.string().min(1).optional(),
  audioSha256: hashSchema.optional(),
  passageRef: z.string().min(1).optional(),
  passageSourceId: z.string().min(1).optional(),
  passageSha256: hashSchema.optional(),
});
const audioSchema = fileSchema.extend({
  section: z.number().int().min(1).max(4),
  questionRange: z.tuple([z.number().int(), z.number().int()]),
  format: z.literal('mp3'),
});
const passageSchema = z.object({
  ref: z.string().min(1),
  passageNumber: z.number().int().min(1).max(3),
  sourceId: z.string().min(1),
  sourcePath: z.string().min(1),
  sourceAbsolutePath: z.string().min(1),
  sourceSha256: hashSchema,
  pdfPages: z.tuple([z.number().int(), z.number().int()]),
});
const manifestSchema = z.object({
  schemaVersion: z.literal('ielts-form-manifest-v1'),
  formId: z.literal('cambridge-11-test-1'),
  title: z.string().min(1),
  readyForImport: z.literal(true),
  requirements: z.object({ LISTENING: z.literal(40), READING: z.literal(40) }),
  sourcePdf: fileSchema.extend({
    hashMatchesCatalog: z.literal(true),
    pdfPages: z.literal(146),
  }),
  answerKey: z.object({
    sourceId: z.string().min(1),
    sourcePath: z.string().min(1),
    sourceSha256: hashSchema,
    pdfPages: z.object({ LISTENING: z.literal(125), READING: z.literal(126) }),
  }),
  audio: z.record(z.string(), audioSchema),
  passages: z.record(z.string(), passageSchema),
  sections: z.object({
    LISTENING: z.object({ answerKeyPdfPage: z.literal(125), items: z.array(itemSchema) }),
    READING: z.object({ answerKeyPdfPage: z.literal(126), items: z.array(itemSchema) }),
  }),
});

type Manifest = z.infer<typeof manifestSchema>;
type SourceRecord = z.infer<typeof fileSchema>;

function normalize(value: string): string {
  return path.resolve(value).toLowerCase();
}

function externalId(formId: string, skill: 'LISTENING' | 'READING', questionNumber: number): string {
  return `${formId}:${skill}:${String(questionNumber).padStart(2, '0')}`;
}

function sourceKind(relativePath: string): string {
  return path.extname(relativePath).slice(1).toLowerCase() || 'file';
}

function sourceTitle(relativePath: string): string {
  return path.basename(relativePath);
}

function itemSection(item: z.infer<typeof itemSchema>): number {
  return item.section ?? item.provenance.section;
}

function stamp(): string {
  return new Date().toISOString().replace(/[-:.]/g, '').replace('Z', 'Z');
}

async function sha256File(filePath: string): Promise<string> {
  const crypto = await import('node:crypto');
  const data = await readFile(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}

async function resolveLocalSource(relativePath: string, absolutePath: string): Promise<string> {
  const expected = path.resolve(sourceRoot, ...relativePath.split('/'));
  if (normalize(expected) !== normalize(absolutePath)) throw new Error(`Source path mismatch: ${relativePath}`);
  const rootReal = await realpath(sourceRoot);
  const fileReal = await realpath(expected);
  const relative = path.relative(rootReal, fileReal);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Source escapes D:/IELTS: ${relativePath}`);
  return fileReal;
}

async function verifyFile(record: SourceRecord, catalog: Map<string, Record<string, unknown>>, label: string): Promise<string> {
  const filePath = await resolveLocalSource(record.relativePath, record.absolutePath);
  const fileStat = await stat(filePath);
  if (fileStat.size !== record.bytes) throw new Error(`${label}: byte count mismatch`);
  const observed = await sha256File(filePath);
  if (observed !== record.sha256 || observed !== record.expectedSha256 || !record.hashMatchesExpected) throw new Error(`${label}: SHA-256 mismatch`);
  const catalogItem = catalog.get(record.relativePath);
  if (!catalogItem || catalogItem.sourceId !== record.catalogSourceId || catalogItem.sourceId !== record.sourceId) throw new Error(`${label}: catalog source mismatch`);
  if (typeof catalogItem.sha256 === 'string' && catalogItem.sha256 !== observed) throw new Error(`${label}: catalog SHA-256 mismatch`);
  return filePath;
}

async function loadManifest(): Promise<{ manifest: Manifest; catalog: Map<string, Record<string, unknown>>; rights: Record<string, unknown> }> {
  const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as unknown;
  const manifest = manifestSchema.parse(raw);
  const catalogJson = JSON.parse(await readFile(catalogPath, 'utf8')) as { files: Array<Record<string, unknown>> };
  const catalog = new Map(catalogJson.files.map((item) => [String(item.relativePath).replace(/\\/g, '/'), item]));
  const rights = JSON.parse(await readFile(rightsPath, 'utf8')) as Record<string, unknown>;
  if (rights.rightsStatus !== 'LICENSED' || rights.storagePolicy !== 'FULL_TEXT_ALLOWED') throw new Error('rights_override.json is not LICENSED/FULL_TEXT_ALLOWED');
  if (manifest.answerKey.sourceId !== manifest.sourcePdf.sourceId || manifest.answerKey.sourceSha256 !== manifest.sourcePdf.sha256) throw new Error('Answer key is not sourced from verified PDF');
  return { manifest, catalog, rights };
}

async function validateManifest(manifest: Manifest, catalog: Map<string, Record<string, unknown>>): Promise<{ pdfPath: string; audioPaths: Map<string, string>; externalIds: string[] }> {
  const pdfPath = await verifyFile(manifest.sourcePdf, catalog, 'PDF');
  const audioPaths = new Map<string, string>();
  for (const [ref, audio] of Object.entries(manifest.audio)) audioPaths.set(ref, await verifyFile(audio, catalog, `Audio ${ref}`));
  if (audioPaths.size !== 4) throw new Error(`Expected 4 Test 1 audio files, found ${audioPaths.size}`);
  const allItems = [...manifest.sections.LISTENING.items, ...manifest.sections.READING.items];
  if (manifest.sections.LISTENING.items.length !== 40 || manifest.sections.READING.items.length !== 40) throw new Error('Manifest must contain exactly 40 Listening and 40 Reading items');
  const externalIds = allItems.map((item) => externalId(manifest.formId, item.skill, item.questionNumber));
  if (new Set(externalIds).size !== 80) throw new Error('Manifest external IDs are not unique');
  for (const skill of ['LISTENING', 'READING'] as const) {
    const items = manifest.sections[skill].items;
    if (items.some((item, index) => item.skill !== skill || item.questionNumber !== index + 1 || item.answer.trim() !== item.answerKeyText.trim() || (item.section !== undefined && item.section !== item.provenance.section))) throw new Error(`${skill}: question numbering or answer key mismatch`);
    for (const item of items) {
      if (item.answerKey.sourceId !== manifest.sourcePdf.sourceId || item.answerKey.sourcePath !== manifest.sourcePdf.relativePath) throw new Error(`${skill} Q${item.questionNumber}: answer-key provenance mismatch`);
      if (item.provenance.sourceId !== manifest.sourcePdf.sourceId || item.provenance.sourceSha256 !== manifest.sourcePdf.sha256) throw new Error(`${skill} Q${item.questionNumber}: source provenance mismatch`);
      if (skill === 'LISTENING') {
        if (!item.audioRef || !item.audioSourceId || !item.audioSha256) throw new Error(`Listening Q${item.questionNumber}: audio reference incomplete`);
        const audio = manifest.audio[item.audioRef];
        if (!audio || audio.sourceId !== item.audioSourceId || audio.sha256 !== item.audioSha256 || item.questionNumber < audio.questionRange[0] || item.questionNumber > audio.questionRange[1]) throw new Error(`Listening Q${item.questionNumber}: audio reference mismatch`);
      } else {
        if (!item.passageRef || !item.passageSourceId || !item.passageSha256) throw new Error(`Reading Q${item.questionNumber}: passage reference incomplete`);
        const passage = manifest.passages[item.passageRef];
        if (!passage || passage.sourceId !== item.passageSourceId || passage.sourceSha256 !== item.passageSha256 || passage.sourcePath !== manifest.sourcePdf.relativePath || normalize(passage.sourceAbsolutePath) !== normalize(manifest.sourcePdf.absolutePath)) throw new Error(`Reading Q${item.questionNumber}: passage reference mismatch`);
      }
    }
  }
  return { pdfPath, audioPaths, externalIds };
}

function buildPayload(manifest: Manifest, item: z.infer<typeof itemSchema>): Record<string, unknown> {
  return {
    formId: manifest.formId,
    testNumber: 1,
    skill: item.skill,
    section: itemSection(item),
    questionNumber: item.questionNumber,
    questionGroup: item.questionGroup,
    locator: item.provenance.locator,
    ...(item.skill === 'LISTENING' ? { audioRef: item.audioRef, audioSourceId: item.audioSourceId, audioSha256: item.audioSha256 } : { passageRef: item.passageRef, passageSourceId: item.passageSourceId, passageSha256: item.passageSha256 }),
  };
}

function buildProvenance(manifest: Manifest, item: z.infer<typeof itemSchema>): Record<string, unknown> {
  const mediaSourceId = item.skill === 'LISTENING' ? item.audioSourceId : item.passageSourceId;
  const mediaHash = item.skill === 'LISTENING' ? item.audioSha256 : item.passageSha256;
  const mediaPath = item.skill === 'LISTENING' ? item.audioRef : manifest.passages[item.passageRef!]?.sourcePath;
  return {
    formId: manifest.formId,
    sourceIds: [manifest.sourcePdf.sourceId, mediaSourceId],
    sourceHashes: { [manifest.sourcePdf.sourceId]: manifest.sourcePdf.sha256, [mediaSourceId!]: mediaHash },
    sourcePaths: { [manifest.sourcePdf.sourceId]: manifest.sourcePdf.relativePath, [mediaSourceId!]: mediaPath },
    questionLocator: item.provenance.locator,
    answerKeyLocator: item.answerKey.locator,
    answerKeyPdfPage: item.answerKey.pdfPage,
    sourcePdfPage: item.provenance.pdfPage,
  };
}

async function backupDatabase(): Promise<string> {
  const backupPath = path.join(path.dirname(databasePath), `ielts.db.backup-${stamp()}.sqlite`);
  backupSqliteDatabase(databasePath, backupPath);
  return backupPath;
}

async function importForm(): Promise<void> {
  const { manifest, catalog, rights } = await loadManifest();
  const { externalIds } = await validateManifest(manifest, catalog);
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const existing = await prisma.exercise.findMany({ where: { externalId: { in: externalIds } }, select: { externalId: true, source: true, provenanceJson: true } });
    for (const row of existing) {
      let provenance: { formId?: unknown } = {};
      try { provenance = JSON.parse(row.provenanceJson) as { formId?: unknown }; } catch { /* collision guard treats invalid provenance as foreign */ }
      if (row.source !== 'USER_IMPORTED' || provenance.formId !== manifest.formId) throw new Error(`External ID collision outside ${manifest.formId}: ${row.externalId}`);
    }
    const backupPath = await backupDatabase();
    const imported = await prisma.$transaction(async (tx) => {
      const sourceIds = new Map<string, string>();
      const sourceRecords = [manifest.sourcePdf, ...Object.values(manifest.audio)];
      for (const record of sourceRecords) {
        const source = await tx.contentSource.upsert({
          where: { catalogSourceId: record.sourceId },
          update: { title: sourceTitle(record.relativePath), sourceKind: sourceKind(record.relativePath), sourcePath: record.relativePath, sha256: record.sha256, rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', rightsNote: String(rights.basis ?? 'User-provided local-only corpus.'), metadataJson: JSON.stringify({ formId: manifest.formId, source: record }) },
          create: { catalogSourceId: record.sourceId, title: sourceTitle(record.relativePath), sourceKind: sourceKind(record.relativePath), sourcePath: record.relativePath, sha256: record.sha256, rightsStatus: 'LICENSED', storagePolicy: 'FULL_TEXT_ALLOWED', rightsNote: String(rights.basis ?? 'User-provided local-only corpus.'), metadataJson: JSON.stringify({ formId: manifest.formId, source: record }) },
        });
        sourceIds.set(record.sourceId, source.id);
      }
      for (const skill of ['LISTENING', 'READING'] as const) {
        for (const item of manifest.sections[skill].items) {
          const id = externalId(manifest.formId, skill, item.questionNumber);
          const payloadJson = JSON.stringify(buildPayload(manifest, item));
          const answerKeyJson = JSON.stringify({ answer: item.answer, exact: true, sourceId: item.answerKey.sourceId, sourcePath: item.answerKey.sourcePath, pdfPage: item.answerKey.pdfPage, locator: item.answerKey.locator });
          const provenanceJson = JSON.stringify(buildProvenance(manifest, item));
          const tagsJson = JSON.stringify([manifest.formId, skill, `SECTION_${itemSection(item)}`]);
          const title = `${manifest.title} · ${skill} · Q${item.questionNumber}`;
          const prompt = `${title}\n\nSource locator: ${item.provenance.locator}`;
          await tx.exercise.upsert({
            where: { externalId: id },
            update: { contentSourceId: sourceIds.get(manifest.sourcePdf.sourceId), skill, exerciseType: `MOCK_${skill}`, title, promptMarkdown: prompt, payloadJson, answerKeyJson, difficulty: 5, source: 'USER_IMPORTED', tagsJson, rubricJson: '{}', provenanceJson },
            create: { externalId: id, contentSourceId: sourceIds.get(manifest.sourcePdf.sourceId), skill, exerciseType: `MOCK_${skill}`, title, promptMarkdown: prompt, payloadJson, answerKeyJson, difficulty: 5, source: 'USER_IMPORTED', tagsJson, rubricJson: '{}', provenanceJson },
          });
        }
      }
      return { sourceCount: sourceIds.size, exerciseCount: 80, backupPath };
    });
    const rows = await prisma.exercise.findMany({ where: { externalId: { in: externalIds } }, select: { externalId: true, skill: true, source: true, answerKeyJson: true, payloadJson: true, provenanceJson: true } });
    if (rows.length !== 80 || rows.some((row) => row.source !== 'USER_IMPORTED')) throw new Error(`Post-import verification failed: ${rows.length}/80 rows`);
    const counts = rows.reduce<Record<string, number>>((result, row) => { result[row.skill] = (result[row.skill] ?? 0) + 1; return result; }, {});
    console.log(JSON.stringify({ formId: manifest.formId, databasePath, backupPath: imported.backupPath, sourceCount: imported.sourceCount, importedExercises: imported.exerciseCount, verifiedRows: rows.length, counts, readyForImport: manifest.readyForImport }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

async function selfCheck(): Promise<void> {
  const { manifest, catalog } = await loadManifest();
  await validateManifest(manifest, catalog);
  console.log('SELF-CHECK PASS: manifest schema, 40/40 items, answers, local media hashes, provenance');
}

const command = process.argv[2];
(command === '--self-check' ? selfCheck() : importForm()).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
