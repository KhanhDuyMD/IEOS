import { createHash, randomInt } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { MockPart, MockQuestionSnapshot, MockReadinessSnapshot, MockSessionOptions, MockSkill, MockStimulusRef } from '@ielts/shared';
import { isPairInEitherOrderMode, parsePairInEitherOrderKey } from '@ielts/core';
import { mockSkills } from '@ielts/shared';
import {
  durationSeconds, isRecord, mockExerciseSnapshotSchema, mockExerciseSnapshotsSchema, mockMediaCatalogSchema, mockMediaRootIds,
  MockServiceError, parseJson, partOrder, prismaMockSkills, requiredBySkill, requiredPartsBySkill, userAuthoredMockSourceId,
  type MockExercise, type MockForm, type MockMetadata,
} from './mock-types';

export function refsFrom(record: Record<string, unknown>, kind: 'AUDIO' | 'PASSAGE'): string[] {
  const keys = kind === 'AUDIO' ? ['audioRef', 'audioPath', 'audioFile', 'audio'] : ['passageRef', 'passagePath', 'passageId'];
  const refs: string[] = [];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) refs.push(value.trim());
    if (isRecord(value)) {
      for (const nestedKey of ['ref', 'path', 'file', 'id']) {
        const nested = value[nestedKey];
        if (typeof nested === 'string' && nested.trim()) refs.push(nested.trim());
      }
    }
  }
  return refs;
}

export function catalogRelativePdf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized) || normalized.split('/').some((segment) => segment === '.' || segment === '..') || !/\.pdf$/i.test(normalized)) return null;
  return normalized;
}

export function catalogSourceId(value: unknown): string | null {
  return typeof value === 'string' && /^src-[a-z0-9]+$/i.test(value.trim()) ? value.trim() : null;
}

export function passageRefs(payload: Record<string, unknown>, provenance: Record<string, unknown>): string[] {
  const explicitPath = [payload, provenance]
    .flatMap((record) => refsFrom(record, 'PASSAGE'))
    .map(catalogRelativePdf)
    .find((ref): ref is string => ref !== null);
  if (explicitPath) return [explicitPath];

  const sourcePaths = [payload.sourcePath, payload.relativePath, provenance.sourcePath, provenance.relativePath];
  const catalogPath = sourcePaths.map(catalogRelativePdf).find((ref): ref is string => ref !== null);
  if (catalogPath) return [catalogPath];
  const hasPdfEvidence = sourcePaths.some((value) => typeof value === 'string' && /\.pdf$/i.test(value.trim()));
  if (!hasPdfEvidence) return [];
  const sourceId = catalogSourceId(provenance.sourceId) ?? catalogSourceId(payload.sourceId);
  return sourceId ? [sourceId] : [];
}

export function stimulusRefs(exercise: MockExercise): MockStimulusRef[] {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const records = [payload, provenance, ...(isRecord(payload.stimulus) ? [payload.stimulus] : [])];
  const refs: MockStimulusRef[] = [];
  for (const kind of ['AUDIO', 'PASSAGE'] as const) {
    const candidates = kind === 'PASSAGE' ? passageRefs(payload, provenance) : records.flatMap((record) => refsFrom(record, kind));
    for (const ref of candidates) {
      if (!refs.some((item) => item.kind === kind && item.ref === ref)) refs.push({ kind, ref });
    }
  }
  return refs;
}

export function exercisePart(exercise: MockExercise): MockPart | null {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const hints = [payload.part, payload.task, payload.section, provenance.part, exercise.exerciseType, exercise.title]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toUpperCase()
    .replace(/[_-]/g, ' ');
  const match = hints.match(/TASK\s*([12])|PART\s*([123])/);
  if (!match) return null;
  if (match[1]) return `TASK_${match[1]}` as MockPart;
  return `PART_${match[2]}` as MockPart;
}

export function hasAnswerKey(exercise: MockExercise): boolean {
  const raw = parseJson<Record<string, unknown>>(exercise.answerKeyJson, {});
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  if (isPairInEitherOrderMode(raw, payload)) {
    return parsePairInEitherOrderKey(raw, payload) !== null;
  }
  const value = raw.answer ?? raw.answers ?? raw.acceptedAnswers;
  const values = Array.isArray(value) ? value : [value];
  return values.length > 0 && values.every((item) => typeof item === 'string' ? Boolean(item.trim()) : typeof item === 'number' && Number.isFinite(item));
}

