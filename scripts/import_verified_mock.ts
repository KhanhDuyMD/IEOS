import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient, Skill } from '@prisma/client';
import { resolveSqliteTarget } from '../apps/server/src/db/sqlite-target';

/* eslint-disable @typescript-eslint/no-explicit-any */

type CatalogFile = Record<string, unknown> & { sourceId: string; absolutePath?: string; relativePath?: string; fileName?: string; kind?: string; sha256?: string };

const root = path.resolve(__dirname, '..');
const { databaseFilePath: dbPath, databaseUrl } = resolveSqliteTarget();
const authoredSourceId = 'user-authored:ielts-compass';
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

function json(value: unknown): string { return JSON.stringify(value); }

export function backupSqliteDatabase(sourcePath: string, destinationPath: string): void {
  const python = process.platform === 'win32' ? 'py' : 'python3';
  const pythonArgs = process.platform === 'win32' ? ['-3'] : [];
  execFileSync(python, [...pythonArgs, path.join(root, 'scripts', 'backup_sqlite.py'), sourcePath, destinationPath], { cwd: root, stdio: 'inherit' });
}

function safeAuthoredPath(repoRoot: string, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.replaceAll('\\', '/');
  if (normalized.startsWith('/') || normalized.split('/').includes('..') || !normalized.startsWith('content/derived/')) return null;
  const resolved = path.resolve(repoRoot, normalized);
  const relative = path.relative(repoRoot, resolved);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? resolved : null;
}

export function exerciseData(input: { externalId: string; contentSourceId: string; skill: Skill; type: string; title: string; prompt: string; payload: Record<string, unknown>; practiceOnly?: boolean; answer: unknown; provenance: unknown }) {
  return {
    externalId: input.externalId,
    contentSourceId: input.contentSourceId,
    skill: input.skill,
    exerciseType: input.type,
    title: input.title,
    promptMarkdown: input.prompt,
    payloadJson: json({ ...input.payload, ...(input.practiceOnly ? { practiceOnly: true } : {}) }),
    answerKeyJson: json(input.answer),
    difficulty: 5,
    source: 'USER_IMPORTED' as const,
    tagsJson: json(['mock', input.type]),
    rubricJson: '{}',
    provenanceJson: json(input.provenance),
  };
}

