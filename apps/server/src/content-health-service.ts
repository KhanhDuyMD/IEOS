import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';

const skillNames = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'GRAMMAR', 'VOCABULARY'] as const;
const skillKeys = [...skillNames, 'UNSPECIFIED'] as const;
type SkillKey = typeof skillKeys[number];
type JsonRecord = Record<string, unknown>;

type HealthError = {
  code: string;
  entity: 'lesson' | 'exercise' | 'source' | 'media';
  id: string;
  message: string;
};

type CatalogFile = {
  sourceId: string;
  rootId: string;
  relativePath: string;
  absolutePath: string;
  kind: string;
  bytes?: number;
};

type SourceCatalog = { roots: Record<string, string>; files: CatalogFile[] };

type LocalFs = {
  readFile: (filePath: string) => Promise<string>;
  stat: (filePath: string) => Promise<{ isFile: () => boolean; size: number }>;
};

export type ContentHealthOptions = {
  root?: string;
  catalogPath?: string;
  fs?: LocalFs;
};

const defaultFs: LocalFs = {
  readFile: (filePath) => readFile(filePath, 'utf8'),
  stat: (filePath) => stat(filePath),
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseObject(value: string): JsonRecord | null {
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function countBySkill(): Record<SkillKey, number> {
  return Object.fromEntries(skillKeys.map((skill) => [skill, 0])) as Record<SkillKey, number>;
}

function skillKey(value: unknown): SkillKey {
  return typeof value === 'string' && (skillNames as readonly string[]).includes(value) ? value as SkillKey : 'UNSPECIFIED';
}

function countByValue(values: string[]): Record<string, number> {
  return Object.fromEntries([...new Set(values)].sort().map((value) => [value, values.filter((item) => item === value).length]));
}

function hasProvenance(value: JsonRecord): boolean {
  if (typeof value.sourceId === 'string' && value.sourceId.trim()) return true;
  return Array.isArray(value.sourceIds) && value.sourceIds.some((item) => typeof item === 'string' && item.trim());
}

function provenanceSourceIds(value: JsonRecord): string[] {
  const ids = Array.isArray(value.sourceIds)
    ? value.sourceIds.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  if (typeof value.sourceId === 'string' && value.sourceId.trim()) ids.push(value.sourceId.trim());
  return ids;
}

function parseCatalog(value: unknown): SourceCatalog | null {
  if (!isRecord(value) || !isRecord(value.roots) || !Array.isArray(value.files)) return null;
  const roots = Object.fromEntries(Object.entries(value.roots).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0));
  const files = value.files.flatMap((item): CatalogFile[] => {
    if (!isRecord(item) || typeof item.sourceId !== 'string' || typeof item.rootId !== 'string' || typeof item.relativePath !== 'string' || typeof item.absolutePath !== 'string' || typeof item.kind !== 'string') return [];
    return [{
      sourceId: item.sourceId,
      rootId: item.rootId,
      relativePath: item.relativePath,
      absolutePath: item.absolutePath,
      kind: item.kind,
      ...(typeof item.bytes === 'number' && Number.isInteger(item.bytes) && item.bytes >= 0 ? { bytes: item.bytes } : {}),
    }];
  });
  return { roots, files };
}

function samePath(left: string, right: string): boolean {
  return path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase();
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function localCandidate(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url, 'http://localhost');
  } catch {
    return null;
  }
  if (parsed.pathname === '/api/v1/local-content' || parsed.pathname.startsWith('/api/v1/local-content/')) {
    const pathKey = parsed.pathname.slice('/api/v1/local-content/'.length);
    try {
      return parsed.searchParams.get('ref') ?? parsed.searchParams.get('sourceId') ?? (pathKey ? decodeURIComponent(pathKey) : null);
    } catch {
      return '';
    }
  }
  return url.startsWith('/') ? '' : null;
}

function addError(errors: HealthError[], error: HealthError): void {
  errors.push(error);
}

async function loadCatalog(catalogPath: string, fs: LocalFs): Promise<SourceCatalog | null> {
  try {
    return parseCatalog(JSON.parse(await fs.readFile(catalogPath)) as unknown);
  } catch {
    return null;
  }
}

type LocalCheck = { code: 'OK' | 'MISSING_FILE' | 'NON_200_CANDIDATE'; message: string };

