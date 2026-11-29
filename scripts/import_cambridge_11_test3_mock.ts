import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient, Skill } from '@prisma/client';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';
import { exerciseData, importBlockers } from './import_verified_mock';

/* eslint-disable @typescript-eslint/no-explicit-any */
type JsonRecord = Record<string, any>;
type CatalogFile = JsonRecord & { sourceId: string; relativePath: string; absolutePath: string };

const root = path.resolve(__dirname, '..');
const { databaseUrl } = resolveSqliteTarget();
const compositePath = 'content/forms/ieos-composite-mock-2.json';
const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl } },
});

function json(value: unknown): string { return JSON.stringify(value); }

function resolveManifestPath(value: string): string {
  const normalized = value.replaceAll('\\', '/');
  if (!normalized.startsWith('content/forms/') || normalized.split('/').includes('..')) {
    throw new Error('Unsafe form manifest path: ' + value);
  }
  const resolved = path.resolve(root, normalized);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Form manifest escapes workspace: ' + value);
  }
  return resolved;
}

async function loadJson<T>(relativePath: string): Promise<T> {
  return JSON.parse(await readFile(resolveManifestPath(relativePath), 'utf8')) as T;
}

async function sha256File(filePath: string): Promise<string> {
  return createHash('sha256').update(await readFile(filePath)).digest('hex');
}

export function optionValues(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => /^([A-G])(?:\.\s|$)/i.exec(item)?.[1]?.toUpperCase() ?? item);
}

export function promptText(item: JsonRecord): string {
  const prompt = typeof item.promptMarkdown === 'string' ? item.promptMarkdown.trim() : '';
  const instructions = typeof item.instructions === 'string' ? item.instructions.trim() : '';
  const combined = instructions && !prompt.startsWith(instructions) ? instructions + '\n\n' + prompt : prompt;
  const choices = Array.isArray(item.options)
    ? item.options.filter((option: unknown): option is string => typeof option === 'string' && Boolean(option.trim()))
    : [];
  if (!choices.length || choices.every((choice: string) => combined.includes(choice))) return combined;
  return combined + '\n\n' + choices.join('\n');
}

function findPassage(manifest: JsonRecord, item: JsonRecord): JsonRecord | null {
  if (!item.passageRef) return null;
  const passages = Object.values(manifest.passages ?? {}) as JsonRecord[];
  const passage = manifest.passages?.[item.passageRef]
    ?? passages.find((candidate) => candidate.passageNumber === item.passageNumber);
  if (passage) return passage;
  if (typeof item.passageRef === 'string' && /.pdf$/i.test(item.passageRef)
    && typeof item.passageSourceId === 'string' && typeof item.passageSha256 === 'string') {
    return {
      sourceId: item.passageSourceId,
      sourcePath: item.passageRef,
      sourceSha256: item.passageSha256,
      pdfPages: item.passagePages,
    };
  }
  throw new Error(item.id + ': passageRef is missing from its passage manifest');
}

function toMockRow(args: {
  item: JsonRecord;
  skill: Skill;
  formId: string;
  formTitle: string;
  source: CatalogFile;
  passage?: JsonRecord | null;
}): ReturnType<typeof exerciseData> {
  const { item, skill, formId, formTitle, source, passage } = args;
  const isPrompt = skill === 'WRITING' || skill === 'SPEAKING';
  const part = item.part;
  const task = item.task;
  const suffix = isPrompt ? String(part ?? task) : String(item.questionNumber).padStart(2, '0');
  const locator = String(item.provenance?.locator ?? '');
  if (!locator) throw new Error(item.id + ': missing source locator');
  const passageRef = passage?.sourcePath ?? item.passageRef;
  const passageSourceId = passage?.sourceId ?? item.passageSourceId;
  const passageSha256 = passage?.sourceSha256 ?? item.passageSha256;
  const payload: JsonRecord = {
    formId,
    formTitle,
    sourceFormId: 'cambridge-11-test-3',
    skill,
    locator,
    ...(typeof item.editorialNote === 'string' ? { editorialNote: item.editorialNote } : {}),
    ...(isPrompt ? (skill === 'WRITING' ? { task: task ?? part } : { part }) : {
      section: item.section ?? item.passageNumber,
      questionNumber: item.questionNumber,
      questionGroup: item.questionGroup,
      options: optionValues(item.options),
    }),
    ...(skill === 'LISTENING' ? {
      audioRef: item.audioRef,
      audioSourceId: item.audioSourceId,
      audioSha256: item.audioSha256,
    } : {}),
    ...(passageRef ? {
      passageRef,
      passageSourceId: passageSourceId ?? source.sourceId,
      passageSha256: passageSha256 ?? source.sha256,
      ...(passage?.pdfPages ? { passagePdfPages: passage.pdfPages } : {}),
    } : {}),
  };
  const provenance: JsonRecord = {
    ...item.provenance,
    formId,
    sourceId: source.sourceId,
    sourcePath: source.relativePath,
    sourceSha256: source.sha256,
    locator,
    ...(typeof item.editorialNote === 'string' ? { editorialNote: item.editorialNote } : {}),
    ...(skill === 'LISTENING' ? { audioSha256: item.audioSha256 } : {}),
    ...(passageRef ? {
      passageSourceId: passageSourceId ?? source.sourceId,
      passageSha256: passageSha256 ?? source.sha256,
    } : {}),
  };
  if (!isPrompt) {
    if (!item.answerKey || item.answerKey.sourceId !== source.sourceId || item.answerKey.sourcePath !== source.relativePath) {
      throw new Error(item.id + ': answer-key source does not match catalog source');
    }
    provenance.answerKey = item.answerKey;
    provenance.answerKeyText = item.answerKeyText;
    provenance.answerKeyVerification = 'PASS';
    provenance.answerKeyPage = item.answerKey.pdfPage;
  }
  return exerciseData({
    externalId: 'mock:' + formId + ':' + skill + ':' + suffix,
    contentSourceId: source.sourceId,
    skill,
    type: isPrompt ? String(part ?? task) : 'MOCK_' + skill,
    title: formTitle + ' · ' + skill + ' · ' + suffix,
    prompt: promptText(item),
    payload,
    practiceOnly: false,
    answer: isPrompt ? {} : { answer: item.answer },
    provenance,
  });
}

