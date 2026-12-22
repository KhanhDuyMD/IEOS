import type { PrismaClient } from '@prisma/client';
import type { LessonBandTier, LessonDetail, LessonLibrarySummary, LessonQuestionType, LessonRoadmapDetail, LessonRoadmapMetadata, LessonRoadmapSummary, Skill } from '@ielts/shared';
import { z } from 'zod';
import { config } from './config';

export const lessonRoadmapMetadataSchema = z.object({
  courseId: z.literal('ielts-5-to-7'), stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  order: z.number().int().min(1).max(18), fromBand: z.number().min(5).max(7), toBand: z.number().min(5).max(7),
  minutes: z.number().int().min(15).max(180), prerequisites: z.array(z.string().min(1)), checkpoint: z.string().min(20),
}).strict().refine((value) => value.toBand > value.fromBand, 'Target band must be greater than entry band.');
export const lessonRoadmapIdSchema = z.string().regex(/^roadmap-s[123]-(listening|reading|writing|speaking|grammar|vocabulary)$/);
export const lessonAnyIdSchema = z.string().trim().min(2).max(160).regex(/^[a-zA-Z0-9._:-]+$/);
export const lessonProgressInputSchema = z.object({ status: z.enum(['IN_PROGRESS', 'COMPLETED']) }).strict();

export class LessonRoadmapError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function json<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
export function roadmapMetadata(value: string): LessonRoadmapMetadata | null {
  const result = lessonRoadmapMetadataSchema.safeParse(json<{ roadmap?: unknown }>(value, {}).roadmap);
  return result.success ? result.data : null;
}

