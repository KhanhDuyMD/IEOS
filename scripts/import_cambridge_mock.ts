import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient, type Skill } from '@prisma/client';
import { isPairInEitherOrderMode, parsePairInEitherOrderKey } from '../packages/core/src/mock-scoring';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';
import { exerciseData } from './import_verified_mock';

/* eslint-disable @typescript-eslint/no-explicit-any */
type JsonRecord = Record<string, any>;
type CatalogFile = JsonRecord & { sourceId: string; relativePath: string; absolutePath: string; sha256: string };

const root = path.resolve(__dirname, '..');
const expectedCounts = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 } as const;
let prisma: PrismaClient | undefined;

function json(value: unknown): string {
  return JSON.stringify(value);
}

function pageFromLocator(value: unknown): number {
  const match = typeof value === 'string' ? /^pdf-page=(\d+);/.exec(value) : null;
  if (!match) throw new Error(`Invalid PDF locator: ${String(value ?? '')}`);
  return Number(match[1]);
}

function catalogSource(reference: JsonRecord, filesById: Map<string, CatalogFile>, name: string): CatalogFile {
  const file = filesById.get(String(reference?.sourceId ?? ''));
  if (!file || file.relativePath !== reference.relativePath || file.sha256?.toLowerCase() !== String(reference.sha256 ?? '').toLowerCase()) {
    throw new Error(`${name}: source ID/path/hash does not match the root catalog.`);
  }
  return file;
}

/** Resolve local rights metadata for a cataloged source file. */
export function sourceRights(file: CatalogFile, rights: JsonRecord): { rightsStatus: string; storagePolicy: string; rightsNote: string | null } {
  const inScope = Array.isArray(rights.scopeRoots) && rights.scopeRoots.includes(file.rootId);
  return {
    rightsStatus: String(file.rightsStatus ?? (inScope ? rights.rightsStatus : 'UNKNOWN')),
    storagePolicy: String(file.storagePolicy ?? (inScope ? rights.storagePolicy : 'DERIVED_ONLY')),
    rightsNote: typeof file.rightsNote === 'string' ? file.rightsNote : inScope ? String(rights.basis ?? '') : null,
  };
}

function buildObjectiveAnswerAndProvenance(
  item: JsonRecord,
  skill: 'LISTENING' | 'READING',
  number: number,
  page: number,
  pdf: CatalogFile,
  provenance: JsonRecord,
  externalId: string,
): unknown {
  const answerLocator = String(item.answerKeyLocator ?? '');
  const match = /^pdf-page=(\d+);test=\d+;skill=(LISTENING|READING);question=(\d+(?:-\d+)?)$/.exec(answerLocator);
  if (!item.answerKeyText || !match || Number(match[1]) !== page || match[2] !== skill) {
    throw new Error(`${externalId}: answer-key locator/text does not match question.`);
  }

  provenance.answerKey = {
    sourceId: pdf.sourceId,
    sourcePath: pdf.relativePath,
    pdfPage: page,
    question: number,
    locator: `pdf-page=${page};question=${number}`,
    candidateLocator: answerLocator,
  };
  provenance.manifestAnswerKeyLocator = answerLocator;
  provenance.answerKeyText = item.answerKeyText;
  provenance.answerKeyVerification = 'PASS';
  provenance.answerKeyPage = page;

  if (item.answerMode === 'PAIR_IN_EITHER_ORDER') {
    const answerKey = {
      answer: null,
      answerMode: 'PAIR_IN_EITHER_ORDER',
      answerCandidates: item.answerCandidates,
      answerConstraint: item.answerConstraint,
    };
    if (!parsePairInEitherOrderKey(answerKey)) {
      throw new Error(`${externalId}: invalid PAIR_IN_EITHER_ORDER answer key.`);
    }
    return answerKey;
  }

  if (item.answer === undefined || item.answer === null) {
    throw new Error(`${externalId}: missing exact answer.`);
  }
  return { answer: item.answer };
}