export async function importBlockers(rows: Array<ReturnType<typeof exerciseData>>, files: CatalogFile[], repoRoot = root): Promise<string[]> {
  const required = { LISTENING: 40, READING: 40, WRITING: 2, SPEAKING: 3 } as const;
  const counts = { LISTENING: 0, READING: 0, WRITING: 0, SPEAKING: 0 };
  const parts = { WRITING: new Set<string>(), SPEAKING: new Set<string>() };
  const formIds = new Set<string>();
  const externalIds = new Set<string>();
  const byId = new Map(files.map((file) => [file.sourceId, file]));
  const observedHashes = new Map<string, Promise<string | null>>();
  const observedPathHashes = new Map<string, Promise<string | null>>();
  const blockers: string[] = [];
  const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
  const hasAnswer = (value: unknown): boolean => typeof value === 'string' ? Boolean(value.trim()) : typeof value === 'number' && Number.isFinite(value);
  const sourceHash = (source: CatalogFile | undefined): Promise<string | null> => {
    if (!source?.absolutePath) return Promise.resolve(null);
    if (!observedHashes.has(source.sourceId)) observedHashes.set(source.sourceId, readFile(source.absolutePath).then((bytes) => createHash('sha256').update(bytes).digest('hex')).catch(() => null));
    return observedHashes.get(source.sourceId)!;
  };
  const pathHash = (sourcePath: string): Promise<string | null> => {
    if (!observedPathHashes.has(sourcePath)) observedPathHashes.set(sourcePath, readFile(sourcePath).then((bytes) => createHash('sha256').update(bytes).digest('hex')).catch(() => null));
    return observedPathHashes.get(sourcePath)!;
  };

  for (const row of rows) {
    counts[row.skill] += 1;
    const payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
    const provenance = JSON.parse(row.provenanceJson) as Record<string, unknown>;
    const formId = typeof payload.formId === 'string' ? payload.formId.trim() : '';
    if (formId) formIds.add(formId);
    if (isPracticeOnly(payload)) blockers.push(`${row.externalId}: practiceOnly item`);
    if (!row.promptMarkdown.trim()) blockers.push(`${row.externalId}: missing prompt`);
    const source = byId.get(row.contentSourceId);
    const authored = row.contentSourceId === authoredSourceId;
    const authoredFilePath = authored ? safeAuthoredPath(repoRoot, provenance.sourcePath) : null;
    const locator = provenance.locator ?? provenance.locators ?? provenance.page ?? provenance.pdfPage ?? provenance.section;
    const observedSourceHash = source ? await sourceHash(source) : authoredFilePath ? await pathHash(authoredFilePath) : null;
    const authoredRightsValid = !authored || provenance.rightsStatus === 'USER_OWNED' && provenance.storagePolicy === 'FULL_TEXT_ALLOWED';
    if ((!source && !authored) || authored && !authoredFilePath || !authoredRightsValid || provenance.sourceId !== row.contentSourceId || !isHash(provenance.sourceSha256) || !locator || !(source?.relativePath || authoredFilePath) || observedSourceHash !== String(provenance.sourceSha256).toLowerCase() || source?.sha256 && source.sha256.toLowerCase() !== String(provenance.sourceSha256).toLowerCase()) blockers.push(`${row.externalId}: incomplete source/hash/locator provenance`);
    if (externalIds.has(row.externalId)) blockers.push(`${row.externalId}: duplicate question ID`);
    externalIds.add(row.externalId);
    if (row.skill === 'LISTENING' || row.skill === 'READING') {
      const answer = (JSON.parse(row.answerKeyJson) as Record<string, unknown>).answer;
      const answers = Array.isArray(answer) ? answer : [answer];
      if (!answers.length || !answers.every(hasAnswer)) blockers.push(`${row.externalId}: invalid answer key`);
      const answerEvidence = provenance.answerKey && typeof provenance.answerKey === 'object' && !Array.isArray(provenance.answerKey)
        ? provenance.answerKey as Record<string, unknown>
        : {};
      const normalize = (value: unknown) => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
      const answerKeyText = normalize(provenance.answerKeyText);
      const mappedPathValue = typeof answerEvidence.sourcePath === 'string' ? answerEvidence.sourcePath.trim() : '';
      const sourcePathValue = typeof source?.relativePath === 'string' ? source.relativePath.trim() : '';
      const mappedPath = mappedPathValue ? path.posix.normalize(mappedPathValue.replaceAll('\\', '/')).toLowerCase() : '';
      const sourcePath = sourcePathValue ? path.posix.normalize(sourcePathValue.replaceAll('\\', '/')).toLowerCase() : '';
      const answerPage = typeof answerEvidence.pdfPage === 'number' ? answerEvidence.pdfPage : Number.NaN;
      const answerQuestion = typeof answerEvidence.question === 'number' ? answerEvidence.question : Number.NaN;
      const payloadQuestion = typeof payload.questionNumber === 'number' ? payload.questionNumber : Number.NaN;
      const answerLocator = typeof answerEvidence.locator === 'string' ? answerEvidence.locator.trim() : '';
      const matchesAnswerKey = (candidates: unknown[], keyText: string): boolean => {
        if (!keyText) return false;
        const normalizedAnswers = candidates.map(normalize).filter(Boolean);
        if (!normalizedAnswers.length) return false;
        if (normalizedAnswers.some((val) => val === keyText)) return true;
        const parenMatch = /^([^(]+)\(([^)]+)\)$/.exec(keyText);
        if (parenMatch) {
          const base = parenMatch[1].trim();
          const suffix = parenMatch[2].trim();
          const expanded = [base, `${base}${suffix}`].map(normalize);
          const expectedSet = new Set(expanded);
          const answerSet = new Set(normalizedAnswers);
          return expectedSet.size === expanded.length &&
            answerSet.size === normalizedAnswers.length &&
            expectedSet.size === answerSet.size &&
            expanded.every((item) => answerSet.has(item));
        }
        if (keyText.includes('/')) {
          const parts = keyText.split('/').map((s) => normalize(s)).filter(Boolean);
          const expectedSet = new Set(parts);
          const answerSet = new Set(normalizedAnswers);
          return parts.length > 1 &&
            expectedSet.size === parts.length &&
            answerSet.size === normalizedAnswers.length &&
            expectedSet.size === answerSet.size &&
            parts.every((item) => answerSet.has(item));
        }
        return false;
      };
      if (
        provenance.answerKeyVerification !== 'PASS'
        || answerEvidence.sourceId !== row.contentSourceId
        || answerEvidence.pdfPage !== provenance.answerKeyPage
        || !sourcePath
        || mappedPath !== sourcePath
        || !Number.isInteger(answerPage)
        || answerPage < 1
        || !Number.isInteger(answerQuestion)
        || !Number.isInteger(payloadQuestion)
        || payloadQuestion < 1
        || answerQuestion !== payloadQuestion
        || !new RegExp(`^pdf-page=${answerPage};question=${answerQuestion}$`, 'i').test(answerLocator)
        || !answerKeyText
        || !matchesAnswerKey(answers, answerKeyText)
      ) blockers.push(`${row.externalId}: answer key lacks matching source/page/question/text evidence`);
    }
    if (row.skill === 'LISTENING') {
      const audio = byId.get(String(payload.audioSourceId ?? ''));
      if (typeof payload.audioRef !== 'string' || !audio || (payload.audioRef !== audio.sourceId && audio.relativePath?.replaceAll('\\', '/') !== payload.audioRef.replaceAll('\\', '/')) || !isHash(payload.audioSha256) || await sourceHash(audio) !== String(payload.audioSha256).toLowerCase()) blockers.push(`${row.externalId}: incomplete audio mapping`);
    } else if (row.skill === 'READING') {
      const passage = byId.get(String(payload.passageSourceId ?? ''));
      if (typeof payload.passageRef !== 'string' || !passage || passage.sourceId !== provenance.sourceId || !isHash(payload.passageSha256) || await sourceHash(passage) !== String(payload.passageSha256).toLowerCase()) blockers.push(`${row.externalId}: incomplete passage mapping`);
    } else {
      const part = row.skill === 'WRITING' ? payload.task : payload.part;
      if (typeof part === 'string') parts[row.skill].add(part);
    }
    if (!formId) blockers.push(`${row.externalId}: missing form ID`);
  }
  for (const [skill, count] of Object.entries(required) as Array<[Skill, number]>) {
    if (counts[skill] !== count) blockers.push(`${skill}: expected ${count}, found ${counts[skill]}`);
  }
  if (formIds.size !== 1 || rows.some((row) => !formIds.has(String((JSON.parse(row.payloadJson) as Record<string, unknown>).formId ?? '')))) blockers.push('Questions do not map to one form ID.');
  if (parts.WRITING.size !== 2 || !parts.WRITING.has('TASK_1') || !parts.WRITING.has('TASK_2')) blockers.push('Writing tasks are incomplete.');
  if (parts.SPEAKING.size !== 3 || !['PART_1', 'PART_2', 'PART_3'].every((part) => parts.SPEAKING.has(part))) blockers.push('Speaking parts are incomplete.');
  return [...new Set(blockers)];
}