export function normalizeAnswer(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function slashAlternatives(value: string): string[] {
  const parts = value.split('/').map((part) => part.trim());
  if (parts.length > 2 && !/\s/.test(value)) return parts;
  if (parts.length !== 2) return [value];
  const left = parts[0];
  const right = parts[1];
  if (!left || !right) return [value];
  const leftWords = left.split(/\s+/);
  const rightWords = right.split(/\s+/);
  if (leftWords.length === 1 && rightWords.length > 1) return [`${left} ${rightWords.slice(1).join(' ')}`, right];
  if (leftWords.length > 1 && rightWords.length === 1) return [left, `${leftWords.slice(0, -1).join(' ')} ${right}`];
  return [left, right];
}

export function optionalAnswerFragments(value: string): string[] {
  // shortcut: expansion grows exponentially with optional groups; use pattern matching if source keys gain many groups.
  const match = value.match(/\(([^()]*)\)/);
  return match
    ? [...optionalAnswerFragments(value.replace(match[0], match[1] ?? '')), ...optionalAnswerFragments(value.replace(match[0], ''))]
    : [value];
}

export function answerAlternatives(value: string): string[] {
  return value.split(/\s+\/\s+|\s+or\s+/i).flatMap((part) => optionalAnswerFragments(part.trim())
    .flatMap((alternative) => alternative.includes('/') ? slashAlternatives(alternative) : [alternative]))
    .map(normalizeAnswer).filter(Boolean);
}

export function answerKeyValues(exercise: MockExercise): string[] {
  const raw = parseJson<Record<string, unknown>>(exercise.answerKeyJson, {});
  const value = raw.answer ?? raw.answers ?? raw.acceptedAnswers;
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => {
    if (typeof item === 'string') return answerAlternatives(item);
    if (typeof item === 'number') return [normalizeAnswer(String(item))];
    return [];
  });
}
export function eligible(exercise: MockExercise, skill: MockSkill): boolean {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  if (payload.practiceOnly === true || isRecord(payload.payload) && payload.payload.practiceOnly === true) return false;
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const hash = provenance.sourceSha256 ?? provenance.sha256 ?? provenance.sourceHash;
  const locator = provenance.locator ?? provenance.locators ?? provenance.page ?? provenance.pdfPage ?? provenance.section;
  const sourceId = String(provenance.sourceId ?? '');
  const sourceIdValid = /^src-[a-z0-9]+$/i.test(sourceId) || sourceId === userAuthoredMockSourceId && provenance.rightsStatus === 'USER_OWNED' && provenance.storagePolicy === 'FULL_TEXT_ALLOWED';
  if (!exercise.promptMarkdown.trim() || !exerciseFormId(exercise) || !sourceIdValid || !/^[0-9a-f]{64}$/i.test(String(hash ?? '')) || !locator || !(provenance.sourcePath || provenance.relativePath)) return false;
  if (skill === 'LISTENING') {
    // ponytail: keep legacy rows with persisted audio hash eligible; backfill audioSourceId on verified re-import.
    return hasAnswerKey(exercise) && stimulusRefs(exercise).some((ref) => ref.kind === 'AUDIO')
      && /^[0-9a-f]{64}$/i.test(String(payload.audioSha256 ?? provenance.audioSha256 ?? ''));
  }
  if (skill === 'READING') {
    return hasAnswerKey(exercise) && stimulusRefs(exercise).some((ref) => ref.kind === 'PASSAGE')
      && /^src-[a-z0-9]+$/i.test(String(payload.passageSourceId ?? provenance.passageSourceId ?? provenance.sourceId ?? ''))
      && /^[0-9a-f]{64}$/i.test(String(payload.passageSha256 ?? provenance.passageSha256 ?? provenance.sourceSha256 ?? ''));
  }
  return exercisePart(exercise) !== null;
}