/** Map a validated Cambridge candidate manifest into Exercise and ContentSource payloads. */
export function mapCandidate(candidate: JsonRecord, files: CatalogFile[]): {
  formId: string;
  rows: Array<ReturnType<typeof exerciseData>>;
  sourceFiles: CatalogFile[];
} {
  const formId = String(candidate.formId ?? '').trim();
  if (
    candidate.schemaVersion !== 'cambridge-candidate-form-v1'
    || !/^(?:cambridge-\d+-test-\d+|achieve-ielts-test-\d+|hackers-actual-test-\d+)$/.test(formId)
    || typeof candidate.title !== 'string'
    || !candidate.title.trim()
    || candidate.readyForImport !== true
    || candidate.fullMockReady !== true
    || candidate.validation?.status !== 'PASS'
    || candidate.validation?.errors?.length
    || candidate.validation?.intentionalBlockers?.length
    || candidate.localOnly !== true
    || candidate.redistribution !== 'forbidden'
  ) {
    throw new Error(`${formId || 'Cambridge'} candidate is not validated for import.`);
  }

  const filesById = new Map(files.map((file) => [file.sourceId, file]));
  const pdf = catalogSource(candidate.sources?.book, filesById, 'PDF');
  if (pdf.kind !== 'pdf') {
    throw new Error('Candidate PDF kind does not match the catalog.');
  }
  const answerPdf = candidate.sources?.answerKeyBook ? catalogSource(candidate.sources.answerKeyBook, filesById, 'Answer key PDF') : pdf;
  if (answerPdf.kind !== 'pdf') {
    throw new Error('Answer key PDF kind does not match the catalog.');
  }
  const bookRefs = new Map<string, { file: CatalogFile; sourcePath: string }>([
    [pdf.sourceId, { file: pdf, sourcePath: String(candidate.sources.book.sourcePath) }],
    ...(answerPdf.sourceId !== pdf.sourceId
      ? [[answerPdf.sourceId, { file: answerPdf, sourcePath: String(candidate.sources.answerKeyBook.sourcePath) }] as const]
      : []),
  ]);
  for (const extra of (Array.isArray(candidate.sources?.extraBooks) ? candidate.sources.extraBooks : []) as JsonRecord[]) {
    const extraFile = catalogSource(extra, filesById, 'Extra PDF');
    if (extraFile.kind !== 'pdf') throw new Error(`Extra PDF ${extraFile.sourceId} kind mismatch.`);
    bookRefs.set(extraFile.sourceId, { file: extraFile, sourcePath: String(extra.sourcePath) });
  }

  const audioRightsNote = `Local-only copy from user-provided ${formId} audio archive; redistribution forbidden.`;
  const localAudio = new Map<string, JsonRecord>((Object.values(candidate.sources?.localAudio ?? {}) as JsonRecord[]).map((item) => [item.sourceId, item]));
  const audioRecords = new Map<string, JsonRecord>();
  const audioFiles = new Map<string, CatalogFile>();
  for (const audio of Object.values(candidate.audio ?? {}) as JsonRecord[]) {
    const local = localAudio.get(String(audio.sourceId));
    const catalogFile = filesById.get(String(audio.sourceId));
    const file: CatalogFile | undefined = catalogFile ?? (local ? {
      sourceId: String(local.sourceId),
      rootId: 'ieos-data-audio',
      relativePath: String(local.relativePath),
      absolutePath: String(local.sourcePath),
      fileName: path.basename(String(local.relativePath)),
      kind: 'audio',
      sha256: String(local.sha256),
      bytes: Number(local.bytes),
      rightsStatus: 'LICENSED',
      storagePolicy: 'FULL_TEXT_ALLOWED',
      rightsNote: audioRightsNote,
    } : undefined);
    if (
      !local
      || !file
      || file.kind !== 'audio'
      || file.relativePath !== local.relativePath
      || Number(file.bytes ?? file.sizeBytes) !== Number(local.bytes)
      || file.sha256?.toLowerCase() !== String(audio.sha256 ?? '').toLowerCase()
      || local.sha256?.toLowerCase() !== String(audio.sha256 ?? '').toLowerCase()
      || file.rootId !== 'ieos-data-audio'
      || file.rightsStatus !== 'LICENSED'
      || file.storagePolicy !== 'FULL_TEXT_ALLOWED'
      || !/local-only/i.test(String(file.rightsNote))
      || !/redistribution forbidden/i.test(String(file.rightsNote))
    ) {
      throw new Error(`Audio source ${String(audio.sourceId ?? '')} does not match the catalog and local-only rights.`);
    }
    audioRecords.set(file.sourceId, audio);
    audioFiles.set(file.sourceId, file);
  }
  if (audioFiles.size !== 4 || localAudio.size !== 4) {
    throw new Error('Expected four catalogued local audio files.');
  }

  const answerPages: Record<string, number> = {
    LISTENING: pageFromLocator(candidate.answerKey?.listeningLocator),
    READING: pageFromLocator(candidate.answerKey?.readingLocator),
  };
  const answerPdfFor = (skill: 'LISTENING' | 'READING'): CatalogFile => {
    const overrideId = candidate.answerKey?.[`${skill.toLowerCase()}SourceId`];
    const overrideSha = candidate.answerKey?.[`${skill.toLowerCase()}SourceSha256`];
    if (overrideId) {
      const ref = bookRefs.get(String(overrideId));
      if (!ref || String(overrideSha ?? '').toLowerCase() !== ref.file.sha256.toLowerCase()) {
        throw new Error(`${skill} answer-key source does not match candidate books.`);
      }
      return ref.file;
    }
    return answerPdf;
  };
  if (!candidate.answerKey?.listeningSourceId && (candidate.answerKey?.sourceId !== answerPdf.sourceId || candidate.answerKey?.sourceSha256?.toLowerCase() !== answerPdf.sha256.toLowerCase())) {
    throw new Error('Answer-key source does not match the candidate PDF.');
  }

  const counts: Record<string, number> = { LISTENING: 0, READING: 0, WRITING: 0, SPEAKING: 0 };
  const parts = { WRITING: new Set<string>(), SPEAKING: new Set<string>() };
  const ids = new Set<string>();
  const rows: Array<ReturnType<typeof exerciseData>> = [];

  for (const section of candidate.sections as JsonRecord[]) {
    const skill = String(section.skill) as Skill;
    if (!(skill in counts) || !Array.isArray(section.questions)) {
      throw new Error('Candidate section has invalid skill or questions.');
    }
    for (const item of section.questions as JsonRecord[]) {
      const isPrompt = skill === 'WRITING' || skill === 'SPEAKING';
      const part = skill === 'WRITING' ? String(item.task ?? section.task ?? '') : skill === 'SPEAKING' ? String(item.part ?? section.part ?? '') : '';
      const number = isPrompt ? null : Number(item.number);
      const suffix = isPrompt ? part : String(number).padStart(2, '0');
      const externalId = `mock:${formId}:${skill}:${suffix}`;
      const questionLocator = String(item.questionLocator ?? item.provenance?.questionLocator ?? '');
      if (!item.promptMarkdown?.trim() || !questionLocator || ids.has(externalId)) {
        throw new Error(`${externalId}: missing prompt/locator or duplicate ID.`);
      }
      const itemBook = bookRefs.get(String(item.sourceId ?? ''));
      if (
        !itemBook
        || item.sourcePath !== itemBook.sourcePath
        || String(item.sourceSha256).toLowerCase() !== itemBook.file.sha256.toLowerCase()
      ) {
        throw new Error(`${externalId}: question source does not match the candidate PDF.`);
      }
      ids.add(externalId);

      const payload: JsonRecord = {
        formId,
        formTitle: candidate.title,
        sourceFormId: formId,
        section: section.section ?? section.passage,
        locator: questionLocator,
        ...(Array.isArray(item.options) ? { options: item.options } : {}),
        ...(isPrompt ? (skill === 'WRITING' ? { task: part } : { part }) : { questionNumber: number }),
      };
      const provenance: JsonRecord = {
        ...item.provenance,
        formId,
        sourceId: itemBook.file.sourceId,
        sourcePath: itemBook.file.relativePath,
        candidateSourcePath: item.sourcePath,
        sourceSha256: itemBook.file.sha256,
        locator: questionLocator,
        manifestQuestionLocator: questionLocator,
      };

      if (!isPrompt && !Number.isInteger(number)) {
        throw new Error(`${externalId}: question number is invalid.`);
      }
      if (skill === 'LISTENING') {
        const audioId = String(item.audioSourceId ?? item.audioRef ?? section.audioSourceId ?? '');
        const audio = audioRecords.get(audioId);
        const audioFile = audioFiles.get(audioId);
        if (!audio || !audioFile || item.audioRef !== audioId || item.audioSourceId !== audioId) {
          throw new Error(`${externalId}: audio source ID is invalid.`);
        }
        payload.audioRef = audioId;
        payload.audioSourceId = audioId;
        payload.audioSha256 = audio.sha256;
        provenance.audioSourceId = audioId;
        provenance.audioSha256 = audio.sha256;
      }

      if (skill === 'READING') {
        const passageLocator = String(item.passageLocator ?? section.passageRef ?? '');
        const passage = candidate.passages?.[passageLocator];
        const passageBook = bookRefs.get(String(passage?.sourceId ?? ''));
        if (
          !passage
          || !passageBook
          || passage.sourcePath !== passageBook.sourcePath
          || String(passage.sha256).toLowerCase() !== passageBook.file.sha256.toLowerCase()
          || !Array.isArray(passage.pages)
        ) {
          throw new Error(`${externalId}: reading passage locator is invalid.`);
        }
        Object.assign(payload, { passageRef: passageBook.file.relativePath, passageSourceId: passageBook.file.sourceId, passageSha256: passageBook.file.sha256, passageLocator, passagePdfPages: passage.pages });
        Object.assign(provenance, { passageSourceId: passageBook.file.sourceId, passageSha256: passageBook.file.sha256, passageLocator, passagePdfPages: passage.pages });
      }

      if (skill === 'WRITING' && part === 'TASK_1') {
        const page = pageFromLocator(questionLocator);
        Object.assign(payload, { passageRef: itemBook.file.relativePath, passageSourceId: itemBook.file.sourceId, passageSha256: itemBook.file.sha256, passageLocator: questionLocator, passagePdfPages: [page] });
        Object.assign(provenance, { passageSourceId: itemBook.file.sourceId, passageSha256: itemBook.file.sha256, passageLocator: questionLocator, passagePdfPages: [page] });
      }

      let answer: unknown = {};
      if (skill === 'LISTENING' || skill === 'READING') {
        answer = buildObjectiveAnswerAndProvenance(item, skill, number!, answerPages[skill]!, answerPdfFor(skill), provenance, externalId);
      } else {
        if (!['WRITING', 'SPEAKING'].includes(skill) || !['TASK_1', 'TASK_2', 'PART_1', 'PART_2', 'PART_3'].includes(part)) {
          throw new Error(`${externalId}: prompt part is invalid.`);
        }
        parts[skill as 'WRITING' | 'SPEAKING'].add(part);
      }

      rows.push(exerciseData({
        externalId,
        contentSourceId: itemBook.file.sourceId,
        skill,
        type: isPrompt ? part : `MOCK_${skill}`,
        title: `${candidate.title} · ${skill} · ${suffix}`,
        prompt: item.promptMarkdown,
        payload,
        answer,
        provenance,
      }));
      counts[skill] += 1;
    }
  }

  for (const [skill, count] of Object.entries(expectedCounts)) {
    if (counts[skill] !== count) throw new Error(`${skill}: expected ${count}, found ${counts[skill]}.`);
  }
  if (
    parts.WRITING.size !== 2
    || !parts.WRITING.has('TASK_1')
    || !parts.WRITING.has('TASK_2')
    || parts.SPEAKING.size !== 3
    || !['PART_1', 'PART_2', 'PART_3'].every((part) => parts.SPEAKING.has(part))
  ) {
    throw new Error('Writing/Speaking parts are incomplete.');
  }

  const sourceFiles = [...Array.from(bookRefs.values(), (ref) => ref.file), ...audioFiles.values()];
  return { formId, rows, sourceFiles };
}