async function main(): Promise<void> {
  const importing = process.argv.includes('--import');
  if (importing && !process.argv.includes('--no-backup')) {
    throw new Error('Mock 2 import requires the explicit --no-backup flag.');
  }
  const dryRun = !importing;
  const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8')) as { files: CatalogFile[] };
  const catalogById = new Map(catalog.files.map((file) => [file.sourceId, file]));
  const composite = await loadJson<JsonRecord>(compositePath);
  if (composite.formId !== 'ieos-composite-mock-2' || composite.baseFormId !== 'cambridge-11-test-3') {
    throw new Error('Mock 2 composite identity is invalid.');
  }

  const sectionFiles = composite.sectionFiles as Record<string, string[]>;
  const sectionManifests: JsonRecord[] = [];
  for (const skill of ['LISTENING', 'READING']) {
    const paths = sectionFiles[skill];
    if (!Array.isArray(paths) || paths.length !== 2) throw new Error(skill + ': expected two section files.');
    for (const filePath of paths) {
      const manifest = await loadJson<JsonRecord>(filePath);
      if (manifest.formId !== composite.baseFormId || manifest.skill !== skill || !Array.isArray(manifest.items)) {
        throw new Error(filePath + ': form/skill metadata mismatch.');
      }
      sectionManifests.push(manifest);
    }
  }
  const writingSpeaking = await loadJson<JsonRecord>(composite.writingSpeakingFile);
  if (writingSpeaking.formId !== composite.baseFormId || !Array.isArray(writingSpeaking.items)) {
    throw new Error('Writing/Speaking prompt manifest identity is invalid.');
  }

  const audioRecords = new Map<string, JsonRecord>();
  for (const manifest of [...sectionManifests, writingSpeaking]) {
    const sourcePdf = manifest.sourcePdf;
    if (!sourcePdf || sourcePdf.sourceId !== 'src-9c0de2efd4c7d4dc'
      || sourcePdf.sha256 !== '2249e9db6a14822f5508ea2b2014712a9b716ce69a6672430ce5f690ab141f3f') {
      throw new Error((manifest.skill ?? 'Writing/Speaking') + ': source PDF identity/hash mismatch.');
    }
    for (const audio of Object.values(manifest.audio ?? {}) as JsonRecord[]) {
      const ref = String(audio.relativePath ?? '');
      const previous = audioRecords.get(ref);
      if (previous && previous.sha256 !== audio.sha256) throw new Error('Conflicting audio metadata for ' + ref);
      audioRecords.set(ref, audio);
    }
  }
  const source = catalogById.get('src-9c0de2efd4c7d4dc');
  if (!source || source.sha256 !== '2249e9db6a14822f5508ea2b2014712a9b716ce69a6672430ce5f690ab141f3f') {
    throw new Error('Cambridge 11 PDF is not in the catalog with the expected hash.');
  }
  if (await sha256File(source.absolutePath) !== source.sha256) throw new Error('Cambridge 11 source PDF SHA-256 mismatch.');
  for (const [ref, audio] of audioRecords) {
    const audioSource = catalogById.get(String(audio.sourceId));
    if (!audioSource || audioSource.relativePath !== ref) throw new Error('Audio source is not catalog-mapped: ' + ref);
    if (await sha256File(audioSource.absolutePath) !== String(audio.sha256).toLowerCase()) throw new Error('Audio SHA-256 mismatch: ' + ref);
  }

  const rows: Array<ReturnType<typeof exerciseData>> = [];
  const usedIds = new Set<string>();
  for (const manifest of sectionManifests) {
    const skill = manifest.skill as Skill;
    const [start, end] = manifest.range as [number, number];
    if (manifest.items.length !== end - start + 1) throw new Error(skill + ': chunk count does not match its range.');
    for (const item of manifest.items as JsonRecord[]) {
      const id = 'mock:' + composite.formId + ':' + skill + ':' + String(item.questionNumber).padStart(2, '0');
      if (usedIds.has(id)) throw new Error('Duplicate Test 3 item ID: ' + id);
      usedIds.add(id);
      if (item.skill !== skill || !item.promptMarkdown?.trim() || !item.answer) {
        throw new Error(item.id + ': incomplete question metadata.');
      }
      rows.push(toMockRow({
        item: {
          ...item,
          ...(skill === 'READING'
            ? { editorialNote: manifest.editorialNotes?.find((note: JsonRecord) => note.questionNumber === item.questionNumber)?.note }
            : {}),
        },
        skill,
        formId: composite.formId,
        formTitle: composite.title,
        source,
        passage: findPassage(manifest, item),
      }));
    }
  }
  for (const item of writingSpeaking.items as JsonRecord[]) {
    const skill = item.skill as Skill;
    if (!['WRITING', 'SPEAKING'].includes(skill) || !item.part || !item.promptMarkdown?.trim()) {
      throw new Error(item.id + ': incomplete Writing/Speaking prompt.');
    }
    const id = 'mock:' + composite.formId + ':' + skill + ':' + item.part;
    if (usedIds.has(id)) throw new Error('Duplicate Test 3 item ID: ' + id);
    usedIds.add(id);
    rows.push(toMockRow({
      item,
      skill,
      formId: composite.formId,
      formTitle: composite.title,
      source,
      passage: findPassage(writingSpeaking, item),
    }));
  }

  const blockers = await importBlockers(rows, catalog.files as never, root);
  const requiredCounts = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 };
  const counts: Record<string, number> = {};
  for (const skill of Object.keys(requiredCounts)) counts[skill] = rows.filter((row) => row.skill === skill).length;
  for (const [skill, count] of Object.entries(requiredCounts)) {
    if (counts[skill] !== count) blockers.push(skill + ': expected ' + count + ', found ' + counts[skill]);
  }
  const externalIds = rows.map((row) => row.externalId);
  const existing = await prisma.exercise.findMany({
    where: { externalId: { in: externalIds } },
    select: { externalId: true, source: true, provenanceJson: true },
  });
  for (const row of existing) {
    let provenance: JsonRecord = {};
    try { provenance = JSON.parse(row.provenanceJson) as JsonRecord; } catch { /* malformed provenance is a foreign collision */ }
    if (row.source !== 'USER_IMPORTED' || provenance.formId !== composite.formId) blockers.push(row.externalId + ': external ID collision.');
  }

  console.log(JSON.stringify({
    dryRun,
    backupCreated: false,
    formId: composite.formId,
    title: composite.title,
    rows: rows.length,
    counts,
    sourcePdfSha256: source.sha256,
    audioFiles: audioRecords.size,
    readyForImport: blockers.length === 0,
    blockers: [...new Set(blockers)],
  }));
  if (dryRun) return;
  if (blockers.length) throw new Error('Mock 2 import blocked: ' + [...new Set(blockers)].slice(0, 12).join('; '));

  const rights = JSON.parse(await readFile(path.join(root, 'content/rights_override.json'), 'utf8')) as JsonRecord;
  const sourceFiles = [source, ...[...audioRecords.values()].map((audio) => catalogById.get(String(audio.sourceId))!)];
  await prisma.$transaction(async (tx) => {
    const sourceRows = new Map<string, string>();
    for (const file of sourceFiles) {
      const inRightsScope = Array.isArray(rights.scopeRoots) && rights.scopeRoots.includes(file.rootId);
      const observedHash = file.sha256 ?? audioRecords.get(file.relativePath)?.sha256;
      const sourceData = {
        title: String(file.fileName ?? file.sourceId),
        sourceKind: String(file.kind ?? 'LOCAL'),
        sourcePath: String(file.relativePath),
        sha256: String(observedHash),
        rightsStatus: String(file.rightsStatus ?? (inRightsScope ? rights.rightsStatus : 'UNKNOWN')) as never,
        storagePolicy: String(file.storagePolicy ?? (inRightsScope ? rights.storagePolicy : 'DERIVED_ONLY')) as never,
        licenseName: typeof file.licenseName === 'string' ? file.licenseName : null,
        licenseUrl: typeof file.licenseUrl === 'string' ? file.licenseUrl : null,
        rightsNote: typeof file.rightsNote === 'string' ? file.rightsNote : inRightsScope ? String(rights.basis) : null,
        metadataJson: json({ formId: composite.formId, localOnly: true, source: file }),
      };
      const record = await tx.contentSource.upsert({
        where: { catalogSourceId: file.sourceId },
        update: sourceData,
        create: { catalogSourceId: file.sourceId, ...sourceData },
      });
      sourceRows.set(file.sourceId, record.id);
    }
    for (const row of rows) {
      const data = { ...row, contentSourceId: sourceRows.get(row.contentSourceId) ?? row.contentSourceId };
      await tx.exercise.upsert({ where: { externalId: row.externalId }, update: data, create: data });
    }
  }, { timeout: 120_000 });
  console.log(JSON.stringify({ imported: rows.length, formId: composite.formId, backupCreated: false }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}