async function checkLocalFile(key: string, catalog: SourceCatalog | null, fs: LocalFs): Promise<LocalCheck> {
  if (!catalog) return { code: 'NON_200_CANDIDATE', message: 'Local source catalog is unavailable.' };
  const normalizedKey = key.replaceAll('\\', '/');
  const entry = catalog.files.find((item) => item.sourceId === key || item.relativePath.replaceAll('\\', '/') === normalizedKey);
  if (!entry) return { code: 'NON_200_CANDIDATE', message: `Local media candidate is not present in source catalog: ${key}` };
  const root = catalog.roots[entry.rootId];
  const declared = path.resolve(entry.absolutePath);
  const expected = root ? path.resolve(root, entry.relativePath) : '';
  if (!root || !samePath(declared, expected) || !isInside(path.resolve(root), declared)) return { code: 'NON_200_CANDIDATE', message: `Local media candidate cannot resolve safely: ${key}` };
  try {
    const file = await fs.stat(declared);
    if (!file.isFile()) return { code: 'MISSING_FILE', message: `Local media candidate is not a file: ${key}` };
    if (entry.bytes !== undefined && file.size !== entry.bytes) return { code: 'NON_200_CANDIDATE', message: `Local media byte count differs from catalog: ${key}` };
    return { code: 'OK', message: 'Local media file exists.' };
  } catch {
    return { code: 'MISSING_FILE', message: `Local media file is missing: ${key}` };
  }
}

function sortErrors(errors: HealthError[]): HealthError[] {
  return [...errors].sort((left, right) => `${left.entity}:${left.id}:${left.code}`.localeCompare(`${right.entity}:${right.id}:${right.code}`));
}

