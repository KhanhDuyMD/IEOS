import { copyFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient, Skill } from '@prisma/client';

/* eslint-disable @typescript-eslint/no-explicit-any */

type CatalogFile = Record<string, unknown> & { sourceId: string; absolutePath?: string; relativePath?: string; fileName?: string; kind?: string; sha256?: string };

const root = path.resolve(__dirname, '..');
const dbPath = path.join(root, 'data', 'ielts.db');
const prisma = new PrismaClient({ datasources: { db: { url: `file:${dbPath.replace(/\\/g, '/')}` } } });

function json(value: unknown): string { return JSON.stringify(value); }

function catalogMatch(files: CatalogFile[], absolutePath: string): CatalogFile {
  const normalized = path.normalize(absolutePath).toLowerCase();
  const found = files.find((item) => path.normalize(String(item.absolutePath ?? '')).toLowerCase() === normalized);
  if (!found) throw new Error(`Catalog source missing: ${absolutePath}`);
  return found;
}

function exerciseData(input: { externalId: string; contentSourceId: string; skill: Skill; type: string; title: string; prompt: string; payload: unknown; answer: unknown; provenance: unknown }) {
  return {
    externalId: input.externalId,
    contentSourceId: input.contentSourceId,
    skill: input.skill,
    exerciseType: input.type,
    title: input.title,
    promptMarkdown: input.prompt,
    payloadJson: json(input.payload),
    answerKeyJson: json(input.answer),
    difficulty: 5,
    source: 'USER_IMPORTED' as const,
    tagsJson: json(['mock', input.type]),
    rubricJson: '{}',
    provenanceJson: json(input.provenance),
  };
}