export function exerciseFormId(exercise: MockExercise): string | null {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  for (const record of [payload, provenance]) {
    for (const key of ['formId', 'form']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return null;
}

export function isGeneralTraining(exercise: MockExercise): boolean {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  return /general(?:[-_\s]+training|training)|\bGT\b/i.test([
    exercise.title,
    JSON.stringify(payload),
    JSON.stringify(provenance),
  ].join(' '));
}

export function exerciseDifficulty(exercise: MockExercise): number {
  return Number.isFinite(exercise.difficulty) ? exercise.difficulty! : 5;
}

export function sameForm(exercise: MockExercise, formId: string | undefined): boolean {
  if (!formId) return true;
  const normalized = formId.trim().toLowerCase().replaceAll('_', '-');
  if (normalized === 'academic') return !isGeneralTraining(exercise);
  if (normalized === 'general-training') return isGeneralTraining(exercise);
  return exerciseFormId(exercise)?.toLowerCase() === normalized;
}

export function secureRandom(): number {
  return randomInt(0, 2_147_483_647) / 2_147_483_647;
}

export function shuffle<T>(items: readonly T[], random: () => number = secureRandom): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex]!, shuffled[index]!];
  }
  return shuffled;
}

export function chooseByDifficulty(candidates: MockExercise[], count: number, difficulty: number | undefined, random: () => number): MockExercise[] {
  if (difficulty === undefined) return shuffle(candidates, random).slice(0, count).sort(sortExercises);
  const ranked = [...candidates].sort((left, right) => Math.abs(exerciseDifficulty(left) - difficulty) - Math.abs(exerciseDifficulty(right) - difficulty));
  const selected: MockExercise[] = [];
  for (let index = 0; index < ranked.length && selected.length < count;) {
    const distance = Math.abs(exerciseDifficulty(ranked[index]!) - difficulty);
    const group: MockExercise[] = [];
    while (index < ranked.length && Math.abs(exerciseDifficulty(ranked[index]!) - difficulty) === distance) {
      group.push(ranked[index]!);
      index += 1;
    }
    selected.push(...shuffle(group, random).slice(0, count - selected.length));
  }
  return selected.sort(sortExercises);
}

export function sortExercises(left: MockExercise, right: MockExercise): number {
  const leftPart = exercisePart(left);
  const rightPart = exercisePart(right);
  const leftRank = leftPart ? partOrder.indexOf(leftPart) : partOrder.length;
  const rightRank = rightPart ? partOrder.indexOf(rightPart) : partOrder.length;
  return leftRank - rightRank || left.id.localeCompare(right.id);
}

export function hasRequiredStimulus(exercise: MockExercise, skill: MockSkill): boolean {
  const kind = skill === 'LISTENING' ? 'AUDIO' : skill === 'READING' ? 'PASSAGE' : null;
  return kind === null || stimulusRefs(exercise).some((ref) => ref.kind === kind);
}

export function orderMockCandidates(exercises: MockExercise[], skill: MockSkill): MockExercise[] {
  return [...exercises].sort((left, right) => Number(hasRequiredStimulus(right, skill)) - Number(hasRequiredStimulus(left, skill)) || sortExercises(left, right));
}

export function selectRequiredExercises(candidates: Record<MockSkill, MockExercise[]>, skill: MockSkill, options: MockSessionOptions, random: () => number): MockExercise[] {
  const parts = requiredPartsBySkill[skill];
  if (parts) return parts.flatMap((part) => chooseByDifficulty(candidates[skill].filter((exercise) => exercisePart(exercise) === part), 1, options.difficulty, random));
  return chooseByDifficulty(candidates[skill].filter((exercise) => hasRequiredStimulus(exercise, skill)), requiredBySkill[skill], options.difficulty, random);
}

export async function loadExercises(prisma: PrismaClient): Promise<MockExercise[]> {
  return prisma.exercise.findMany({
    where: { source: 'USER_IMPORTED', skill: { in: prismaMockSkills } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, skill: true, exerciseType: true, title: true, promptMarkdown: true, payloadJson: true, answerKeyJson: true, difficulty: true, provenanceJson: true },
  });
}