export async function getContentHealth(prisma: PrismaClient, options: ContentHealthOptions = {}) {
  const root = options.root ?? (process.env.IEOS_ROOT ? path.resolve(process.env.IEOS_ROOT) : path.resolve(__dirname, '../../..'));
  const fs = options.fs ?? defaultFs;
  const catalog = await loadCatalog(options.catalogPath ?? path.join(root, 'content', 'source_catalog.json'), fs);
  const [lessons, exercises, sources] = await Promise.all([
    prisma.lesson.findMany({ orderBy: { id: 'asc' }, select: { id: true, skill: true, title: true, bodyMarkdown: true, contentSourceId: true, provenanceJson: true } }),
    prisma.exercise.findMany({ orderBy: { id: 'asc' }, select: { id: true, skill: true, title: true, promptMarkdown: true, lessonId: true, contentSourceId: true, payloadJson: true, answerKeyJson: true, provenanceJson: true } }),
    prisma.contentSource.findMany({ orderBy: { id: 'asc' }, select: { id: true, catalogSourceId: true, title: true, rightsStatus: true, storagePolicy: true } }),
  ]);

  const errors: HealthError[] = [];
  const mediaErrors: Array<HealthError & { url: string | null }> = [];
  const lessonSkills = countBySkill();
  const exerciseSkills = countBySkill();
  const sourceIds = new Set<string>();
  const sourceIdSet = new Set(sources.map((source) => source.id));
  const provenance = {
    lessons: { present: 0, missing: 0, invalid: 0 },
    exercises: { present: 0, missing: 0, invalid: 0 },
    sourceIds: 0,
  };
  const localChecks = new Map<string, LocalCheck>();
  let mediaTotal = 0;
  let localCandidates = 0;
  let externalCandidates = 0;
  let missingFile = 0;
  let non200Candidates = 0;
  let audioScript = 0;
  let pending = 0;

  for (const lesson of lessons) {
    lessonSkills[skillKey(lesson.skill)] += 1;
    if (!lesson.title.trim() || !lesson.bodyMarkdown.trim()) addError(errors, { code: 'REQUIRED_FIELD_MISSING', entity: 'lesson', id: lesson.id, message: 'Lesson title and body are required.' });
    const parsed = parseObject(lesson.provenanceJson);
    if (!parsed) provenance.lessons.invalid += 1;
    else if (hasProvenance(parsed)) { provenance.lessons.present += 1; provenanceSourceIds(parsed).forEach((id) => sourceIds.add(id)); }
    else provenance.lessons.missing += 1;
    if (lesson.contentSourceId && !sourceIdSet.has(lesson.contentSourceId)) addError(errors, { code: 'SOURCE_LINK_MISSING', entity: 'lesson', id: lesson.id, message: `Content source not found: ${lesson.contentSourceId}` });
  }

  for (const exercise of exercises) {
    exerciseSkills[skillKey(exercise.skill)] += 1;
    if (!exercise.title.trim() || !exercise.promptMarkdown.trim()) addError(errors, { code: 'REQUIRED_FIELD_MISSING', entity: 'exercise', id: exercise.id, message: 'Exercise title and prompt are required.' });
    const payload = parseObject(exercise.payloadJson);
    const answerKey = parseObject(exercise.answerKeyJson);
    const parsedProvenance = parseObject(exercise.provenanceJson);
    if (!payload) addError(errors, { code: 'INVALID_PAYLOAD_JSON', entity: 'exercise', id: exercise.id, message: 'Exercise payloadJson is not a JSON object.' });
    if (!answerKey) addError(errors, { code: 'INVALID_ANSWER_KEY_JSON', entity: 'exercise', id: exercise.id, message: 'Exercise answerKeyJson is not a JSON object.' });
    if (!parsedProvenance) provenance.exercises.invalid += 1;
    else if (hasProvenance(parsedProvenance)) { provenance.exercises.present += 1; provenanceSourceIds(parsedProvenance).forEach((id) => sourceIds.add(id)); }
    else provenance.exercises.missing += 1;
    if (exercise.contentSourceId && !sourceIdSet.has(exercise.contentSourceId)) addError(errors, { code: 'SOURCE_LINK_MISSING', entity: 'exercise', id: exercise.id, message: `Content source not found: ${exercise.contentSourceId}` });
    const metadata = payload && isRecord(payload.metadata) ? payload.metadata : null;
    const media = metadata && isRecord(metadata.media) ? metadata.media : null;
    if (!media) continue;
    if (typeof media.kind !== 'string') {
      addError(errors, { code: 'INVALID_MEDIA', entity: 'exercise', id: exercise.id, message: 'Exercise media kind is required.' });
      continue;
    }
    mediaTotal += 1;
    const url = typeof media.url === 'string' && media.url.trim() ? media.url.trim() : null;
    if (media.kind === 'audio-script') audioScript += 1;
    if (media.kind === 'audio-script' || (!url && media.kind === 'audio')) pending += 1;
    if (!url) continue;
    const key = localCandidate(url);
    if (key === null) {
      externalCandidates += 1;
      continue;
    }
    localCandidates += 1;
    const check = localChecks.get(key) ?? await checkLocalFile(key, catalog, fs);
    localChecks.set(key, check);
    if (check.code === 'MISSING_FILE') missingFile += 1;
    if (check.code !== 'OK') {
      non200Candidates += 1;
      const error = { code: check.code, entity: 'media' as const, id: exercise.id, message: check.message, url };
      mediaErrors.push(error);
      addError(errors, { code: check.code, entity: 'media', id: exercise.id, message: check.message });
    }
  }

  const rights = countByValue(sources.map((source) => String(source.rightsStatus)));
  const storage = countByValue(sources.map((source) => String(source.storagePolicy)));
  sources.forEach((source) => {
    if (source.rightsStatus === 'UNKNOWN') addError(errors, { code: 'RIGHTS_UNKNOWN', entity: 'source', id: source.id, message: 'Content source rights status is UNKNOWN.' });
  });
  provenance.sourceIds = sourceIds.size;

  return {
    lessons: { total: lessons.length, bySkill: lessonSkills },
    exercises: { total: exercises.length, bySkill: exerciseSkills },
    sources: {
      total: sources.length,
      byRightsStatus: rights,
      byStoragePolicy: storage,
      linkedLessons: lessons.filter((lesson) => lesson.contentSourceId).length,
      linkedExercises: exercises.filter((exercise) => exercise.contentSourceId).length,
    },
    provenance,
    media: {
      total: mediaTotal,
      localCandidates,
      externalCandidates,
      missingFile,
      non200Candidates,
      audioScript,
      pending,
      networkChecks: 'SKIPPED',
      errors: mediaErrors.sort((left, right) => `${left.id}:${left.code}`.localeCompare(`${right.id}:${right.code}`)),
    },
    validation: {
      status: errors.length ? 'FAIL' : 'PASS',
      mode: 'DETERMINISTIC_LOCAL',
      errors: sortErrors(errors),
      visualRuntimeValidation: 'NOT_CHECKED',
    },
  };
}