function isPracticeOnly(...contexts: unknown[]): boolean {
  return contexts.some((context) => {
    if (!context || typeof context !== 'object') return false;
    const record = context as Record<string, unknown>;
    const nested = record.payload;
    return record.practiceOnly === true || Boolean(nested && typeof nested === 'object' && (nested as Record<string, unknown>).practiceOnly === true);
  });
}

async function main(): Promise<void> {
  const dryRun = !process.argv.includes('--import');
  const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8')) as { files: CatalogFile[] };
  const cambridge = JSON.parse(await readFile(path.join(root, 'content/forms/cambridge-11-test-1-prompts.json'), 'utf8')) as any;
  const composite = JSON.parse(await readFile(path.join(root, 'content/forms/ieos-composite-mock-1.json'), 'utf8')) as any;
  const openCatalog = JSON.parse(await readFile(path.join(root, 'content/open_source_catalog.json'), 'utf8')) as any;
  const rightsOverride = JSON.parse(await readFile(path.join(root, 'content/rights_override.json'), 'utf8')) as any;
  if (composite.schemaVersion !== 'ieos-composite-mock-v1' || composite.baseFormId !== cambridge.formId || composite.formId === cambridge.formId) throw new Error('Composite form manifest identity is invalid.');
  const authoredSource = openCatalog.sources?.find((item: any) => item.sourceId === authoredSourceId);
  if (!authoredSource || authoredSource.rightsStatus !== 'USER_OWNED' || authoredSource.storagePolicy !== 'FULL_TEXT_ALLOWED' || composite.authoredSourceRightsStatus !== authoredSource.rightsStatus || composite.authoredSourceStoragePolicy !== authoredSource.storagePolicy) throw new Error('IEOS original content rights are not verified by the open-source catalog.');

  const listening = cambridge.sections.LISTENING.items;
  const reading = cambridge.sections.READING.items;
  if (listening.length !== 40 || reading.length !== 40) throw new Error('Cambridge 11 manifest must contain 40 Listening and 40 Reading items.');
  for (const item of [...listening, ...reading]) {
    if (!item.answer || !item.promptMarkdown) throw new Error(`Incomplete Cambridge item: ${item.id}`);
    if (item.audioRef && !existsSync(path.join('D:\\IELTS', item.audioRef))) throw new Error(`Missing audio: ${item.audioRef}`);
    if (item.passageRef && !existsSync(cambridge.sourcePdf.absolutePath)) throw new Error(`Missing passage source: ${cambridge.sourcePdf.absolutePath}`);
  }
  const cambridgeSource = catalog.files.find((item) => item.sourceId === cambridge.sourcePdf.sourceId);
  if (!cambridgeSource) throw new Error('Cambridge catalog source missing.');
  const answerVerification = cambridge.verification;
  const answerSource = cambridge.answerKey;
  const answerSourceHash = typeof answerSource?.sourceSha256 === 'string' ? answerSource.sourceSha256.toLowerCase() : '';
  const catalogSourceHash = typeof cambridgeSource.sha256 === 'string' ? cambridgeSource.sha256.toLowerCase() : '';
  if (
    answerVerification?.status !== 'PASS'
    || answerVerification.answersPresent !== true
    || answerVerification.provenanceVerified !== true
    || answerVerification.checkedItems?.LISTENING !== listening.length
    || answerVerification.checkedItems?.READING !== reading.length
    || answerSource?.sourceId !== cambridgeSource.sourceId
    || answerSource?.sourcePath !== cambridgeSource.relativePath
    || !catalogSourceHash
    || answerSourceHash !== catalogSourceHash
  ) throw new Error('Cambridge answer-key verification does not match its source manifest.');
  const stimulusSources = new Map<string, CatalogFile>();
  for (const item of listening) {
    const audio = cambridge.audio?.[item.audioRef];
    const source = catalog.files.find((file) => file.sourceId === audio?.sourceId);
    if (source) stimulusSources.set(source.sourceId, { ...source, catalogSha256: source.sha256 ?? null, sha256: typeof audio?.sha256 === 'string' ? audio.sha256 : source.sha256 });
  }
  const rows: Array<ReturnType<typeof exerciseData>> = [];
  for (const item of [...listening, ...reading]) {
    const skill = item.skill as Skill;
    rows.push(exerciseData({
      externalId: `mock:cambridge-11-test-1:${skill}:${item.questionNumber}`,
      contentSourceId: cambridgeSource.sourceId,
      skill,
      type: `MOCK_${skill}`,
      title: `Cambridge 11 Test 1 ${skill} Q${item.questionNumber}`,
      prompt: item.promptMarkdown,
      payload: { formId: composite.formId, formTitle: composite.title, sourceFormId: cambridge.formId, section: skill, questionNumber: item.questionNumber, audioRef: item.audioRef, audioSourceId: item.audioSourceId, audioSha256: item.audioSha256, passageRef: item.passageRef, passageSourceId: item.passageSourceId, passageSha256: item.passageSha256, locator: item.provenance.locator },
      practiceOnly: isPracticeOnly(cambridge, cambridge.sections[skill], item),
      answer: { answer: item.answer },
      provenance: { ...item.provenance, sourceId: cambridgeSource.sourceId, sourceSha256: cambridgeSource.sha256, audioSha256: item.audioSha256, passageSha256: item.passageSha256, answerKey: item.answerKey, answerKeyText: item.answerKeyText, answerKeyVerification: cambridge.verification.status, answerKeyPage: cambridge.answerKey.pdfPages[skill] },
    }));
  }
  const authoredItems = composite.items as Array<{ skill: Skill; part: string; sourcePath: string; sourceSha256: string; exerciseId: string }>;
  if (authoredItems.length !== 5 || authoredItems.filter((item) => item.skill === 'WRITING').length !== 2 || authoredItems.filter((item) => item.skill === 'SPEAKING').length !== 3) throw new Error('Composite manifest must contain exactly two Writing and three Speaking prompts.');
  for (const item of authoredItems) {
    const sourcePath = safeAuthoredPath(root, item.sourcePath);
    if (!sourcePath) throw new Error(`Unsafe IEOS source path: ${item.sourcePath}`);
    const bytes = await readFile(sourcePath);
    const observedHash = createHash('sha256').update(bytes).digest('hex');
    if (observedHash !== item.sourceSha256.toLowerCase()) throw new Error(`IEOS prompt file SHA-256 mismatch: ${item.sourcePath}`);
    const lesson = JSON.parse(bytes.toString('utf8')) as any;
    const exercise = lesson.exercises?.find((candidate: any) => candidate.id === item.exerciseId);
    const metadata = exercise?.metadata;
    const sourceEvidence = metadata?.source;
    const sourcePart = typeof metadata?.part === 'string' ? metadata.part : '';
    if (
      !exercise
      || !Array.isArray(lesson.provenance?.sourceIds)
      || !lesson.provenance.sourceIds.includes(authoredSourceId)
      || lesson.provenance.rightsStatus !== 'USER_OWNED'
      || lesson.provenance.storagePolicy !== 'FULL_TEXT_ALLOWED'
      || !Array.isArray(lesson.skills)
      || !lesson.skills.includes(item.skill)
      || isPracticeOnly(lesson, exercise)
      || !exercise.prompt?.trim()
      || metadata?.skill !== item.skill
      || !sourceEvidence?.locator?.trim()
      || sourceEvidence.sourceId !== authoredSourceId
      || !sourcePart.startsWith(item.part)
      || !['writing-prompt', 'speaking-prompt'].includes(exercise.type)
    ) throw new Error(`IEOS prompt mapping is incomplete or ineligible: ${item.exerciseId}`);
    rows.push(exerciseData({
      externalId: `mock:${composite.formId}:${item.skill}:${item.part}`,
      contentSourceId: authoredSourceId,
      skill: item.skill,
      type: item.part,
      title: `${composite.title} · ${item.part}`,
      prompt: exercise.prompt,
      payload: { formId: composite.formId, formTitle: composite.title, ...(item.skill === 'WRITING' ? { task: item.part } : { part: item.part }), originalExerciseId: item.exerciseId },
      practiceOnly: false,
      answer: {},
      provenance: { sourceId: authoredSourceId, sourceSha256: observedHash, sourcePath: item.sourcePath, locator: `${sourceEvidence.locator};exercise=${item.exerciseId}`, originalExerciseId: item.exerciseId, rightsStatus: authoredSource.rightsStatus, storagePolicy: authoredSource.storagePolicy },
    }));
  }
  const blockers = await importBlockers(rows, catalog.files, root);
  console.log(JSON.stringify({ dryRun, formId: composite.formId, title: composite.title, rows: rows.length, listening: listening.length, reading: reading.length, writing: authoredItems.filter((item) => item.skill === 'WRITING').length, speaking: authoredItems.filter((item) => item.skill === 'SPEAKING').length, readyForImport: blockers.length === 0, blockers }));
  if (dryRun) return;
  if (blockers.length) throw new Error(`Mock import blocked: ${blockers.slice(0, 12).join('; ')}`);

  let backup: string | null = null;
  if (!process.argv.includes('--no-backup')) {
    backup = `${dbPath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    backupSqliteDatabase(dbPath, backup);
  }
  await prisma.$transaction(async (tx) => {
    const databaseSourceIds = new Map<string, string>();
    for (const item of [cambridgeSource, ...stimulusSources.values()]) {
      const inRightsScope = Array.isArray(rightsOverride.scopeRoots) && rightsOverride.scopeRoots.includes(item.rootId);
      const sourceData = {
        title: String(item.fileName ?? item.sourceId),
        sourceKind: String(item.kind ?? 'LOCAL'),
        sourcePath: String(item.relativePath ?? ''),
        sha256: item.sha256 ? String(item.sha256) : null,
        rightsStatus: String(item.rightsStatus ?? (inRightsScope ? rightsOverride.rightsStatus : 'UNKNOWN')) as never,
        storagePolicy: String(item.storagePolicy ?? (inRightsScope ? rightsOverride.storagePolicy : 'DERIVED_ONLY')) as never,
        licenseName: typeof item.licenseName === 'string' ? item.licenseName : null,
        licenseUrl: typeof item.licenseUrl === 'string' ? item.licenseUrl : null,
        rightsNote: typeof item.rightsNote === 'string' ? item.rightsNote : inRightsScope ? String(rightsOverride.basis) : null,
        metadataJson: json(item),
      };
      const row = await tx.contentSource.upsert({ where: { catalogSourceId: item.sourceId }, update: sourceData, create: { catalogSourceId: item.sourceId, ...sourceData } });
      databaseSourceIds.set(item.sourceId, row.id);
    }
    const authoredRow = await tx.contentSource.upsert({
      where: { catalogSourceId: authoredSourceId },
      update: { rightsStatus: 'USER_OWNED' as never, storagePolicy: 'FULL_TEXT_ALLOWED' as never, metadataJson: json(authoredSource) },
      create: { catalogSourceId: authoredSourceId, title: String(authoredSource.title), sourceKind: 'USER_AUTHORED', sourcePath: authoredSourceId, rightsStatus: 'USER_OWNED' as never, storagePolicy: 'FULL_TEXT_ALLOWED' as never, licenseName: String(authoredSource.licenseName ?? 'User-owned original content'), rightsNote: 'Local original content; redistribution forbidden.', metadataJson: json(authoredSource) },
    });
    databaseSourceIds.set(authoredSourceId, authoredRow.id);
    for (const row of rows) {
      const data = { ...row, contentSourceId: databaseSourceIds.get(row.contentSourceId) ?? row.contentSourceId };
      await tx.exercise.upsert({ where: { externalId: row.externalId }, update: data, create: data });
    }
  }, { timeout: 120_000 });
  console.log(JSON.stringify({ imported: rows.length, formId: composite.formId, backup }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