async function progressByLesson(prisma: PrismaClient): Promise<Map<string, LessonRoadmapSummary['status']>> {
  const sessions = await prisma.studySession.findMany({
    where: { learnerId: config.learnerId, mode: 'LEARN', metadataJson: { contains: '"kind":"lesson-roadmap"' } },
    select: { status: true, metadataJson: true },
  });
  return new Map(sessions.flatMap((session) => {
    const metadata = json<{ kind?: string; lessonId?: string }>(session.metadataJson, {});
    return metadata.kind === 'lesson-roadmap' && metadata.lessonId
      ? [[metadata.lessonId, session.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS'] as const] : [];
  }));
}

export async function listRoadmapLessons(prisma: PrismaClient): Promise<LessonRoadmapSummary[]> {
  const [lessons, progress] = await Promise.all([
    prisma.lesson.findMany({ where: { lessonType: 'ROADMAP' }, include: { _count: { select: { exercises: true } } } }),
    progressByLesson(prisma),
  ]);
  return lessons.flatMap((lesson) => {
    const roadmap = roadmapMetadata(lesson.provenanceJson);
    return roadmap && lesson.skill ? [{ id: lesson.id, title: lesson.title, skill: lesson.skill as Skill,
      objectives: json<string[]>(lesson.objectivesJson, []), roadmap, exerciseCount: lesson._count.exercises,
      status: progress.get(lesson.id) ?? 'NOT_STARTED' }] : [];
  }).sort((left, right) => left.roadmap.order - right.roadmap.order);
}

export async function getRoadmapLesson(prisma: PrismaClient, id: string): Promise<LessonRoadmapDetail> {
  const lesson = await prisma.lesson.findFirst({ where: { id, lessonType: 'ROADMAP' }, include: {
    exercises: { orderBy: { externalId: 'asc' } }, citations: { include: { contentSource: true } },
  } });
  const roadmap = lesson && roadmapMetadata(lesson.provenanceJson);
  if (!lesson || !roadmap || !lesson.skill) throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson trong lộ trình.');
  const progress = await progressByLesson(prisma);
  return { id: lesson.id, title: lesson.title, skill: lesson.skill as Skill, objectives: json<string[]>(lesson.objectivesJson, []), roadmap,
    exerciseCount: lesson.exercises.length, status: progress.get(id) ?? 'NOT_STARTED', bodyMarkdown: lesson.bodyMarkdown,
    references: lesson.citations.map((citation) => ({ sourceId: citation.contentSource.catalogSourceId, title: citation.contentSource.title,
      sha256: citation.contentSource.sha256, locator: citation.locator ?? '' })),
    exercises: lesson.exercises.map((exercise) => ({ id: exercise.id, type: exercise.exerciseType, prompt: exercise.promptMarkdown,
      options: json<{ options?: string[] }>(exercise.payloadJson, {}).options ?? [] })),
  };
}

export type LessonClassificationInput = {
  id?: string;
  title: string;
  skill: string;
  sourceTitle?: string | null;
  objectives?: string[];
  bodyMarkdown?: string;
  exercises?: Array<{ exerciseType?: string; promptMarkdown?: string }>;
};

export function classifyLessonMetadata(lesson: LessonClassificationInput): {
  bandTier: LessonBandTier;
  questionTypes: LessonQuestionType[];
} {
  const identityText = `${lesson.id ?? ''} ${lesson.title} ${lesson.sourceTitle ?? ''}`.toLowerCase();
  const bodyText = lesson.bodyMarkdown ?? '';
  const targetBandRegex = /(band\s*[789]|7\.5|8\.0|8\.5|9\.0|b[234]\d|band75|band8|band85|band9)/i;

  let bandTier: LessonBandTier = 'BRIDGE';
  if (
    /\b(simon|improve|31 high-scoring|formulas|achieve)\b/i.test(identityText) ||
    /(6\.0\s*[-–]\s*7\.5|6\.5\s*[-–]\s*7\.5)/i.test(identityText) ||
    /cambridge[-_\s]*(1[1-9])\b/i.test(identityText) ||
    targetBandRegex.test(identityText) ||
    targetBandRegex.test(bodyText)
  ) {
    bandTier = 'TARGET';
  } else if (
    /(0\s*[-–]\s*3\.0|foundation|basic|micro[-_\s]?listening|nền tảng)/i.test(identityText)
  ) {
    bandTier = 'FOUNDATION';
  } else if (
    /(mindset|collins|road to ielts|road-ielts|cambridge[-_\s]*3\b|intermediate|5\.5\s*[-–]\s*6\.5|5\.0\s*[-–]\s*6\.5)/i.test(identityText)
  ) {
    bandTier = 'BRIDGE';
  }

  const contentText = [
    lesson.title,
    ...(lesson.objectives ?? []),
    ...(lesson.exercises ?? []).map((item) => item.promptMarkdown ?? ''),
  ].join(' ');

  const types = new Set<LessonQuestionType>();
  if (/\b(t\/f\/ng|y\/n\/ng|true\/false|yes\/no|not given)\b/i.test(contentText)) types.add('TFNG_YNNG');
  if (/\b(matching|headings|classification|fragment)\b/i.test(contentText)) types.add('MATCHING');
  if (/\b(completion|note\/form|table|summary|flow[- ]?chart|short[- ]?answer)\b/i.test(contentText)) types.add('COMPLETION');
  if (/\b(map|plan|diagram|labelling)\b/i.test(contentText)) types.add('MAP_DIAGRAM');
  if (/\b(task 1|line graph|bar chart|pie chart|process diagram|alternative sites)\b/i.test(contentText)) types.add('TASK_1');
  if (/\b(task 2|essay|advantages|disadvantages|agree or disagree|discuss both views|refuting|hedging)\b/i.test(contentText)) types.add('TASK_2');
  if (lesson.skill === 'SPEAKING' || /\b(part 1|part 2|part 3|speaking|formulas|fluency|paraphrasing)\b/i.test(contentText)) types.add('PART_1_3');
  if (lesson.skill === 'GRAMMAR' || /\b(tense|passive|modal|relative clause|conditional|fronting|participle)\b/i.test(contentText)) types.add('GRAMMAR_CORE');
  if (lesson.skill === 'VOCABULARY' || /\b(collocation|vocabulary|word famil|stative|synonym|lexical)\b/i.test(contentText)) types.add('VOCAB_CORE');
  if ((lesson.exercises ?? []).some((item) => item.exerciseType === 'mcq') || /\b(multiple[- ]?choice|mcq|distractor)\b/i.test(contentText)) {
    types.add('MCQ');
  }

  if (types.size === 0) {
    const fallbackBySkill: Record<string, LessonQuestionType> = {
      GRAMMAR: 'GRAMMAR_CORE',
      VOCABULARY: 'VOCAB_CORE',
      SPEAKING: 'PART_1_3',
      WRITING: 'TASK_2',
      READING: 'MCQ',
      LISTENING: 'COMPLETION',
    };
    types.add(fallbackBySkill[lesson.skill] ?? 'MCQ');
  }

  return { bandTier, questionTypes: [...types] };
}

function lessonSummaryFromBody(bodyMarkdown: string): { summary: string; readingMinutes: number } {
  const lines = bodyMarkdown.replaceAll('\r\n', '\n').split('\n').map((line) => line.trim());
  const firstParagraph = lines.find((line) => line.length > 20 && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('|')) ?? '';
  const words = bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;
  return {
    summary: firstParagraph.length > 180 ? `${firstParagraph.slice(0, 177).trim()}...` : firstParagraph,
    readingMinutes: Math.max(5, Math.min(45, Math.round(words / 60) * 5 || 10)),
  };
}

export async function listLibraryLessons(prisma: PrismaClient): Promise<LessonLibrarySummary[]> {
  const [lessons, progress] = await Promise.all([
    prisma.lesson.findMany({
      where: { lessonType: 'DERIVED' },
      include: {
        _count: { select: { exercises: true } },
        contentSource: { select: { title: true } },
        exercises: { select: { exerciseType: true, promptMarkdown: true } },
      },
      orderBy: [{ skill: 'asc' }, { title: 'asc' }],
    }),
    progressByLesson(prisma),
  ]);
  return lessons.flatMap((lesson) => {
    if (!lesson.skill) return [];
    const objectives = json<string[]>(lesson.objectivesJson, []);
    const { summary, readingMinutes } = lessonSummaryFromBody(lesson.bodyMarkdown);
    const sourceTitle = lesson.contentSource?.title ?? 'Tài liệu IELTS nội bộ';
    const { bandTier, questionTypes } = classifyLessonMetadata({
      id: lesson.id,
      title: lesson.title,
      skill: lesson.skill,
      sourceTitle,
      objectives,
      bodyMarkdown: lesson.bodyMarkdown,
      exercises: lesson.exercises ?? [],
    });
    return [{
      id: lesson.id,
      title: lesson.title,
      skill: lesson.skill as Skill,
      lessonType: 'DERIVED' as const,
      objectives,
      summary,
      sourceTitle,
      readingMinutes,
      exerciseCount: lesson._count.exercises,
      bandTier,
      questionTypes,
      status: progress.get(lesson.id) ?? 'NOT_STARTED',
    }];
  });
}

export async function getAnyLesson(prisma: PrismaClient, id: string): Promise<LessonDetail> {
  const lesson = await prisma.lesson.findFirst({
    where: { id, lessonType: { in: ['ROADMAP', 'DERIVED'] } },
    include: {
      exercises: { orderBy: { externalId: 'asc' } },
      citations: { include: { contentSource: true } },
      contentSource: { select: { title: true } },
    },
  });
  if (!lesson || !lesson.skill) throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson.');
  const roadmap = lesson.lessonType === 'ROADMAP' ? roadmapMetadata(lesson.provenanceJson) : null;
  if (lesson.lessonType === 'ROADMAP' && !roadmap) throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson trong lộ trình.');
  const progress = await progressByLesson(prisma);
  const objectives = json<string[]>(lesson.objectivesJson, []);
  const derivedMeta = lesson.lessonType === 'DERIVED'
    ? classifyLessonMetadata({
      id: lesson.id,
      title: lesson.title,
      skill: lesson.skill,
      sourceTitle: lesson.contentSource?.title ?? null,
      objectives,
      bodyMarkdown: lesson.bodyMarkdown,
      exercises: lesson.exercises,
    })
    : {};
  return {
    id: lesson.id,
    title: lesson.title,
    skill: lesson.skill as Skill,
    lessonType: lesson.lessonType === 'ROADMAP' ? 'ROADMAP' : 'DERIVED',
    objectives,
    roadmap,
    sourceTitle: lesson.contentSource?.title ?? undefined,
    ...derivedMeta,
    exerciseCount: lesson.exercises.length,
    status: progress.get(id) ?? 'NOT_STARTED',
    bodyMarkdown: lesson.bodyMarkdown,
    references: lesson.citations.map((citation) => ({
      sourceId: citation.contentSource.catalogSourceId,
      title: citation.contentSource.title,
      sha256: citation.contentSource.sha256,
      locator: citation.locator ?? '',
    })),
    exercises: lesson.exercises.map((exercise) => ({
      id: exercise.id,
      type: exercise.exerciseType,
      prompt: exercise.promptMarkdown,
      options: json<{ options?: string[] }>(exercise.payloadJson, {}).options ?? [],
    })),
  };
}

export async function saveLessonProgress(prisma: PrismaClient, id: string, status: 'IN_PROGRESS' | 'COMPLETED') {
  const lesson = await prisma.lesson.findFirst({ where: { id, lessonType: { in: ['ROADMAP', 'DERIVED'] } } });
  if (!lesson || !lesson.skill || (lesson.lessonType === 'ROADMAP' && !roadmapMetadata(lesson.provenanceJson))) {
    throw new LessonRoadmapError(404, 'Không tìm thấy bài Lesson.');
  }
  const now = new Date();
  const data = { status: status === 'COMPLETED' ? 'COMPLETED' as const : 'ACTIVE' as const,
    completedAt: status === 'COMPLETED' ? now : null, metadataJson: JSON.stringify({ kind: 'lesson-roadmap', lessonId: id, selfReported: true }) };
  const session = await prisma.studySession.upsert({
    where: { id: `lesson-roadmap-${config.learnerId}-${id}` },
    update: status === 'COMPLETED' ? data : {},
    create: { id: `lesson-roadmap-${config.learnerId}-${id}`, learnerId: config.learnerId, skill: lesson.skill,
      mode: 'LEARN', goal: lesson.title, startedAt: now, ...data },
  });
  return { lessonId: id, status: session.status === 'COMPLETED' ? 'COMPLETED' as const : 'IN_PROGRESS' as const };
}