export function candidatesBySkill(exercises: MockExercise[], options: MockSessionOptions): Record<MockSkill, MockExercise[]> {
  const eligibleExercises = exercises.filter((item) => sameForm(item, options.formId ?? options.form) && eligible(item, item.skill as MockSkill));
  const groups = new Map<string, MockExercise[]>();
  for (const item of eligibleExercises) {
    const formId = exerciseFormId(item);
    if (formId) groups.set(formId, [...(groups.get(formId) ?? []), item]);
  }
  const score = (items: MockExercise[]) => mockSkills.reduce((total, skill) => {
    const candidates = items.filter((item) => item.skill === skill);
    const parts = requiredPartsBySkill[skill];
    return total + (parts ? parts.filter((part) => candidates.some((item) => exercisePart(item) === part)).length : Math.min(requiredBySkill[skill], candidates.length));
  }, 0);
  const matching = [...groups.entries()].sort(([leftId, left], [rightId, right]) => score(right) - score(left) || leftId.localeCompare(rightId))[0]?.[1] ?? [];
  return {
    LISTENING: orderMockCandidates(matching.filter((item) => item.skill === 'LISTENING' && eligible(item, 'LISTENING')), 'LISTENING'),
    READING: orderMockCandidates(matching.filter((item) => item.skill === 'READING' && eligible(item, 'READING')), 'READING'),
    WRITING: matching.filter((item) => item.skill === 'WRITING' && eligible(item, 'WRITING')).sort(sortExercises),
    SPEAKING: matching.filter((item) => item.skill === 'SPEAKING' && eligible(item, 'SPEAKING')).sort(sortExercises),
  };
}
export function evaluateReadiness(exercises: MockExercise[], options: MockSessionOptions = {}): { snapshot: MockReadinessSnapshot; candidates: Record<MockSkill, MockExercise[]> } {
  const candidates = candidatesBySkill(exercises, options);
  const sections = mockSkills.map((skill) => {
    const items = candidates[skill];
    const selected = selectRequiredExercises(candidates, skill, options, () => 0);
    const required = requiredBySkill[skill];
    const refs = items.flatMap(stimulusRefs).filter((item, index, all) => all.findIndex((candidate) => candidate.kind === item.kind && candidate.ref === item.ref) === index);
    const requiredStimulusKind = skill === 'LISTENING' ? 'AUDIO' : skill === 'READING' ? 'PASSAGE' : null;
    return {
      skill,
      available: items.length,
      required,
      hasStimulus: requiredStimulusKind === null || selected.length === required && selected.every((item) => stimulusRefs(item).some((ref) => ref.kind === requiredStimulusKind)),
      stimulusRefs: refs,
    };
  });
  const blockers = sections.flatMap((section) => {
    const messages: string[] = [];
    if (section.available < section.required) messages.push(`${section.skill}: cần ${section.required} mục, hiện có ${section.available}.`);
    if (!section.hasStimulus && (section.skill === 'LISTENING' || section.skill === 'READING')) messages.push(`${section.skill}: thiếu ${section.skill === 'LISTENING' ? 'audio' : 'passage'} reference cho đủ form.`);
    for (const part of requiredPartsBySkill[section.skill] ?? []) {
      if (!candidates[section.skill].some((exercise) => exercisePart(exercise) === part)) messages.push(`${section.skill}: thiếu ${part}.`);
    }
    return messages;
  });
  const title = mockSkills.flatMap((skill) => candidates[skill]).map((item) => parseJson<Record<string, unknown>>(item.payloadJson, {}).formTitle).find((value): value is string => typeof value === 'string' && Boolean(value.trim()));
  return {
    candidates,
    snapshot: {
      id: options.formId === 'ieos-composite-mock-2'
        ? 'academic-mock-v2'
        : options.formId === 'ieos-composite-academic-mock-1' || !options.formId
          ? 'academic-mock-v1'
          : options.formId,
      title: title ?? 'IELTS Academic Mock Test',
      status: blockers.length ? 'DRAFT' : 'READY',
      durationSeconds,
      sections,
      blockers,
    },
  };
}
export function questionOptions(exercise: MockExercise): string[] {
  const payload = parseJson<{ options?: unknown }>(exercise.payloadJson, {});
  return Array.isArray(payload.options) ? payload.options.filter((item): item is string => typeof item === 'string') : [];
}