/** Verify local source hashes and all 85 exercise contracts (including PAIR_IN_EITHER_ORDER). */
export async function validateCandidateRows(
  formId: string,
  rows: Array<ReturnType<typeof exerciseData>>,
  sourceFiles: CatalogFile[],
): Promise<string[]> {
  const blockers: string[] = [];
  const byId = new Map(sourceFiles.map((file) => [file.sourceId, file]));
  const hashCache = new Map<string, string | null>();
  const fileSha256 = async (file: CatalogFile | undefined): Promise<string | null> => {
    if (!file?.absolutePath) return null;
    if (!hashCache.has(file.sourceId)) {
      const digest = await readFile(file.absolutePath).then((bytes) => createHash('sha256').update(bytes).digest('hex')).catch(() => null);
      hashCache.set(file.sourceId, digest);
    }
    return hashCache.get(file.sourceId)!;
  };

  for (const file of sourceFiles) {
    const observed = await fileSha256(file);
    if (!observed || observed !== file.sha256.toLowerCase()) {
      blockers.push(`${file.sourceId}: file SHA-256 mismatch or unreadable.`);
    }
  }

  const pairGroups = new Map<string, Array<{ id: string; expectedPair: readonly [string, string] }>>();
  for (const row of rows) {
    const payload = JSON.parse(row.payloadJson) as JsonRecord;
    const provenance = JSON.parse(row.provenanceJson) as JsonRecord;
    const answerKey = JSON.parse(row.answerKeyJson) as JsonRecord;
    if (!row.promptMarkdown.trim()) blockers.push(`${row.externalId}: empty prompt`);
    if (payload.formId !== formId) blockers.push(`${row.externalId}: wrong formId`);
    if (provenance.sourceId !== row.contentSourceId || !byId.has(row.contentSourceId)) {
      blockers.push(`${row.externalId}: missing content source`);
    }
    if (row.skill === 'LISTENING' || row.skill === 'READING') {
      if (isPairInEitherOrderMode(answerKey, payload)) {
        const parsed = parsePairInEitherOrderKey(answerKey, payload);
        if (!parsed) {
          blockers.push(`${row.externalId}: invalid PAIR_IN_EITHER_ORDER key`);
        } else {
          const list = pairGroups.get(parsed.pairKey) ?? [];
          list.push({ id: row.externalId, expectedPair: parsed.expectedPair });
          pairGroups.set(parsed.pairKey, list);
        }
      } else {
        const ans = answerKey.answer;
        const values = Array.isArray(ans) ? ans : [ans];
        if (!values.length || !values.every((v) => (typeof v === 'string' ? Boolean(v.trim()) : typeof v === 'number' && Number.isFinite(v)))) {
          blockers.push(`${row.externalId}: invalid answer key`);
        }
      }
    }
    if (row.skill === 'LISTENING') {
      const audio = byId.get(String(payload.audioSourceId ?? ''));
      if (!audio || payload.audioRef !== audio.sourceId || audio.sha256.toLowerCase() !== String(payload.audioSha256 ?? '').toLowerCase()) {
        blockers.push(`${row.externalId}: incomplete audio mapping`);
      }
    } else if (row.skill === 'READING') {
      const passage = byId.get(String(payload.passageSourceId ?? ''));
      if (!passage || passage.sourceId !== provenance.sourceId || passage.sha256.toLowerCase() !== String(payload.passageSha256 ?? '').toLowerCase()) {
        blockers.push(`${row.externalId}: incomplete passage mapping`);
      }
    }
  }

  for (const [pairKey, members] of pairGroups) {
    if (members.length !== 2) {
      blockers.push(`PAIR_IN_EITHER_ORDER group ${pairKey} has ${members.length} members (expected 2).`);
    }
  }

  return [...new Set(blockers)];
}