async function main(): Promise<void> {
  const dryRun = !process.argv.includes('--import');
  const catalog = JSON.parse(await readFile(path.join(root, 'content/source_catalog.json'), 'utf8')) as { files: CatalogFile[] };
  const rights = JSON.parse(await readFile(path.join(root, 'content/rights_override.json'), 'utf8')) as { rightsStatus: string; storagePolicy: string; basis: string };
  const cambridge = JSON.parse(await readFile(path.join(root, 'content/forms/cambridge-11-test-1-prompts.json'), 'utf8')) as any;
  const writing = JSON.parse(await readFile(path.join(root, 'content/forms/edmicro-ocr-candidates/lessons-writing-task2.json'), 'utf8')) as any;
  const hackers = JSON.parse(await readFile(path.join(root, 'content/forms/edmicro-ocr-candidates/hackers-speaking-part3.json'), 'utf8')) as any;
  const lessonsSpeaking = JSON.parse(await readFile(path.join(root, 'content/forms/edmicro-ocr-candidates/lessons-speaking-part3-promoted.json'), 'utf8')) as any;

  const listening = cambridge.sections.LISTENING.items;
  const reading = cambridge.sections.READING.items;
  if (listening.length !== 40 || reading.length !== 40) throw new Error('Cambridge 11 manifest must contain 40 Listening and 40 Reading items.');
  for (const item of [...listening, ...reading]) {
    if (!item.answer || !item.promptMarkdown) throw new Error(`Incomplete Cambridge item: ${item.id}`);
    if (item.audioRef && !existsSync(path.join('D:\\IELTS', item.audioRef))) throw new Error(`Missing audio: ${item.audioRef}`);
    if (item.passageRef && !existsSync(cambridge.sourcePdf.absolutePath)) throw new Error(`Missing passage source: ${cambridge.sourcePdf.absolutePath}`);
  }
  const writingItems = writing.candidates.filter((item: any) => !item.extraction?.uncertain).slice(0, 2);
  if (writingItems.length !== 2) throw new Error('Need two exact Writing Task 2 candidates.');
  const speakingItems = [
    ...hackers.speakingPart3PromptSets.complete.flatMap((set: any) => set.questions.map((question: any) => ({ set, question }))),
    ...lessonsSpeaking.candidate.questions.map((question: any) => ({ set: lessonsSpeaking.candidate, question })),
  ];
  if (speakingItems.length < 3) throw new Error('Need three verified Speaking Part 3 questions.');

  const cambridgeSource = catalog.files.find((item) => item.sourceId === cambridge.sourcePdf.sourceId);
  if (!cambridgeSource) throw new Error('Cambridge catalog source missing.');
  const writingSource = catalogMatch(catalog.files, writingItems[0].source.path);
  const speakingSources = new Map<string, CatalogFile>();
  for (const item of speakingItems) speakingSources.set(item.set.provenance.absolutePath ?? item.set.provenance.sourcePath, catalogMatch(catalog.files, item.set.provenance.absolutePath ?? item.set.provenance.sourcePath));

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
      payload: { formId: cambridge.formId, section: skill, questionNumber: item.questionNumber, audioRef: item.audioRef, passageRef: item.passageRef, locator: item.provenance.locator },
      answer: { answer: item.answer },
      provenance: { ...item.provenance, sourceId: cambridgeSource.sourceId, sourceSha256: cambridgeSource.sha256, audioSha256: item.audioSha256, passageSha256: item.passageSha256 },
    }));
  }
  for (const item of writingItems) rows.push(exerciseData({
    externalId: `mock:edmicro-writing-task2:${item.id}`,
    contentSourceId: writingSource.sourceId,
    skill: 'WRITING', type: 'TASK_2', title: `Writing Task 2 · ${item.id}`,
    prompt: item.promptText, payload: { formId: 'edmicro-writing-task2', task: 'TASK_2', page: item.source.page, confidence: item.extraction.confidence }, answer: {},
    provenance: { sourceId: writingSource.sourceId, sourcePath: item.source.path, sourceSha256: item.source.sha256, page: item.source.page, method: item.extraction.method },
  }));
  for (const item of speakingItems) {
    const sourceItem = speakingSources.get(item.set.provenance.absolutePath ?? item.set.provenance.sourcePath)!;
    rows.push(exerciseData({
      externalId: `mock:${item.set.id}:${item.question.number ?? item.question.questionNumber}`,
      contentSourceId: sourceItem.sourceId, skill: 'SPEAKING', type: 'PART_3', title: `Speaking Part 3 · ${item.set.topic}`,
      prompt: item.question.promptText ?? item.question.questionText,
      payload: { formId: item.set.id, part: 'PART_3', topic: item.set.topic, questionNumber: item.question.number ?? item.question.questionNumber }, answer: {},
      provenance: item.set.provenance,
    }));
  }
  console.log(JSON.stringify({ dryRun, rows: rows.length, listening: listening.length, reading: reading.length, writing: writingItems.length, speaking: speakingItems.length }));
  if (dryRun) return;

  const backup = `${dbPath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  await copyFile(dbPath, backup);
  await prisma.$transaction(async (tx) => {
    const databaseSourceIds = new Map<string, string>();
    for (const item of [cambridgeSource, writingSource, ...speakingSources.values()]) {
      const row = await tx.contentSource.upsert({ where: { catalogSourceId: item.sourceId }, update: { title: String(item.fileName ?? item.sourceId), sourceKind: String(item.kind ?? 'LOCAL'), sourcePath: String(item.relativePath ?? ''), sha256: item.sha256 ? String(item.sha256) : null, rightsStatus: rights.rightsStatus as never, storagePolicy: rights.storagePolicy as never, rightsNote: rights.basis, metadataJson: json(item) }, create: { catalogSourceId: item.sourceId, title: String(item.fileName ?? item.sourceId), sourceKind: String(item.kind ?? 'LOCAL'), sourcePath: String(item.relativePath ?? ''), sha256: item.sha256 ? String(item.sha256) : null, rightsStatus: rights.rightsStatus as never, storagePolicy: rights.storagePolicy as never, rightsNote: rights.basis, metadataJson: json(item) } });
      databaseSourceIds.set(item.sourceId, row.id);
    }
    for (const row of rows) {
      const data = { ...row, contentSourceId: databaseSourceIds.get(row.contentSourceId) ?? row.contentSourceId };
      await tx.exercise.upsert({ where: { externalId: row.externalId }, update: data, create: data });
    }
  }, { timeout: 120_000 });
  console.log(JSON.stringify({ imported: rows.length, backup }));
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