export function snapshotExercise(exercise: MockExercise): z.infer<typeof mockExerciseSnapshotSchema> {
  const payload = parseJson<Record<string, unknown>>(exercise.payloadJson, {});
  const provenance = parseJson<Record<string, unknown>>(exercise.provenanceJson, {});
  const media = stimulusRefs(exercise).map((stimulus) => {
    const sourceId = stimulus.kind === 'AUDIO'
      ? payload.audioSourceId ?? provenance.audioSourceId
      : payload.passageSourceId ?? provenance.passageSourceId ?? provenance.sourceId;
    const sha256 = stimulus.kind === 'AUDIO'
      ? payload.audioSha256 ?? provenance.audioSha256
      : payload.passageSha256 ?? provenance.passageSha256 ?? provenance.sourceSha256;
    return { ...stimulus, sourceId: typeof sourceId === 'string' ? sourceId : null, sha256: typeof sha256 === 'string' ? sha256 : null };
  });
  if (media.some((item) => !item.sha256 || !/^[0-9a-f]{64}$/i.test(item.sha256))) throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media reference or SHA-256 is unavailable.');
  const parsed = mockExerciseSnapshotSchema.safeParse({
    ...exercise,
    optionOrder: questionOptions(exercise),
    media,
  });
  if (!parsed.success) throw new MockServiceError(409, 'MOCK_CONTENT_INVALID', 'Mock content could not be snapshotted.');
  return parsed.data;
}

export function snapshotExercises(form: MockForm): z.infer<typeof mockExerciseSnapshotsSchema> {
  return mockExerciseSnapshotsSchema.parse(Object.fromEntries(mockSkills.map((skill) => [skill, form.exercises[skill].map(snapshotExercise)])));
}

export function questionSnapshot(exercise: MockExercise, lockedOptions?: string[]): MockQuestionSnapshot {
  return {
    id: exercise.id,
    title: exercise.title,
    skill: exercise.skill as MockSkill,
    exerciseType: exercise.exerciseType,
    promptMarkdown: exercise.promptMarkdown,
    part: exercisePart(exercise),
    stimuli: stimulusRefs(exercise),
    options: lockedOptions ?? questionOptions(exercise),
  };
}

export function questionOptionsBySkill(form: MockForm): Record<MockSkill, Record<string, string[]>> {
  return Object.fromEntries(mockSkills.map((skill) => [skill, Object.fromEntries(form.questions[skill].map((question) => [question.id, question.options]))])) as Record<MockSkill, Record<string, string[]>>;
}

export function buildForm(candidates: Record<MockSkill, MockExercise[]>, options: MockSessionOptions = {}, random: () => number = secureRandom): MockForm {
  const matching = candidatesBySkill(mockSkills.flatMap((skill) => candidates[skill]), options);
  const exercises = Object.fromEntries(mockSkills.map((skill) => [skill, selectRequiredExercises(matching, skill, options, random)])) as Record<MockSkill, MockExercise[]>;
  if (mockSkills.some((skill) => exercises[skill].length !== requiredBySkill[skill])) throw new MockServiceError(409, 'MOCK_FORM_INVALID', 'Mock form does not contain the exact required section composition.');
  return {
    exercises,
    questions: Object.fromEntries(mockSkills.map((skill) => [skill, exercises[skill].map((exercise) => questionSnapshot(exercise))])) as Record<MockSkill, MockQuestionSnapshot[]>,
  };
}
export function unavailableMockContent(): MockServiceError {
  return new MockServiceError(409, 'MOCK_CONTENT_UNAVAILABLE', 'Original Mock content is unavailable for this session.');
}
export function pathInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export function samePath(left: string, right: string): boolean {
  return path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
}