/** Idempotently upsert a Cambridge Mock form's ContentSources and Exercises inside one transaction. */
export async function importCambridgeMock(
  database: PrismaClient,
  candidatePath: string,
  repoRoot = root,
  options: { dryRun?: boolean } = {},
): Promise<{
  dryRun: boolean;
  formId: string;
  title: string;
  rows: number;
  counts: Record<string, number>;
  sourceFiles: number;
  blockers: string[];
}> {
  const absCandidate = path.isAbsolute(candidatePath) ? candidatePath : path.join(repoRoot, candidatePath);
  const candidate = JSON.parse(await readFile(absCandidate, 'utf8')) as JsonRecord;
  const catalog = JSON.parse(await readFile(path.join(repoRoot, 'content/source_catalog.json'), 'utf8')) as { files: CatalogFile[] };
  const rights = JSON.parse(await readFile(path.join(repoRoot, 'content/rights_override.json'), 'utf8')) as JsonRecord;
  const mapped = mapCandidate(candidate, catalog.files);
  const blockers = await validateCandidateRows(mapped.formId, mapped.rows, mapped.sourceFiles);
  const counts = Object.fromEntries(Object.keys(expectedCounts).map((skill) => [skill, mapped.rows.filter((row) => row.skill === skill).length]));

  if (options.dryRun || blockers.length > 0) {
    return {
      dryRun: Boolean(options.dryRun),
      formId: mapped.formId,
      title: candidate.title,
      rows: mapped.rows.length,
      counts,
      sourceFiles: mapped.sourceFiles.length,
      blockers,
    };
  }

  await database.$transaction(async (tx) => {
    const sourceRows = new Map<string, string>();
    for (const file of mapped.sourceFiles) {
      const rightsData = sourceRights(file, rights);
      const sourceData = {
        title: String(file.fileName ?? path.basename(file.relativePath) ?? file.sourceId),
        sourceKind: String(file.kind ?? 'LOCAL'),
        sourcePath: file.relativePath,
        sha256: file.sha256,
        rightsStatus: rightsData.rightsStatus as never,
        storagePolicy: rightsData.storagePolicy as never,
        licenseName: typeof file.licenseName === 'string' ? file.licenseName : null,
        licenseUrl: typeof file.licenseUrl === 'string' ? file.licenseUrl : null,
        rightsNote: rightsData.rightsNote,
        metadataJson: json({ formId: mapped.formId, localOnly: true, redistribution: candidate.redistribution, source: file }),
      };
      const source = await tx.contentSource.upsert({
        where: { catalogSourceId: file.sourceId },
        create: { catalogSourceId: file.sourceId, ...sourceData },
        update: sourceData,
      });
      sourceRows.set(file.sourceId, source.id);
    }

    for (const row of mapped.rows) {
      const data = { ...row, contentSourceId: sourceRows.get(row.contentSourceId)! };
      await tx.exercise.upsert({
        where: { externalId: row.externalId },
        create: data,
        update: data,
      });
    }
  }, { timeout: 120_000 });

  return {
    dryRun: false,
    formId: mapped.formId,
    title: candidate.title,
    rows: mapped.rows.length,
    counts,
    sourceFiles: mapped.sourceFiles.length,
    blockers: [],
  };
}

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

async function main(): Promise<void> {
  const manifest = argValue('--manifest');
  if (!manifest) {
    throw new Error('Usage: tsx scripts/import_cambridge_mock.ts --manifest <path> [--import --no-backup]');
  }
  const importing = process.argv.includes('--import');
  if (importing && !process.argv.includes('--no-backup')) {
    throw new Error('Import requires both --import and --no-backup (create a verified backup first).');
  }
  const { databaseUrl } = resolveSqliteTarget();
  const database = prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const result = await importCambridgeMock(database, manifest, root, { dryRun: !importing });
  console.log(JSON.stringify(result));
  if (importing && result.blockers.length > 0) {
    throw new Error(`${result.formId} import blocked: ${result.blockers.slice(0, 12).join('; ')}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma?.$disconnect());
}