export async function assertSnapshotMedia(snapshots: z.infer<typeof mockExerciseSnapshotsSchema>): Promise<void> {
  const media = mockSkills.flatMap((skill) => snapshots[skill].flatMap((exercise) => exercise.media));
  if (!media.length) return;
  const checked = new Set<string>();

  const root = process.env.IEOS_ROOT ? path.resolve(process.env.IEOS_ROOT) : path.resolve(__dirname, '../../../');
  let catalog: z.infer<typeof mockMediaCatalogSchema>;
  try {
    catalog = mockMediaCatalogSchema.parse(JSON.parse(await readFile(path.join(root, 'content', 'source_catalog.json'), 'utf8')));
  } catch {
    throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
  }

  for (const item of media) {
    if (!item.sha256 || !/^[0-9a-f]{64}$/i.test(item.sha256)) throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media reference or SHA-256 is unavailable.');
    const cacheKey = `${item.kind}\0${item.ref}\0${item.sourceId ?? ''}\0${item.sha256.toLowerCase()}`;
    if (checked.has(cacheKey)) continue;
    const ref = item.ref.trim().replaceAll('\\', '/');
    if (!ref || ref.startsWith('/') || /^[A-Za-z]:\//.test(ref) || ref.split('/').some((segment) => segment === '.' || segment === '..')) {
      throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media reference is unavailable.');
    }
    const matches = catalog.files.filter((file) => file.relativePath.replaceAll('\\', '/') === ref || file.sourceId === ref);
    const file = matches.length === 1 ? matches[0] : undefined;
    if (!file || item.sourceId && item.sourceId !== file.sourceId || !mockMediaRootIds.has(file.rootId) || file.kind.toLowerCase() !== (item.kind === 'AUDIO' ? 'audio' : 'pdf')) {
      throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
    }

    const rootPath = path.resolve(catalog.roots[file.rootId]!);
    const filePath = path.resolve(file.absolutePath);
    if (!samePath(filePath, path.resolve(rootPath, file.relativePath)) || !pathInside(rootPath, filePath)) throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
    let bytes: Buffer;
    try {
      const [rootRealPath, fileRealPath] = await Promise.all([realpath(rootPath), realpath(filePath)]);
      const fileStats = await stat(fileRealPath);
      if (!fileStats.isFile() || !pathInside(rootRealPath, fileRealPath)) throw new Error('Invalid media file.');
      bytes = await readFile(fileRealPath);
    } catch {
      throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media referenced by this session is unavailable.');
    }
    if (file.bytes !== undefined && bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== item.sha256.toLowerCase()) {
      throw new MockServiceError(409, 'MOCK_MEDIA_CHANGED', 'Mock media changed after this session started.');
    }
    checked.add(cacheKey);
  }
}
export async function sessionForm(metadata: MockMetadata): Promise<MockForm> {
  const snapshots = metadata.exerciseSnapshots;
  if (!snapshots) throw unavailableMockContent();
  for (const skill of mockSkills) {
    const ids = snapshots[skill].map((exercise) => exercise.id);
    if (snapshots[skill].some((exercise) => exercise.skill !== skill) || ids.length !== metadata.questionIds[skill].length || ids.some((id, index) => id !== metadata.questionIds[skill][index])) {
      throw unavailableMockContent();
    }
    for (const snapshot of snapshots[skill]) {
      const { optionOrder, media, ...exercise } = snapshot;
      const current = snapshotExercise(exercise);
      if (JSON.stringify(current.optionOrder) !== JSON.stringify(optionOrder)) throw unavailableMockContent();
      if (current.media.length !== media.length || current.media.some((item, index) => item.kind !== media[index]?.kind || item.ref !== media[index]?.ref || item.sourceId !== media[index]?.sourceId)) {
        throw new MockServiceError(409, 'MOCK_MEDIA_UNAVAILABLE', 'Mock media snapshot is incomplete.');
      }
      if (current.media.some((item, index) => item.sha256 !== media[index]?.sha256)) {
        throw new MockServiceError(409, 'MOCK_MEDIA_CHANGED', 'Mock media hash changed in this session snapshot.');
      }
    }
  }
  await assertSnapshotMedia(snapshots);
  const exercises = Object.fromEntries(mockSkills.map((skill) => [skill, snapshots[skill]])) as unknown as Record<MockSkill, MockExercise[]>;
  return {
    exercises,
    questions: Object.fromEntries(mockSkills.map((skill) => [skill, snapshots[skill].map((exercise) => questionSnapshot(exercise, exercise.optionOrder))])) as Record<MockSkill, MockQuestionSnapshot[]>,
  };
}
